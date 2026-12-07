package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers/gorillamux"

	"routeplanner/internal/adapter/httpapi"
	"routeplanner/internal/adapter/memory"
	"routeplanner/internal/adapter/postgres"
	"routeplanner/internal/demo"
	"routeplanner/internal/usecase"
)

type client struct {
	t       *testing.T
	handler http.Handler
}

// do sends a request and checks that the response matches the contract.
func (c client) do(method, path, body string, wantStatus int) map[string]any {
	c.t.Helper()
	request := httptest.NewRequest(method, "/api/v1"+path, bytes.NewBufferString(body))
	if body != "" {
		request.Header.Set("Content-Type", "application/json")
	}
	recorder := httptest.NewRecorder()
	c.handler.ServeHTTP(recorder, request)
	response := recorder.Body.Bytes()
	if recorder.Code != wantStatus {
		c.t.Fatalf("%s %s: status %d, want %d: %.300s", method, path, recorder.Code, wantStatus, response)
	}

	spec, err := httpapi.GetSpec()
	if err != nil {
		c.t.Fatal(err)
	}
	router, err := gorillamux.NewRouter(spec)
	if err != nil {
		c.t.Fatal(err)
	}
	route, params, err := router.FindRoute(request)
	if err != nil {
		c.t.Fatal(err)
	}
	err = openapi3filter.ValidateResponse(context.Background(), &openapi3filter.ResponseValidationInput{
		RequestValidationInput: &openapi3filter.RequestValidationInput{Request: request, PathParams: params, Route: route},
		Status:                 recorder.Code,
		Header:                 recorder.Header(),
		Body:                   io.NopCloser(bytes.NewReader(response)),
	})
	if err != nil {
		c.t.Fatalf("%s %s breaks the contract: %.600s", method, path, err)
	}
	var out map[string]any
	_ = json.Unmarshal(response, &out)
	return out
}

