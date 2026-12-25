package httpapi_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"maps"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers/gorillamux"

	"routeplanner/internal/adapter/httpapi"
	"routeplanner/internal/adapter/memory"
	"routeplanner/internal/adapter/postgres"
	"routeplanner/internal/demo"
	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

type client struct {
	t       *testing.T
	handler http.Handler
	session string
}

// logIn gives a client of that account.
func (c client) logIn(login, password string) client {
	c.t.Helper()
	body, _ := json.Marshal(map[string]string{"login": login, "password": password})
	request := httptest.NewRequest("POST", "/api/v1/auth/login", bytes.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	c.handler.ServeHTTP(recorder, request)
	cookies := recorder.Result().Cookies()
	if recorder.Code != 200 || len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteStrictMode {
		c.t.Fatalf("log in as %s: %d %v", login, recorder.Code, cookies)
	}
	c.session = cookies[0].Value
	return c
}

// doList is do for an answer that is a list.
func (c client) doList(method, path, body string, wantStatus int) []map[string]any {
	c.t.Helper()
	var out []map[string]any
	_ = json.Unmarshal(c.send(method, path, body, wantStatus), &out)
	return out
}

// do sends a request and checks that the response matches the contract.
func (c client) do(method, path, body string, wantStatus int) map[string]any {
	c.t.Helper()
	var out map[string]any
	_ = json.Unmarshal(c.send(method, path, body, wantStatus), &out)
	return out
}

func (c client) send(method, path, body string, wantStatus int) []byte {
	c.t.Helper()
	request := httptest.NewRequest(method, "/api/v1"+path, bytes.NewBufferString(body))
	if body != "" {
		request.Header.Set("Content-Type", "application/json")
	}
	if c.session != "" {
		request.AddCookie(&http.Cookie{Name: "session", Value: c.session})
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
	return response
}

func scenario(t *testing.T, repo usecase.Repository) {
	routes := usecase.NewRoutes(repo, func() time.Time { return time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC) }, demo.Depot(), usecase.Services{})
	if _, err := routes.Seed(context.Background(), demo.Seed("2026-12-07", 25)); err != nil {
		t.Fatal(err)
	}
	store, ok := repo.(usecase.AccountStore)
	if !ok {
		t.Fatal("the repository keeps no accounts")
	}
	accounts := usecase.NewAccounts(store, routes.Directory, time.Now)
	admin := "test-" + time.Now().Format("150405.000000")
	if err := accounts.Save(context.Background(), domain.User{Login: admin, Role: domain.Dispatcher}, "dispatcher pass"); err != nil {
		t.Fatal(err)
	}
	handler, err := httpapi.NewHandler(routes, accounts, httpapi.Config{})
	if err != nil {
		t.Fatal(err)
	}
	c := client{t: t, handler: handler}.logIn(admin, "dispatcher pass")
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
	// Twice over, the whole route is as it was.
	c.do("POST", id+"/reverse-entire", "", 200)
	c.do("POST", id+"/reverse-entire", "", 200)
	c.do("POST", "/routes/missing/reverse-entire", "", 404)
	spare := jsonNumber(copiedStop["destinations"].([]any)[2].(map[string]any)["id"])
	other := c.do("POST", "/routes", `{"name":"Other","date":"2026-12-08","startMinutes":540}`, 201)["id"].(string)
	c.do("POST", id+"/stops/"+spare+"/move", `{"routeId":"`+other+`"}`, 200)
	c.do("POST", id+"/stops/"+spare+"/move", `{"routeId":"`+other+`"}`, 404)
	c.do("POST", "/routes/bulk", `{"action":"reverse","ids":["`+other+`"]}`, 200)
	c.do("POST", "/routes/bulk", `{"action":"optimize","ids":["`+other+`"]}`, 200)
	sent := c.do("POST", id+"/dispatch", "", 200)
	if sent["locked"] != false || sent["dispatchedAt"] != "2026-12-07" {
		t.Fatalf("dispatched: %v %v", sent["locked"], sent["dispatchedAt"])
	}
	c.do("PUT", id+"/lock", `{"locked":true}`, 200)
	// A lock leaves open who the route is for and where it belongs.
	c.do("PATCH", id, `{"facility":"Facility 0001","contract":"Contract 0001","customer":"Customer 0001"}`, 200)
	c.do("PATCH", id, `{"facility":"Facility 0002","name":"Other"}`, 409)
	if refused := c.do("POST", "/routes/bulk", `{"action":"refresh","ids":["`+created["id"].(string)+`"]}`, 200); len(refused["skipped"].([]any)) != 1 {
		t.Fatalf("refreshed a locked route: %v", refused)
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
	// A window may lie on a later day, up to Day 6; the week is the limit.
	c.do("PATCH", visited, `{"timeWindows":[{"from":1500,"to":1560}]}`, 200)
	c.do("PATCH", visited, `{"timeWindows":[{"from":600,"to":10080}]}`, 400)
	c.do("PATCH", visited, `{"timeWindows":[{"from":600,"to":660}]}`, 200)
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

	// Details: own fields merge, breaks and times are kept, history and track are separate.
	c.do("PATCH", id, `{"customer":"Customer 0001","crew":"Crew 0001","equipment":["Ladder"],"custom":[{"name":"Gate","value":"4"}],"breaks":[{"type":"elapsed","after":180,"minutes":30,"repeats":1}]}`, 200)
	merged := c.do("PATCH", id, `{"custom":[{"name":"Floor","value":"2"}]}`, 200)
	if len(merged["custom"].([]any)) != 2 || merged["crew"] != "Crew 0001" || len(merged["breaks"].([]any)) != 1 {
		t.Fatalf("details: %v %v %v", merged["custom"], merged["crew"], merged["breaks"])
	}
	c.do("PATCH", id, `{"breaks":[{"type":"elapsed","after":180,"minutes":0,"repeats":1}]}`, 400)
	c.do("PATCH", visited, `{"customerName":"Ann","serviceType":"Retail","lat":29.9,"custom":[{"name":"Door","value":"B"}]}`, 409)
	c.do("PUT", visited+"/visit", `{"status":"pending"}`, 200)
	c.do("PATCH", visited, `{"customerName":"Ann","serviceType":"Retail","lat":29.9,"custom":[{"name":"Door","value":"B"}]}`, 200)
	c.do("PUT", visited+"/visit", `{"status":"done","arrivedAt":700,"departedAt":690}`, 409)
	c.do("PUT", visited+"/visit", `{"status":"done","arrivedAt":700,"departedAt":710}`, 200)
	c.do("PUT", visited+"/visit", `{"status":"pending"}`, 200)
	c.do("GET", id+"/events", "", 200)
	c.do("POST", id+"/tracking", `{"points":[{"second":36000,"lat":29.8,"lng":-95.4,"speedKmh":40}]}`, 204)
	if track := c.do("GET", id+"/tracking", "", 200); len(track["points"].([]any)) != 1 {
		t.Fatalf("track: %v", track)
	}
	c.do("GET", "/routes/nope/tracking", "", 404)
	c.do("POST", "/routes/nope/tracking", `{"points":[]}`, 404)
	// Once started it is on the road, at the position reported last.
	c.do("PUT", id+"/status", `{"status":"started"}`, 200)
	c.do("GET", "/live", "", 200)
	live, err := routes.Live(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	found := slices.IndexFunc(live, func(l usecase.Live) bool { return "/routes/"+l.Route.ID == id })
	if found < 0 || live[found].Position == nil || live[found].Position.Second != 36000 || live[found].Age == nil {
		t.Fatalf("on the road: %+v", live)
	}

	// A public link works until it is removed.
	token := c.do("POST", id+"/share", "", 200)["share"].(string)
	public := c.do("GET", "/shared/"+token, "", 200)
	for _, d := range public["destinations"].([]any) {
		stop := d.(map[string]any)
		for _, private := range []string{"customerName", "phone", "email", "orderNo", "invoiceNo", "revenue", "cost"} {
			if v := stop[private]; v != "" && v != float64(0) {
				t.Fatalf("the public link gives away %s: %v", private, v)
			}
		}
		if len(stop["notes"].([]any))+len(stop["custom"].([]any)) > 0 {
			t.Fatal("the public link gives away notes or own fields")
		}
	}
	if public["driver"] != nil || public["share"] != nil || len(public["custom"].([]any)) > 0 {
		t.Fatalf("the public link gives away route details: %v", public)
	}
	c.do("DELETE", id+"/share", "", 200)
	c.do("GET", "/shared/"+token, "", 404)

	c.do("POST", id+"/repeat", `{"everyDays":7,"times":2}`, 201)
	c.do("POST", id+"/repeat", `{"everyDays":0,"times":2}`, 400)
	c.do("POST", "/insertions", `{"date":"2026-12-08","lat":29.8,"lng":-95.4}`, 200)
	first := c.do("POST", "/routes", `{"name":"Merge 1","date":"2026-12-09","startMinutes":540}`, 201)["id"].(string)
	second := c.do("POST", "/routes", `{"name":"Merge 2","date":"2026-12-09","startMinutes":540}`, 201)["id"].(string)
	c.do("POST", "/routes/"+second+"/stops", `{"alias":"M","address":"N","lat":29.82,"lng":-95.42}`, 201)
	c.do("POST", "/routes/bulk", `{"action":"refresh","ids":["`+first+`"]}`, 200)
	c.do("POST", "/routes/bulk", `{"action":"merge","ids":["`+first+`"]}`, 409)
	together := c.do("POST", "/routes/bulk", `{"action":"merge","ids":["`+first+`","`+second+`"]}`, 200)
	made := together["routes"].([]any)[0].(map[string]any)
	if made["id"] == first || made["name"] != "Merged Route Dec 7, 2026 9:00 AM" || len(made["destinations"].([]any)) != 2 {
		t.Fatalf("merged: %v", made)
	}
	c.do("GET", "/routes/"+second, "", 200)
	// A moved stop can be put at a chosen place.
	moving := c.do("GET", "/routes/"+second, "", 200)["destinations"].([]any)[1].(map[string]any)
	start := c.do("GET", "/routes/"+first, "", 200)["destinations"].([]any)[0].(map[string]any)
	c.do("POST", "/insertions", `{"date":"2026-12-09","lat":29.82,"lng":-95.42,"moving":{"routeId":"`+second+`","stopId":`+jsonNumber(moving["id"])+`}}`, 200)
	c.do("POST", "/routes/"+second+"/stops/"+jsonNumber(moving["id"])+"/move", `{"routeId":"`+first+`","after":`+jsonNumber(start["id"])+`}`, 200)

	// A route is made with its destinations; one that breaks a rule stops them all.
	filled := c.do("POST", "/routes", `{"name":"Imported","date":"2026-12-09","startMinutes":540,"keepOrder":true,"stops":[
		{"alias":"A","address":"1 Main","lat":29.9,"lng":-95.4,"note":"ring","details":{"orderNo":"A-1","timeWindows":[{"from":600,"to":660}]}},
		{"alias":"B","address":"2 Main","lat":29.77,"lng":-95.36}]}`, 201)
	stops := filled["destinations"].([]any)
	if len(stops) != 3 || stops[1].(map[string]any)["orderNo"] != "A-1" || stops[1].(map[string]any)["alias"] != "A" {
		t.Fatalf("imported: %v", stops)
	}
	more := "/routes/" + filled["id"].(string) + "/stops/batch"
	c.do("POST", more, `{"stops":[{"alias":"C","address":"3 Main","lat":29.8,"lng":-95.4,"details":{"timeWindows":[{"from":660,"to":600}]}}]}`, 409)
	if after := c.do("POST", more, `{"stops":[{"alias":"C","address":"3 Main","lat":29.8,"lng":-95.4}]}`, 201); len(after["destinations"].([]any)) != 4 {
		t.Fatalf("added: %v", after["destinations"])
	}
	c.do("POST", more, `{"stops":[]}`, 400)
	// A pickup and its drop-off are tied by a label, kept as given and not longer than 50 characters.
	tied := c.do("POST", "/routes", `{"name":"Tied","date":"2026-12-09","startMinutes":540,"stops":[
		{"alias":"Leave","address":"1 Main","lat":29.77,"lng":-95.36,"details":{"stopType":"DELIVERY","pair":" order 7 "}},
		{"alias":"Fetch","address":"2 Main","lat":29.95,"lng":-95.36,"details":{"stopType":"PICKUP","pair":"order 7"}}]}`, 201)
	if order := tied["destinations"].([]any); order[1].(map[string]any)["alias"] != "Fetch" || order[1].(map[string]any)["pair"] != "order 7" || order[2].(map[string]any)["pair"] != "order 7" {
		t.Fatalf("a pickup comes first: %v", order)
	}
	c.do("POST", "/routes", `{"name":"Long","date":"2026-12-09","startMinutes":540,"stops":[{"alias":"X","address":"1 Main","lat":29.77,"lng":-95.36,"details":{"pair":"`+strings.Repeat("x", 51)+`"}}]}`, 400)
	// A flexible start keeps its range; one that runs backwards is refused.
	flex := func(on bool, from, to int) string {
		return fmt.Sprintf(`{"settings":{"roundTrip":true,"autoOptimize":true,"lockLast":false,"travelSlowdown":0,"serviceSlowdown":0,"travelMode":"driving","distanceUnit":"km","directionsBias":"time","avoidHighways":false,"avoidTolls":false,"avoidZones":[],"uTurns":"allow","leftTurns":"allow","rightTurns":"allow","serviceOverrideSeconds":0,"preTripMinutes":0,"postTripMinutes":0,"bundleBy":"none","bundleFirstSeconds":0,"bundleNextSeconds":0,"priorityDistance":0,"priorityTravel":0,"priorityWait":0,"flexibleStart":%t,"startEarliest":%d,"startLatest":%d}}`, on, from, to)
	}
	flexible := "/routes/" + tied["id"].(string)
	c.do("PATCH", flexible, flex(true, 700, 600), 409)
	c.do("PATCH", flexible, flex(true, 600, 1440), 400)
	got := c.do("PATCH", flexible, flex(true, 480, 720), 200)["settings"].(map[string]any)
	if got["flexibleStart"] != true || got["startEarliest"] != 480.0 || got["startLatest"] != 720.0 {
		t.Fatalf("flexible start: %v", got)
	}
	// A profile keeps route settings; a route made with it gets a copy.
	profile := func(name string, roundTrip bool, pre int) string {
		return fmt.Sprintf(`{"name":%q,"routePrefix":"AM","startMinutes":480,"facility":"","driver":"","vehicle":"","settings":{"roundTrip":%t,"autoOptimize":true,"lockLast":false,"travelSlowdown":0,"serviceSlowdown":0,"travelMode":"driving","distanceUnit":"km","directionsBias":"time","avoidHighways":false,"avoidTolls":false,"avoidZones":[],"uTurns":"allow","leftTurns":"allow","rightTurns":"allow","serviceOverrideSeconds":0,"preTripMinutes":%d,"postTripMinutes":0,"bundleBy":"none","bundleFirstSeconds":0,"bundleNextSeconds":0,"priorityDistance":0,"priorityTravel":0,"priorityWait":0,"flexibleStart":false,"startEarliest":0,"startLatest":0}}`, name, roundTrip, pre)
	}
	c.do("POST", "/profiles", profile("Early", false, 20), 201)
	c.do("POST", "/profiles", profile("Early", false, 20), 409)
	if d := c.do("POST", "/profiles", profile("Late", true, 0), 201); d["defaultProfile"] != "Early" || len(d["profiles"].([]any)) != 2 {
		t.Fatalf("profiles: %v", d)
	}
	early := c.do("POST", "/routes", `{"name":"Monday","date":"2026-12-09","startMinutes":480,"profile":"Early"}`, 201)
	if early["name"] != "AM Monday" || early["settings"].(map[string]any)["preTripMinutes"] != 20.0 || early["settings"].(map[string]any)["roundTrip"] != false {
		t.Fatalf("a route from a profile: %v", early)
	}
	c.do("POST", "/routes", `{"name":"Monday","date":"2026-12-09","startMinutes":480,"profile":"Nobody"}`, 404)
	c.do("PUT", "/profiles/Early", profile("Early", false, 45), 200)
	if again := c.do("GET", "/routes/"+early["id"].(string), "", 200); again["settings"].(map[string]any)["preTripMinutes"] != 20.0 {
		t.Fatalf("the route followed its profile: %v", again["settings"])
	}
	c.do("DELETE", "/profiles/Early", "", 409)
	c.do("PUT", "/profiles/Late/default", "", 200)
	c.do("DELETE", "/profiles/Early", "", 200)
	c.do("DELETE", "/profiles/Early", "", 404)
	c.do("PUT", "/profiles/Late", profile("Late", true, 0)[:30]+`"startMinutes":1500}`, 400)
	// Service time rules work out what a stop takes; a file that states the time is believed.
	rule := `{"name":"Install","serviceType":"Install","customer":"","baseSeconds":600,"impactType":"absolute","priority":1,"ranges":[{"min":1,"max":0,"method":"per_unit","impact":60}]}`
	if d := c.do("POST", "/service-rules", rule, 201); len(d["serviceRules"].([]any)) != 1 {
		t.Fatalf("service rules: %v", d)
	}
	c.do("POST", "/service-rules", rule, 409)
	c.do("POST", "/service-rules", `{"name":"Bad","serviceType":"","customer":"","baseSeconds":0,"impactType":"absolute","priority":0,"ranges":[]}`, 400)
	timed := c.do("POST", "/routes", `{"name":"Timed","date":"2026-12-09","startMinutes":540,"keepOrder":true,"stops":[
		{"alias":"A","address":"1 Main","lat":29.9,"lng":-95.4,"details":{"serviceType":"install","pieces":3}},
		{"alias":"B","address":"2 Main","lat":29.77,"lng":-95.36,"details":{"serviceType":"Install","pieces":3,"serviceSeconds":45}},
		{"alias":"C","address":"3 Main","lat":29.8,"lng":-95.36}]}`, 201)
	var seconds []float64
	for _, d := range timed["destinations"].([]any)[1:] {
		seconds = append(seconds, d.(map[string]any)["serviceSeconds"].(float64))
	}
	if !slices.Equal(seconds, []float64{780, 45, 300}) {
		t.Fatalf("service seconds from the rules: %v", seconds)
	}
	c.do("PUT", "/service-rules/Install", strings.Replace(rule, `"baseSeconds":600`, `"baseSeconds":1200`, 1), 200)
	// The route keeps what it had until the rules are applied to it.
	applied := c.do("POST", "/routes/"+timed["id"].(string)+"/service-rules", "", 200)["destinations"].([]any)
	if got := []float64{applied[1].(map[string]any)["serviceSeconds"].(float64), applied[2].(map[string]any)["serviceSeconds"].(float64), applied[3].(map[string]any)["serviceSeconds"].(float64)}; !slices.Equal(got, []float64{1380, 1380, 300}) {
		t.Fatalf("applied: %v", got)
	}
	c.do("POST", "/routes/missing/service-rules", "", 404)
	c.do("PUT", "/service-rules/Nobody", rule, 404)
	c.do("DELETE", "/service-rules/Install", "", 200)
	c.do("DELETE", "/service-rules/Install", "", 404)
	// Without an address search the application says so.
	c.do("GET", "/geocode?q=901+Bagby", "", 503)
	c.do("POST", "/geocode", `{"addresses":["901 Bagby"]}`, 503)

	// Lists: names are added, kept while a route uses them, and capacities changed.
	c.do("GET", "/directory", "", 200)
	c.do("POST", "/directory/drivers", `{"name":"Ann"}`, 201)
	c.do("POST", "/directory/drivers", `{"name":"Ann"}`, 409)
	c.do("POST", "/directory/pilots", `{"name":"Ann"}`, 400)
	c.do("POST", "/directory/vehicles", `{"name":"Van","weight":500}`, 201)
	c.do("PUT", "/directory/vehicles/Van", `{"name":"Van","weight":700,"pieces":10}`, 200)
	c.do("PUT", "/directory/drivers/Ann", `{"name":"Ann","weight":1}`, 409)
	// Skills of a driver and attributes of a vehicle; a capacity change leaves the attributes alone.
	if d := c.do("PUT", "/directory/drivers/Ann/skills", `{"skills":[" Hazmat ","hazmat","Night"]}`, 200); fmt.Sprint(d["driverSkills"]) != "map[Ann:[Hazmat Night]]" {
		t.Fatalf("driver skills: %v", d["driverSkills"])
	}
	c.do("PUT", "/directory/vehicles/Van/skills", `{"skills":["Fridge"]}`, 200)
	c.do("PUT", "/directory/vehicles/Van", `{"name":"Van","weight":800}`, 200)
	if d := c.do("GET", "/directory", "", 200); fmt.Sprint(d["vehicles"].([]any)[0].(map[string]any)["attributes"]) != "[Fridge]" {
		t.Fatalf("attributes: %v", d["vehicles"])
	}
	c.do("PUT", "/directory/drivers/Bob/skills", `{"skills":[]}`, 404)
	c.do("PUT", "/directory/facilities/Yard/skills", `{"skills":[]}`, 409)
	c.do("PUT", "/directory/drivers/Ann/skills", `{"skills":["`+strings.Repeat("x", 51)+`"]}`, 400)
	// A stop asks for skills too.
	asking := c.do("POST", "/routes", `{"name":"Asking","date":"2026-12-09","startMinutes":540,"stops":[{"alias":"X","address":"1 Main","lat":29.77,"lng":-95.36,"details":{"skills":[" Fridge ","fridge"]}}]}`, 201)
	if fmt.Sprint(asking["destinations"].([]any)[1].(map[string]any)["skills"]) != "[Fridge]" {
		t.Fatalf("stop skills: %v", asking["destinations"])
	}
	holder := c.do("POST", "/routes", `{"name":"Holder","date":"2026-12-09","startMinutes":540}`, 201)["id"].(string)
	c.do("PATCH", "/routes/"+holder, `{"driver":"Ann"}`, 200)
	c.do("DELETE", "/directory/drivers/Ann", "", 409)
	c.do("PATCH", "/routes/"+holder, `{"driver":null}`, 200)
	c.do("DELETE", "/directory/drivers/Ann", "", 200)
	c.do("DELETE", "/directory/drivers/Ann", "", 404)
	// Without a solver the application says so.
	c.do("POST", "/plans", `{"name":"P","date":"2026-12-09","startMinutes":540,"endMinutes":1020,"vehicles":[{"vehicle":"Van"}],"stops":[{"alias":"A","address":"B","lat":29.8,"lng":-95.4}]}`, 503)

	c.do("DELETE", id, "", 204)
	c.do("GET", id, "", 404)

	addressBook(t, c)
	orders(t, c)
	territories(t, c)
	avoidanceZones(t, c)

	// The start of new routes: the one that came with the application until the team has its own.
	startOf := func() map[string]any {
		made := c.do("POST", "/routes", `{"name":"S","date":"2026-12-09","startMinutes":540}`, 201)
		return made["destinations"].([]any)[0].(map[string]any)
	}
	before := startOf()
	c.do("PUT", "/directory/depot", `{"address":"  ","lat":30,"lng":-95}`, 400)
	c.do("PUT", "/directory/depot", `{"address":"Yard","lat":91,"lng":-95}`, 400)
	c.do("PUT", "/directory/depot", `{"address":" Our yard ","lat":30,"lng":-95}`, 200)
	if start := startOf(); start["address"] != "Our yard" || start["lat"] != 30.0 || start["isDepot"] != true || start["id"] == before["id"] {
		t.Fatalf("start: %v", start)
	}
	// The demo lists put in at a start must not take it away.
	if err := routes.SeedDirectory(context.Background(), demo.Directory()); err != nil {
		t.Fatal(err)
	}
	if kept := c.do("GET", "/directory", "", 200); kept["depot"].(map[string]any)["address"] != "Our yard" {
		t.Fatalf("depot: %v", kept["depot"])
	}
	if cleared := c.do("DELETE", "/directory/depot", "", 200); cleared["depot"] != nil {
		t.Fatalf("cleared: %v", cleared["depot"])
	}
	if start := startOf(); start["address"] != before["address"] {
		t.Fatalf("start after clearing: %v", start)
	}
}

// addressBook goes through the life of a contact, and of a destination made from one.
func addressBook(t *testing.T, c client) {
	added := c.doList("POST", "/contacts", `{"contacts":[
		{"alias":" Cafe ","address":" 1 Main St ","lat":29.8,"lng":-95.4,"group":"North","firstName":"Ann","phone":"555",
		 "timeWindows":[{"from":600,"to":720}],"serviceSeconds":900,"custom":[{"name":"Gate","value":"12"},{"name":"Empty","value":""}]},
		{"alias":"","address":"2 Oak St","lat":29.9,"lng":-95.3}]}`, 201)
	cafe, oak := added[0], added[1]
	if cafe["alias"] != "Cafe" || cafe["address"] != "1 Main St" || len(cafe["custom"].([]any)) != 1 {
		t.Fatalf("added: %v", cafe)
	}
	// What was not said is what a new destination has; a nameless contact goes by its address.
	if oak["alias"] != "2 Oak St" || oak["stopType"] != "DELIVERY" || oak["serviceSeconds"] != 300.0 || oak["priority"] != 1.0 {
		t.Fatalf("defaults: %v", oak)
	}
	c.do("POST", "/contacts", `{"contacts":[{"alias":"x","address":"  ","lat":29,"lng":-95}]}`, 400)
	// One refused contact keeps the whole batch out.
	c.do("POST", "/contacts", `{"contacts":[{"alias":"ok","address":"a","lat":29,"lng":-95},
		{"alias":"bad","address":"b","lat":29,"lng":-95,"timeWindows":[{"from":700,"to":600}]}]}`, 409)

	path := "/contacts/" + jsonNumber(cafe["id"])
	if edited := c.do("PUT", path, `{"alias":"Bistro","address":"1 Main St","lat":29.8,"lng":-95.4}`, 200); edited["alias"] != "Bistro" || edited["group"] != "" || edited["id"] != cafe["id"] {
		t.Fatalf("an edit replaces the contact: %v", edited)
	}
	c.do("PUT", "/contacts/999999", `{"alias":"x","address":"y","lat":29,"lng":-95}`, 404)
	if list := c.doList("GET", "/contacts", "", 200); len(list) != 2 {
		t.Fatalf("list: %v", list)
	}

	// A destination remembers which contact it was made from, however it was added.
	stop := `"alias":"Cafe","address":"1 Main St","lat":29.8,"lng":-95.4,"contactId":` + jsonNumber(cafe["id"]) + `,"details":{"phone":"555","timeWindows":[{"from":600,"to":720}]}`
	made := c.do("POST", "/routes", `{"name":"From the book","date":"2026-12-10","startMinutes":540,"stops":[{`+stop+`}]}`, 201)
	check := func(route map[string]any, at int) {
		t.Helper()
		d := route["destinations"].([]any)[at].(map[string]any)
		if d["contactId"] != cafe["id"] || d["phone"] != "555" || len(d["timeWindows"].([]any)) != 1 {
			t.Fatalf("from the book: %v", d)
		}
	}
	check(made, 1)
	route := "/routes/" + made["id"].(string)
	depot := made["destinations"].([]any)[0].(map[string]any)
	check(c.do("POST", route+"/stops", `{`+stop+`,"after":`+jsonNumber(depot["id"])+`}`, 201), 1)
	if again := c.do("POST", route+"/stops", `{`+stop+`}`, 201); len(again["destinations"].([]any)) != 4 {
		t.Fatalf("added at the end: %v", again)
	}

	c.do("POST", "/contacts/remove", `{"ids":[`+jsonNumber(cafe["id"])+`,`+jsonNumber(oak["id"])+`]}`, 204)
	if list := c.doList("GET", "/contacts", "", 200); len(list) != 0 {
		t.Fatalf("removed: %v", list)
	}
	// Routes keep their own copy.
	check(c.do("GET", route, "", 200), 1)
	c.do("DELETE", route, "", 204)
}

// orders goes through the life of an order: planned on a day, put in a route, visited.
func orders(t *testing.T, c client) {
	added := c.doList("POST", "/orders", `{"orders":[
		{"contact":{"alias":" Parcel ","address":" 1 Main St ","lat":29.8,"lng":-95.4,"weight":3,"timeWindows":[{"from":600,"to":720}]},"scheduledFor":"2026-12-20"},
		{"contact":{"alias":"","address":"2 Oak St","lat":29.9,"lng":-95.3}}]}`, 201)
	parcel, loose := added[0], added[1]
	contact := func(o map[string]any) map[string]any { return o["contact"].(map[string]any) }
	if contact(parcel)["alias"] != "Parcel" || parcel["status"] != "scheduled" || loose["status"] != "new" || loose["scheduledFor"] != "" || parcel["canceled"] != false {
		t.Fatalf("added: %v %v", parcel, loose)
	}
	c.do("POST", "/orders", `{"orders":[{"contact":{"alias":"x","address":"  ","lat":29,"lng":-95}}]}`, 400)
	c.do("POST", "/orders", `{"orders":[{"contact":{"alias":"x","address":"a","lat":29,"lng":-95},"scheduledFor":"20/12/2026"}]}`, 409)

	id := jsonNumber(parcel["id"])
	edited := c.do("PUT", "/orders/"+id, `{"contact":{"alias":"Box","address":"1 Main St","lat":29.8,"lng":-95.4},"scheduledFor":"2026-12-21"}`, 200)
	if contact(edited)["alias"] != "Box" || edited["scheduledFor"] != "2026-12-21" || edited["createdAt"] != parcel["createdAt"] {
		t.Fatalf("an edit replaces what the order says: %v", edited)
	}
	c.do("PUT", "/orders/999999", `{"contact":{"alias":"x","address":"y","lat":29,"lng":-95}}`, 404)

	// Cancel, bring back and reschedule are done to all of them or none.
	both := `[` + id + `,` + jsonNumber(loose["id"]) + `]`
	for _, o := range c.doList("POST", "/orders/bulk", `{"ids":`+both+`,"action":"cancel"}`, 200) {
		if o["status"] != "canceled" {
			t.Fatalf("canceled: %v", o)
		}
	}
	c.do("POST", "/orders/bulk", `{"ids":[`+id+`,999999],"action":"restore"}`, 404)
	if list := c.doList("GET", "/orders", "", 200); list[0]["status"] != "canceled" {
		t.Fatalf("one unknown id keeps the rest as they were: %v", list)
	}
	for _, o := range c.doList("POST", "/orders/bulk", `{"ids":`+both+`,"action":"reschedule","scheduledFor":"2026-12-22"}`, 200) {
		if o["status"] != "scheduled" || o["scheduledFor"] != "2026-12-22" || o["canceled"] != false {
			t.Fatalf("a new day brings an order back: %v", o)
		}
	}
	c.do("POST", "/orders/bulk", `{"ids":`+both+`,"action":"reschedule","scheduledFor":"soon"}`, 409)
	c.do("POST", "/orders/bulk", `{"ids":`+both+`,"action":"reschedule"}`, 409)

	// A destination remembers its order, and the order follows it.
	stop := `"alias":"Box","address":"1 Main St","lat":29.8,"lng":-95.4,"orderId":` + id + `,"details":{"weight":3,"timeWindows":[{"from":600,"to":720}]}`
	made := c.do("POST", "/routes", `{"name":"Deliveries","date":"2026-12-22","startMinutes":540,"stops":[{`+stop+`}]}`, 201)
	route := "/routes/" + made["id"].(string)
	d := made["destinations"].([]any)[1].(map[string]any)
	if d["orderId"] != parcel["id"] || d["weight"] != 3.0 || len(d["timeWindows"].([]any)) != 1 {
		t.Fatalf("from the order: %v", d)
	}
	status := func() map[string]any {
		t.Helper()
		for _, o := range c.doList("GET", "/orders", "", 200) {
			if jsonNumber(o["id"]) == id {
				return o
			}
		}
		t.Fatal("the order is gone")
		return nil
	}
	if o := status(); o["status"] != "routed" || o["routeId"] != made["id"] || o["routeName"] != "Deliveries" || o["routes"] != 1.0 {
		t.Fatalf("routed: %v", o)
	}
	c.do("PUT", route+"/status", `{"status":"started"}`, 200)
	c.do("PUT", route+"/stops/"+jsonNumber(d["id"])+"/visit", `{"status":"done"}`, 200)
	if o := status(); o["status"] != "closed" {
		t.Fatalf("delivered: %v", o)
	}
	// What is done is done: it cannot be canceled or moved to another day.
	c.do("POST", "/orders/bulk", `{"ids":[`+id+`],"action":"cancel"}`, 409)
	c.do("POST", "/orders/bulk", `{"ids":[`+id+`],"action":"reschedule","scheduledFor":"2026-12-30"}`, 409)
	c.do("DELETE", route, "", 204)
	if o := status(); o["status"] != "scheduled" || o["routeId"] != "" || o["routes"] != 0.0 {
		t.Fatalf("the route is gone and the order is to be planned again: %v", o)
	}
	c.do("POST", "/orders/remove", `{"ids":`+both+`}`, 204)
	if list := c.doList("GET", "/orders", "", 200); len(list) != 0 {
		t.Fatalf("removed: %v", list)
	}
}

// territories goes through the life of a territory.
func territories(t *testing.T, c client) {
	square := `{"type":"polygon","points":[{"lat":29.7,"lng":-95.4},{"lat":29.7,"lng":-95.3},{"lat":29.8,"lng":-95.3}]}`
	added := c.doList("POST", "/territories", `{"territories":[
		{"name":" North ","color":"#2563EB","shape":`+square+`},
		{"name":"Depot area","color":"#16a34a","shape":{"type":"circle","points":[{"lat":29.76,"lng":-95.36}],"radius":1500}},
		{"name":"Block","color":"#dc2626","shape":{"type":"rectangle","points":[{"lat":29.7,"lng":-95.4},{"lat":29.8,"lng":-95.3}]}}]}`, 201)
	north, depot, block := added[0], added[1], added[2]
	shape := func(v map[string]any) map[string]any { return v["shape"].(map[string]any) }
	if north["name"] != "North" || north["color"] != "#2563eb" || len(shape(north)["points"].([]any)) != 3 || shape(north)["radius"] != nil {
		t.Fatalf("added: %v", north)
	}
	if shape(depot)["radius"] != 1500.0 || shape(block)["type"] != "rectangle" {
		t.Fatalf("shapes: %v %v", depot, block)
	}

	// A name is taken regardless of case, and a refused one keeps the whole batch out.
	c.do("POST", "/territories", `{"territories":[{"name":"NORTH","color":"#000000","shape":`+square+`}]}`, 409)
	c.do("POST", "/territories", `{"territories":[{"name":"Fresh","color":"#000000","shape":`+square+`},{"name":"fresh","color":"#000000","shape":`+square+`}]}`, 409)
	c.do("POST", "/territories", `{"territories":[{"name":"Flat","color":"#000000","shape":{"type":"rectangle","points":[{"lat":1,"lng":1},{"lat":1,"lng":2}]}}]}`, 409)
	c.do("POST", "/territories", `{"territories":[{"name":"Bad color","color":"blue","shape":`+square+`}]}`, 400)
	if list := c.doList("GET", "/territories", "", 200); len(list) != 3 {
		t.Fatalf("a refused batch left something behind: %v", list)
	}

	path := "/territories/" + jsonNumber(north["id"])
	moved := c.do("PUT", path, `{"name":"North","color":"#000000","shape":{"type":"circle","points":[{"lat":29.9,"lng":-95.3}],"radius":800}}`, 200)
	if moved["color"] != "#000000" || shape(moved)["type"] != "circle" || shape(moved)["radius"] != 800.0 {
		t.Fatalf("an edit replaces the territory: %v", moved)
	}
	c.do("PUT", path, `{"name":"depot AREA","color":"#000000","shape":`+square+`}`, 409)
	c.do("PUT", "/territories/999999", `{"name":"x","color":"#000000","shape":`+square+`}`, 404)

	c.do("POST", "/territories/remove", `{"ids":[`+jsonNumber(north["id"])+`,`+jsonNumber(depot["id"])+`,`+jsonNumber(block["id"])+`]}`, 204)
	if list := c.doList("GET", "/territories", "", 200); len(list) != 0 {
		t.Fatalf("removed: %v", list)
	}
	// A name that was given up can be used again.
	c.doList("POST", "/territories", `{"territories":[{"name":"North","color":"#000000","shape":`+square+`}]}`, 201)
	c.do("POST", "/territories/remove", `{"ids":[`+jsonNumber(c.doList("GET", "/territories", "", 200)[0]["id"])+`]}`, 204)
}

// avoidanceZones: a route switched to avoid a zone leaves the stops in it out of its optimization.
func avoidanceZones(t *testing.T, c client) {
	zone := c.doList("POST", "/territories", `{"territories":[{"name":"Flood","color":"#dc2626","avoid":true,"shape":{"type":"circle","points":[{"lat":29.7,"lng":-95.3}],"radius":1000}}]}`, 201)[0]
	if zone["avoid"] != true {
		t.Fatalf("a zone says it is one: %v", zone)
	}
	if plain := c.doList("POST", "/territories", `{"territories":[{"name":"Plain","color":"#000000","shape":{"type":"circle","points":[{"lat":29.9,"lng":-95.3}],"radius":10}}]}`, 201)[0]; plain["avoid"] != false {
		t.Fatalf("a territory is not a zone: %v", plain)
	}

	route := c.do("POST", "/routes", `{"name":"Zoned","date":"2026-12-08","startMinutes":540}`, 201)
	id := "/routes/" + route["id"].(string)
	for _, at := range []string{`"alias":"Dry","address":"A","lat":29.8,"lng":-95.4`, `"alias":"Wet","address":"B","lat":29.7,"lng":-95.3`, `"alias":"Dry too","address":"C","lat":29.85,"lng":-95.45`} {
		c.do("POST", id+"/stops", `{`+at+`}`, 201)
	}
	// Without the zone switched on nothing is left out, and the answer is the route alone.
	if left := c.doList("POST", id+"/optimize", "", 200); len(left) != 1 || len(left[0]["destinations"].([]any)) != 4 {
		t.Fatalf("optimized without zones: %v", left)
	}

	settings := route["settings"].(map[string]any)
	settings["avoidZones"] = []any{zone["id"]}
	c.do("PATCH", id, `{"settings":`+jsonNumber(settings)+`}`, 200)
	tooMany := maps.Clone(settings)
	tooMany["avoidZones"] = make([]any, 26)
	for i := range tooMany["avoidZones"].([]any) {
		tooMany["avoidZones"].([]any)[i] = i + 1
	}
	c.do("PATCH", id, `{"settings":`+jsonNumber(tooMany)+`}`, 400)

	answer := c.doList("POST", id+"/optimize", "", 200)
	if len(answer) != 2 {
		t.Fatalf("optimized with a zone: %v", answer)
	}
	aliases := func(r map[string]any) (out []string) {
		for _, d := range r["destinations"].([]any) {
			out = append(out, d.(map[string]any)["alias"].(string))
		}
		return out
	}
	if got := aliases(answer[0]); len(got) != 3 || slices.Contains(got, "Wet") {
		t.Fatalf("the route keeps the stop in the zone: %v", got)
	}
	if got := aliases(answer[1]); len(got) != 2 || got[1] != "Wet" || answer[1]["name"] != "Zoned Unrouted" || answer[1]["date"] != "2026-12-08" {
		t.Fatalf("the unrouted route: %v %v", got, answer[1]["name"])
	}
	// The same call again has nothing more to leave out.
	if again := c.doList("POST", id+"/optimize", "", 200); len(again) != 1 {
		t.Fatalf("optimized again: %v", again)
	}
	c.do("POST", "/routes/bulk", `{"action":"remove","ids":["`+route["id"].(string)+`","`+answer[1]["id"].(string)+`"]}`, 200)
	c.do("POST", "/territories/remove", `{"ids":[`+jsonNumber(zone["id"])+`,`+jsonNumber(c.doList("GET", "/territories", "", 200)[1]["id"])+`]}`, 204)

	templates(t, c)
	messages(t, c)
	activity(t, c)
	geofences(t, c)
	notifications(t, c)
	trackedOrders(t, c)
}

// messages: the office tells the driver of a route something, which the driver sees and cannot answer.
func messages(t *testing.T, c client) {
	route := c.do("POST", "/routes", `{"name":"Talk","date":"2026-12-07","startMinutes":540}`, 201)
	id := "/routes/" + route["id"].(string)
	c.do("POST", id+"/messages", `{"text":"Hello"}`, 409)
	c.do("PATCH", id, `{"driver":"Driver 0001","vehicle":"Vehicle 0001"}`, 200)
	c.do("POST", id+"/messages", `{"text":" "}`, 400)
	c.do("POST", id+"/messages", `{"text":""}`, 400)
	sent := c.do("POST", id+"/messages", `{"text":"Gate code is 1234"}`, 201)
	list, _ := sent["messages"].([]any)
	if len(list) != 1 || list[0].(map[string]any)["text"] != "Gate code is 1234" || list[0].(map[string]any)["id"] != float64(1) {
		t.Fatalf("messages: %v", sent["messages"])
	}
	if again := c.do("GET", id, "", 200); len(again["messages"].([]any)) != 1 {
		t.Fatalf("not kept: %v", again["messages"])
	}
	if other := c.do("POST", "/routes", `{"name":"Quiet","date":"2026-12-07","startMinutes":540}`, 201); other["messages"] != nil {
		t.Fatalf("a route without messages: %v", other["messages"])
	}
	c.do("DELETE", id, "", 204)
}

// templates: a template keeps out of the routes, makes a route for each due day once, and is never driven.
func templates(t *testing.T, c client) {
	source := c.do("POST", "/routes", `{"name":"Source","date":"2026-12-07","startMinutes":540}`, 201)
	from := "/routes/" + source["id"].(string)
	c.do("POST", from+"/stops", `{"alias":"A","address":"B","lat":29.8,"lng":-95.4}`, 201)
	made := c.do("POST", from+"/template", `{"name":"Weekday run"}`, 201)
	tpl := "/templates/" + made["id"].(string)
	if made["recurrence"] == nil || made["recurrence"].(map[string]any)["advanceDays"] != float64(7) || len(made["destinations"].([]any)) != 2 {
		t.Fatalf("template: %v", made)
	}
	c.do("POST", from+"/template", `{"name":"weekday RUN"}`, 409)
	c.do("POST", from+"/template", `{"name":" "}`, 400)
	c.do("POST", "/routes/"+made["id"].(string)+"/template", `{"name":"Again"}`, 409)
	c.do("PATCH", "/routes/"+made["id"].(string), `{"driver":"Driver 0001","vehicle":"Vehicle 0001"}`, 200)
	if refused := c.do("POST", "/routes/"+made["id"].(string)+"/dispatch", "", 409); !strings.Contains(refused["error"].(string), "template") {
		t.Fatalf("dispatching a template: %v", refused)
	}
	c.do("PUT", "/routes/"+made["id"].(string)+"/status", `{"status":"started"}`, 409)
	if listed := c.doList("GET", "/templates", "", 200); len(listed) != 1 || listed[0]["id"] != made["id"] {
		t.Fatalf("templates: %v", listed)
	}
	for _, r := range c.doList("GET", "/routes", "", 200) {
		if r["id"] == made["id"] {
			t.Fatal("a template is in the list of routes")
		}
	}

	rule := `{"from":"2026-12-07","to":"","forever":true,"frequency":"daily","every":1,"active":true}`
	c.do("PUT", tpl+"/recurrence", `{"rules":[{"from":"2026-12-07","to":"2026-12-01","forever":false,"frequency":"daily","every":1,"active":true}],"exceptions":[],"advanceDays":2}`, 409)
	c.do("PUT", tpl+"/recurrence", `{"rules":[{"from":"2026-12-07","to":"","forever":true,"frequency":"hourly","every":1,"active":true}],"exceptions":[],"advanceDays":2}`, 400)
	set := c.do("PUT", tpl+"/recurrence", `{"rules":[`+rule+`],"exceptions":[{"date":"2026-12-08","active":true}],"advanceDays":2}`, 200)
	if set["recurrence"].(map[string]any)["summary"] != "every day" {
		t.Fatalf("recurrence: %v", set["recurrence"])
	}

	// The 7th, 8th and 9th are due; the 8th is an exception.
	routes := c.doList("POST", tpl+"/routes", "", 201)
	if len(routes) != 2 || routes[0]["date"] != "2026-12-07" || routes[1]["date"] != "2026-12-09" || routes[0]["templateId"] != made["id"] || routes[0]["recurrence"] != nil {
		t.Fatalf("made: %v", routes)
	}
	if again := c.doList("POST", tpl+"/routes", "", 201); len(again) != 0 {
		t.Fatalf("made twice: %v", again)
	}
	if got := c.do("GET", "/routes/"+routes[0]["id"].(string), "", 200); len(got["destinations"].([]any)) != 2 {
		t.Fatalf("a route has the stops of its template: %v", got)
	}
	// A change of the template reaches the routes that are still to be driven, not a locked one.
	first, second := "/routes/"+routes[0]["id"].(string), "/routes/"+routes[1]["id"].(string)
	c.do("PUT", first+"/lock", `{"locked":true}`, 200)
	c.do("POST", "/routes/"+made["id"].(string)+"/stops", `{"alias":"C","address":"D","lat":29.9,"lng":-95.5}`, 201)
	if got := c.do("GET", second, "", 200); len(got["destinations"].([]any)) != 3 || got["date"] != "2026-12-09" || got["name"] != "Weekday run" {
		t.Fatalf("the route did not follow its template: %v", got)
	}
	if got := c.do("GET", first, "", 200); len(got["destinations"].([]any)) != 2 {
		t.Fatalf("a locked route followed its template: %v", got)
	}
	c.do("PUT", first+"/lock", `{"locked":false}`, 200)
	// What was made is not made again, even when it was deleted.
	c.do("DELETE", "/routes/"+routes[1]["id"].(string), "", 204)
	if again := c.doList("POST", tpl+"/routes", "", 201); len(again) != 0 {
		t.Fatalf("a deleted route came back: %v", again)
	}

	c.do("DELETE", tpl, "", 204)
	c.do("DELETE", tpl, "", 404)
	c.do("DELETE", from, "", 204)
	c.do("GET", "/routes/"+routes[0]["id"].(string), "", 200)
	c.do("DELETE", "/routes/"+routes[0]["id"].(string), "", 204)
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

// activity: the events of the routes of some days, newest first, with what they matter, and only of one facility if asked.
func activity(t *testing.T, c client) {
	day := "2031-05-05"
	make := func(name, date string, facility string) string {
		id := c.do("POST", "/routes", `{"name":"`+name+`","date":"`+date+`","startMinutes":540}`, 201)["id"].(string)
		if facility != "" {
			c.do("PATCH", "/routes/"+id, `{"facility":"`+facility+`"}`, 200)
		}
		return id
	}
	first := make("Watched", day, "Facility 0001")
	other := make("Elsewhere", day, "Facility 0002")
	later := make("Another day", "2031-05-06", "Facility 0001")
	c.do("POST", "/routes/"+first+"/stops", `{"alias":"A","address":"B","lat":29.8,"lng":-95.4}`, 201)
	c.do("PUT", "/routes/"+first+"/status", `{"status":"paused"}`, 200)

	all := c.doList("GET", "/activity?from="+day+"&to="+day, "", 200)
	routes := map[any]bool{}
	var paused map[string]any
	for _, e := range all {
		routes[e["routeName"]] = true
		if e["text"] == "Status changed to Paused" {
			paused = e
		}
	}
	if !routes["Watched"] || !routes["Elsewhere"] || routes["Another day"] {
		t.Fatalf("routes: %v", routes)
	}
	if paused == nil || paused["priority"] != "high" || paused["routeId"] != first || paused["routeName"] != "Watched" {
		t.Fatalf("paused: %v", paused)
	}
	for i := 1; i < len(all); i++ {
		if all[i-1]["at"].(string) < all[i]["at"].(string) {
			t.Fatalf("not newest first at %d", i)
		}
	}
	only := c.doList("GET", "/activity?from="+day+"&to="+day+"&facility=Facility%200002", "", 200)
	for _, e := range only {
		if e["routeId"] != other {
			t.Fatalf("another facility: %v", e)
		}
	}
	if len(only) == 0 {
		t.Fatal("nothing of the facility")
	}
	c.do("GET", "/activity?from="+day, "", 400)
	for _, id := range []string{first, other, later} {
		c.do("DELETE", "/routes/"+id, "", 204)
	}
}

// geofences finds the visits of a driver from the positions, in the circle of the team or the area of a client.
func geofences(t *testing.T, c client) {
	c.do("PUT", "/directory/geofences", `{"enabled":true,"radius":5,"minVisitSeconds":0}`, 400)
	c.do("PUT", "/directory/geofences", `{"enabled":true,"radius":100,"minVisitSeconds":4000}`, 400)
	d := c.do("PUT", "/directory/geofences", `{"enabled":true,"radius":100,"minVisitSeconds":60}`, 200)
	if g := d["geofences"].(map[string]any); g["enabled"] != true || g["radius"] != 100.0 || g["minVisitSeconds"] != 60.0 {
		t.Fatalf("settings: %v", g)
	}
	defer c.do("PUT", "/directory/geofences", `{"enabled":false,"radius":150,"minVisitSeconds":0}`, 200)

	// A client has an area of its own; one that is not drawn right is refused.
	area := `"geofence":{"name":"Back gate","minVisitSeconds":30,"shape":{"type":"rectangle","points":[{"lat":29.7995,"lng":-95.4005},{"lat":29.8005,"lng":-95.3995}]}}`
	c.do("POST", "/contacts", `{"contacts":[{"alias":"Gate","address":"1 Gate St","lat":29.8,"lng":-95.4,"geofence":{"name":"","minVisitSeconds":0,"shape":{"type":"circle","points":[{"lat":29,"lng":-95}],"radius":5}}}]}`, 400)
	c.do("POST", "/contacts", `{"contacts":[{"alias":"Gate","address":"1 Gate St","lat":29.8,"lng":-95.4,"geofence":{"name":"x","minVisitSeconds":0,"shape":{"type":"polygon","points":[{"lat":29,"lng":-95},{"lat":29,"lng":-94}]}}}]}`, 409)
	added := c.doList("POST", "/contacts", `{"contacts":[{"alias":"Gate","address":"1 Gate St","lat":29.8,"lng":-95.4,`+area+`},{"alias":"Plain","address":"2 Plain St","lat":29.9,"lng":-95.3}]}`, 201)
	gate, plain := added[0], added[1]
	if g, ok := gate["geofence"].(map[string]any); !ok || g["name"] != "Back gate" || g["minVisitSeconds"] != 30.0 || g["shape"].(map[string]any)["type"] != "rectangle" {
		t.Fatalf("geofence: %v", gate["geofence"])
	}
	if plain["geofence"] != nil {
		t.Fatalf("a client without one: %v", plain["geofence"])
	}
	stop := func(contact map[string]any) string {
		return `{"alias":"` + contact["alias"].(string) + `","address":"x","lat":` + jsonNumber(contact["lat"]) + `,"lng":` + jsonNumber(contact["lng"]) + `,"contactId":` + jsonNumber(contact["id"]) + `}`
	}
	made := c.do("POST", "/routes", `{"name":"Geofences","date":"2031-06-01","startMinutes":540,"stops":[`+stop(gate)+`,`+stop(plain)+`]}`, 201)
	id := "/routes/" + made["id"].(string)
	defer func() {
		c.do("DELETE", id, "", 204)
		c.do("POST", "/contacts/remove", `{"ids":[`+jsonNumber(gate["id"])+`,`+jsonNumber(plain["id"])+`]}`, 204)
	}()
	arrival := func(alias string) (any, any) {
		t.Helper()
		for _, d := range c.do("GET", id, "", 200)["destinations"].([]any) {
			if d := d.(map[string]any); d["alias"] == alias {
				return d["arrivedAt"], d["departedAt"]
			}
		}
		t.Fatalf("no stop %s", alias)
		return nil, nil
	}

	// The driver stays at the gate for 40 s, which is enough for its 30, then at the plain stop, where the
	// circle of the team asks for 60.
	c.do("POST", id+"/tracking", `{"points":[{"second":32400,"lat":29.7999,"lng":-95.4,"speedKmh":0}]}`, 204)
	if came, _ := arrival("Gate"); came != nil {
		t.Fatalf("the gate was not stayed at for 30 s: %v", came)
	}
	c.do("POST", id+"/tracking", `{"points":[{"second":32440,"lat":29.7999,"lng":-95.4,"speedKmh":0}]}`, 204)
	if came, left := arrival("Gate"); came != 540.0 || left != nil {
		t.Fatalf("gate: came %v, left %v", came, left)
	}
	c.do("POST", id+"/tracking", `{"points":[{"second":32500,"lat":29.9,"lng":-95.3,"speedKmh":0}]}`, 204)
	if came, left := arrival("Gate"); came != 540.0 || left != 541.0 {
		t.Fatalf("gate: came %v, left %v", came, left)
	}
	if came, _ := arrival("Plain"); came != nil {
		t.Fatalf("plain: came %v after one position", came)
	}
	c.do("POST", id+"/tracking", `{"points":[{"second":32560,"lat":29.9,"lng":-95.3,"speedKmh":0}]}`, 204)
	if came, left := arrival("Plain"); came != 541.0 || left != nil {
		t.Fatalf("plain: came %v, left %v", came, left)
	}
	c.do("POST", id+"/tracking", `{"points":[{"second":32700,"lat":30.5,"lng":-95.3,"speedKmh":50}]}`, 204)
	if came, left := arrival("Plain"); came != 541.0 || left != 545.0 {
		t.Fatalf("plain: came %v, left %v", came, left)
	}
	var found int
	for _, e := range c.doList("GET", id+"/events", "", 200) {
		if e["kind"] == "geofence" {
			found++
		}
	}
	if found != 4 {
		t.Fatalf("%d geofence events, want 4", found)
	}

	// Switched off, positions say nothing about visits.
	c.do("PUT", "/directory/geofences", `{"enabled":false,"radius":100,"minVisitSeconds":0}`, 200)
	again := c.do("POST", "/routes", `{"name":"Geofences off","date":"2031-06-01","startMinutes":540,"stops":[`+stop(plain)+`]}`, 201)
	off := "/routes/" + again["id"].(string)
	defer c.do("DELETE", off, "", 204)
	c.do("POST", off+"/tracking", `{"points":[{"second":32400,"lat":29.9,"lng":-95.3,"speedKmh":0},{"second":32500,"lat":29.9,"lng":-95.3,"speedKmh":0}]}`, 204)
	for _, d := range c.do("GET", off, "", 200)["destinations"].([]any) {
		if d.(map[string]any)["arrivedAt"] != nil {
			t.Fatalf("found with geofences off: %v", d)
		}
	}
}

// notifications: the team writes the messages once; a visit on a route writes down what its customers are told.
func notifications(t *testing.T, c client) {
	const settings = `"templates":[{"event":"completed","channel":"sms","subject":"","text":"Hi {{first_name}}, we came at {{arrival_time_formatted}}","enabled":true},` +
		`{"event":"completed","channel":"email","subject":"Delivered to {{name}}","text":"Order {{order_no}} is here","enabled":true},` +
		`{"event":"next-stop","channel":"sms","subject":"","text":"We are coming to {{alias}}","enabled":true},` +
		`{"event":"failed","channel":"sms","subject":"","text":"Sorry, {{first_name}}","enabled":false}]`
	c.do("PUT", "/directory/notifications", `{"from":0,"to":1439,"templates":[{"event":"failed","channel":"sms","subject":"","text":"Hi {{nobody}}","enabled":true}]}`, 409)
	c.do("PUT", "/directory/notifications", `{"from":600,"to":600,"templates":[]}`, 409)
	c.do("PUT", "/directory/notifications", `{"from":0,"to":1439,"templates":[{"event":"arrived","channel":"sms","subject":"","text":"x","enabled":true}]}`, 400)
	d := c.do("PUT", "/directory/notifications", `{"from":0,"to":1439,`+settings+`}`, 200)
	if n := d["notifications"].(map[string]any); n["from"] != 0.0 || n["to"] != 1439.0 || len(n["templates"].([]any)) != 4 {
		t.Fatalf("settings: %v", n)
	}
	defer c.do("PUT", "/directory/notifications", `{"from":480,"to":1200,"templates":[]}`, 200)

	made := c.do("POST", "/routes", `{"name":"Notified","date":"2031-07-01","startMinutes":540,"stops":[`+
		`{"alias":"Jo","address":"1 A St","lat":29.8,"lng":-95.4},{"alias":"Bo","address":"2 B St","lat":29.9,"lng":-95.3}]}`, 201)
	id := "/routes/" + made["id"].(string)
	defer c.do("DELETE", id, "", 204)
	stops := c.do("GET", id, "", 200)["destinations"].([]any)
	jo, bo := id+"/stops/"+jsonNumber(stops[1].(map[string]any)["id"]), id+"/stops/"+jsonNumber(stops[2].(map[string]any)["id"])
	c.do("PATCH", jo, `{"customerName":"Jo Smith","phone":"+1 555 0100","email":"jo@example.com","orderNo":"O-1"}`, 200)
	c.do("PATCH", bo, `{"customerName":"Bo","phone":"+1 555 0101"}`, 200)
	history := func() []map[string]any {
		return c.doList("GET", "/notifications?from=2031-07-01&to=2031-07-01", "", 200)
	}
	if len(history()) != 0 {
		t.Fatalf("nothing happened yet: %v", history())
	}
	c.do("PUT", jo+"/visit", `{"status":"done","arrivedAt":615}`, 200)
	got := history()
	// Newest first: the next stop was written after the completed ones.
	if len(got) != 3 || got[0]["event"] != "next-stop" || got[0]["alias"] != "Bo" || got[0]["text"] != "We are coming to Bo" || got[0]["status"] != "recorded" {
		t.Fatalf("history: %v", got)
	}
	var sms, email map[string]any
	for _, n := range got[1:] {
		if n["event"] != "completed" || n["alias"] != "Jo" || n["routeName"] != "Notified" {
			t.Fatalf("history: %v", got)
		}
		if n["channel"] == "sms" {
			sms = n
		} else {
			email = n
		}
	}
	if sms["to"] != "+1 555 0100" || sms["text"] != "Hi Jo, we came at 10:15 AM" || email["to"] != "jo@example.com" || email["subject"] != "Delivered to Jo Smith" || email["text"] != "Order O-1 is here" {
		t.Fatalf("messages: %v %v", sms, email)
	}
	// The same report again writes nothing; a failure has a message too, but it is switched off.
	c.do("PUT", jo+"/visit", `{"status":"done"}`, 200)
	c.do("PUT", bo+"/visit", `{"status":"failed"}`, 200)
	if got = history(); len(got) != 3 {
		t.Fatalf("history: %v", got)
	}
	// Bo has a phone but no email: the message that cannot go out is written all the same, and says why.
	c.do("PUT", bo+"/visit", `{"status":"pending"}`, 200)
	c.do("PUT", bo+"/visit", `{"status":"done"}`, 200)
	got = history()
	if len(got) != 5 || got[0]["alias"] != "Bo" || got[1]["alias"] != "Bo" {
		t.Fatalf("history: %v", got)
	}
	for _, n := range got[:2] {
		if (n["channel"] == "email") != (n["status"] == "no-recipient") || (n["channel"] == "email" && n["to"] != "") {
			t.Fatalf("Bo: %v", n)
		}
	}
	c.do("GET", "/notifications?from=2031-07-02", "", 400)
	if other := c.doList("GET", "/notifications?from=2031-08-01&to=2031-08-02", "", 200); len(other) != 0 {
		t.Fatalf("other days: %v", other)
	}
}

// Whoever has the number of a stop finds it, whatever the case; of one number on two routes the later date wins.
func trackedOrders(t *testing.T, c client) {
	anonymous := c
	anonymous.session = ""
	var ids []string
	removed := map[string]bool{}
	for _, date := range []string{"2031-08-01", "2031-08-02"} {
		made := c.do("POST", "/routes", `{"name":"Tracked `+date+`","date":"`+date+`","startMinutes":540,"stops":[{"alias":"Jo","address":"1 A St","lat":29.8,"lng":-95.4}]}`, 201)
		id := "/routes/" + made["id"].(string)
		defer func() {
			if !removed[id] {
				c.do("DELETE", id, "", 204)
			}
		}()
		stop := jsonNumber(c.do("GET", id, "", 200)["destinations"].([]any)[1].(map[string]any)["id"])
		c.do("PATCH", id+"/stops/"+stop, `{"trackingNumber":"Same-Number-77"}`, 200)
		ids = append(ids, id)
	}
	got := anonymous.do("GET", "/track/same-number-77", "", 200)
	if got["number"] != "Same-Number-77" || got["date"] != "2031-08-02" || got["status"] != "preparing" {
		t.Fatalf("tracked: %v", got)
	}
	// The route that was found is gone: the other one answers.
	c.do("DELETE", ids[1], "", 204)
	removed[ids[1]] = true
	if got = anonymous.do("GET", "/track/Same-Number-77", "", 200); got["date"] != "2031-08-01" {
		t.Fatalf("tracked after: %v", got)
	}
	anonymous.do("GET", "/track/Same-Number-7", "", 404)
	anonymous.do("GET", "/track/%25", "", 404)
}