func scenario(t *testing.T, repo usecase.Repository) {
	routes := usecase.NewRoutes(repo, func() time.Time { return time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC) }, demo.Depot())
	if _, err := routes.Seed(context.Background(), demo.Seed("2026-12-07", 25)); err != nil {
		t.Fatal(err)
	}
	handler, err := httpapi.NewHandler(routes)
	if err != nil {
		t.Fatal(err)
	}
	c := client{t, handler}
	c.do("GET", "/routes", "", 200)

	created := c.do("POST", "/routes", `{"name":"  New  ","date":"2026-12-08","startMinutes":540}`, 201)
	id := "/routes/" + created["id"].(string)
	if created["name"] != "New" || created["driver"] != nil {
		t.Fatalf("created: %v", created)
	}
	c.do("POST", "/routes", `{"name":" ","date":"2026-12-08","startMinutes":540}`, 400)
	c.do("POST", "/routes", `{"name":"x","date":"tomorrow","startMinutes":540}`, 400)
	c.do("PATCH", id, `{"status":"completed"}`, 400)
	c.do("GET", "/routes/nope", "", 404)

	// Rules: dispatch needs a user and a vehicle, then locks.
	c.do("POST", id+"/dispatch", "", 409)
	c.do("PATCH", id, `{"driver":"Driver 0001","vehicle":"Vehicle 0001"}`, 200)
	withStop := c.do("POST", id+"/stops", `{"alias":"A","address":"B","lat":29.8,"lng":-95.4}`, 201)
	stop := withStop["destinations"].([]any)[1].(map[string]any)
	stopPath := id + "/stops/" + jsonNumber(stop["id"])
	if edited := c.do("PATCH", stopPath, `{"alias":"Renamed"}`, 200); edited["destinations"].([]any)[1].(map[string]any)["address"] != "B" {
		t.Fatal("a patch must keep the other fields")
	}
	c.do("PATCH", stopPath, `{"notes":[]}`, 400)
	copiedStop := c.do("POST", stopPath+"/duplicate", "", 201)
	if len(copiedStop["destinations"].([]any)) != 3 {
		t.Fatal("the stop was not duplicated")
	}
	c.do("POST", stopPath+"/start", "", 200)
	c.do("POST", stopPath+"/start", "", 409)
	spare := jsonNumber(copiedStop["destinations"].([]any)[2].(map[string]any)["id"])
	other := c.do("POST", "/routes", `{"name":"Other","date":"2026-12-08","startMinutes":540}`, 201)["id"].(string)
	c.do("POST", id+"/stops/"+spare+"/move", `{"routeId":"`+other+`"}`, 200)
	c.do("POST", id+"/stops/"+spare+"/move", `{"routeId":"`+other+`"}`, 404)
	c.do("POST", "/routes/bulk", `{"action":"reverse","ids":["`+other+`"]}`, 200)
	c.do("POST", "/routes/bulk", `{"action":"optimize","ids":["`+other+`"]}`, 200)
	sent := c.do("POST", id+"/dispatch", "", 200)
	if sent["locked"] != true || sent["dispatchedAt"] != "2026-12-07" {
		t.Fatalf("dispatched: %v %v", sent["locked"], sent["dispatchedAt"])
	}
	c.do("PATCH", id, `{"name":"Other"}`, 409)
	c.do("POST", id+"/stops/remove", `{"stopIds":[`+jsonNumber(stop["id"])+`]}`, 409)
	c.do("DELETE", id, "", 409)
	c.do("PUT", id+"/status", `{"status":"started"}`, 200)
	c.do("PUT", id+"/lock", `{"locked":false}`, 200)
	c.do("PATCH", id, `{"driver":null}`, 409)
	c.do("DELETE", id+"/dispatch", "", 200)
	if cleared := c.do("PATCH", id, `{"driver":null}`, 200); cleared["driver"] != nil || cleared["vehicle"] != "Vehicle 0001" {
		t.Fatal("null clears only the field it names")
	}
	c.do("GET", id+"/schedule", "", 200)
	c.do("POST", id+"/optimize", "", 200)

	// Visits: windows are planning data, reports and notes also work on a locked route.
	last := c.do("POST", id+"/stops", `{"alias":"V","address":"W","lat":29.81,"lng":-95.41}`, 201)["destinations"].([]any)
	visited := id + "/stops/" + jsonNumber(last[len(last)-1].(map[string]any)["id"])
	c.do("PATCH", visited, `{"timeWindows":[{"from":600,"to":660}]}`, 200)
	c.do("PATCH", visited, `{"timeWindows":[{"from":660,"to":600}]}`, 409)
	c.do("PATCH", visited, `{"timeWindows":[{"from":600,"to":1440}]}`, 400)
	c.do("PATCH", visited, `{"visitStatus":"done"}`, 400)
	c.do("PUT", id+"/lock", `{"locked":true}`, 200)
	c.do("PATCH", visited, `{"timeWindows":[]}`, 409)
	c.do("PUT", visited+"/visit", `{"status":"failed"}`, 200)
	c.do("PUT", visited+"/visit", `{"status":"lost"}`, 400)
	c.do("POST", visited+"/notes", `{"text":"  "}`, 400)
	noted := c.do("POST", visited+"/notes", `{"text":"gate is closed"}`, 201)["destinations"].([]any)
	var note map[string]any
	for _, d := range noted {
		if notes := d.(map[string]any)["notes"].([]any); len(notes) > 0 {
			note = notes[0].(map[string]any)
		}
	}
	if note["text"] != "gate is closed" || note["createdAt"] != "2026-12-07T09:00:00Z" {
		t.Fatalf("note: %v", note)
	}
	c.do("DELETE", visited+"/notes/"+jsonNumber(note["id"]), "", 200)
	c.do("DELETE", visited+"/notes/"+jsonNumber(note["id"]), "", 404)
	c.do("PUT", id+"/lock", `{"locked":false}`, 200)

	// A copy has stops of its own: moving one back must not give a route two stops with one id.
	original := c.do("GET", id, "", 200)["destinations"].([]any)
	clone := c.do("POST", id+"/duplicate", "", 201)
	seen := map[string]bool{}
	for _, d := range original {
		seen[jsonNumber(d.(map[string]any)["id"])] = true
	}
	for _, d := range clone["destinations"].([]any) {
		if stopID := jsonNumber(d.(map[string]any)["id"]); seen[stopID] {
			t.Fatalf("the copy shares stop %s with the original", stopID)
		}
	}

	// Bulk: protected and missing routes are reported, the rest change.
	copied := clone["id"].(string)
	c.do("PUT", id+"/lock", `{"locked":true}`, 200)
	result := c.do("POST", "/routes/bulk", `{"action":"remove","ids":["`+created["id"].(string)+`","`+copied+`","nope"]}`, 200)
	if len(result["removed"].([]any)) != 1 || len(result["skipped"].([]any)) != 2 {
		t.Fatalf("bulk: %v", result)
	}
	c.do("POST", "/routes/bulk", `{"action":"update","ids":["r1"]}`, 400)
	c.do("PUT", id+"/lock", `{"locked":false}`, 200)
	c.do("DELETE", id, "", 204)
	c.do("GET", id, "", 404)
}

func jsonNumber(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}

func TestAPI(t *testing.T) { scenario(t, memory.New()) }

// TestAPIOnPostgres needs an empty database: TEST_DATABASE_URL=postgres://... go test ./...
func TestAPIOnPostgres(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL is not set")
	}
	repo, err := postgres.Open(context.Background(), url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(repo.Close)
	scenario(t, repo)
}
