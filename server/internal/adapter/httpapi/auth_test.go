package httpapi_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"routeplanner/internal/adapter/httpapi"
	"routeplanner/internal/adapter/memory"
	"routeplanner/internal/demo"
	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func newServer(t *testing.T, config httpapi.Config) (client, *usecase.Routes) {
	t.Helper()
	repo := memory.New()
	now := func() time.Time { return time.Date(2026, 12, 7, 9, 0, 0, 0, time.UTC) }
	routes := usecase.NewRoutes(repo, now, demo.Depot(), usecase.Services{})
	ctx := context.Background()
	if err := routes.SeedDirectory(ctx, demo.Directory()); err != nil {
		t.Fatal(err)
	}
	if _, err := routes.Seed(ctx, demo.Seed("2026-12-07", 25)); err != nil {
		t.Fatal(err)
	}
	accounts := usecase.NewAccounts(repo, routes.Directory, now)
	for _, u := range []domain.User{{Login: "boss", Role: domain.Dispatcher}, {Login: "ann", Role: domain.DriverRole, Driver: "Driver 0001"}} {
		if err := accounts.Save(ctx, u, u.Login+" password"); err != nil {
			t.Fatal(err)
		}
	}
	handler, err := httpapi.NewHandler(routes, accounts, config)
	if err != nil {
		t.Fatal(err)
	}
	return client{t: t, handler: handler}, routes
}

// fetch gets what is not JSON.
func fetch(c client, path string) *httptest.ResponseRecorder {
	request := httptest.NewRequest("GET", "/api/v1"+path, nil)
	request.AddCookie(&http.Cookie{Name: "session", Value: c.session})
	recorder := httptest.NewRecorder()
	c.handler.ServeHTTP(recorder, request)
	return recorder
}

func status(c client, method, path string) int {
	body := ""
	if method == "POST" || method == "PUT" || method == "PATCH" {
		body = "{}"
	}
	request := httptest.NewRequest(method, "/api/v1"+path, bytes.NewBufferString(body))
	request.Header.Set("Content-Type", "application/json")
	if c.session != "" {
		request.AddCookie(&http.Cookie{Name: "session", Value: c.session})
	}
	recorder := httptest.NewRecorder()
	c.handler.ServeHTTP(recorder, request)
	return recorder.Code
}

// Every operation of the contract is tried: who is not let in must be told so, whatever
// else is wrong with the request. A new endpoint is covered without touching this test.
func TestNobodyGetsPastTheirRole(t *testing.T) {
	anonymous, _ := newServer(t, httpapi.Config{})
	driver := anonymous.logIn("ann", "ann password")
	boss := anonymous.logIn("boss", "boss password")
	spec, err := httpapi.GetSpec()
	if err != nil {
		t.Fatal(err)
	}
	// A value that satisfies the schema of any path parameter.
	parameter := strings.NewReplacer("{routeId}", "r1", "{stopId}", "1", "{noteId}", "1", "{proofId}", "1", "{contactId}", "1", "{orderId}", "1", "{territoryId}", "1", "{kind}", "drivers", "{name}", "x", "{number}", "x", "{token}", "x", "{login}", "x")
	filled := regexp.MustCompile(`\{\w+\}`)
	checked := 0
	for pattern, item := range spec.Paths.Map() {
		path := parameter.Replace(pattern)
		if filled.MatchString(path) {
			t.Fatalf("no sample value for %s", pattern)
		}
		for method, operation := range item.Operations() {
			open := pattern == "/auth/login" || strings.HasPrefix(pattern, "/shared/") || strings.HasPrefix(pattern, "/track/")
			forDriver := strings.HasPrefix(pattern, "/driver/")
			forAll := strings.HasPrefix(pattern, "/auth/")
			// A request the schema refuses is answered before the role is looked at, so only
			// those without a required body or parameter can be asked bare.
			needs := operation.RequestBody != nil && operation.RequestBody.Value.Required
			for _, p := range operation.Parameters {
				needs = needs || (p.Value.Required && p.Value.In == "query")
			}
			// Logging out would end the very sessions the rest is asked with.
			if needs || pattern == "/auth/logout" {
				continue
			}
			checked++
			name := method + " " + pattern
			if got := status(anonymous, method, path); !open && got != 401 {
				t.Errorf("%s without a login: %d", name, got)
			}
			if got := status(driver, method, path); !open && !forDriver && !forAll && got != 403 {
				t.Errorf("%s as a driver: %d", name, got)
			}
			if got := status(boss, method, path); forDriver && got != 403 {
				t.Errorf("%s as a dispatcher: %d", name, got)
			}
		}
	}
	if checked < 20 {
		t.Fatalf("only %d operations checked", checked)
	}
}

// Operations that need a body are tried with a valid one.
func TestRolesOfChanges(t *testing.T) {
	anonymous, _ := newServer(t, httpapi.Config{})
	driver := anonymous.logIn("ann", "ann password")
	for _, call := range [][3]string{
		{"POST", "/routes", `{"name":"x","date":"2026-12-08","startMinutes":540}`},
		{"PATCH", "/routes/r1", `{"name":"x"}`},
		{"PUT", "/users/eve", `{"role":"dispatcher","password":"eve password"}`},
		{"PUT", "/routes/r1/stops/1/visit", `{"status":"done"}`},
		{"POST", "/routes/bulk", `{"action":"remove","ids":["r1"]}`},
		{"POST", "/directory/drivers", `{"name":"Eve"}`},
	} {
		anonymous.do(call[0], call[1], call[2], 401)
		driver.do(call[0], call[1], call[2], 403)
	}
}

func TestADriverSeesAndReportsOnlyOwnRoutes(t *testing.T) {
	anonymous, routes := newServer(t, httpapi.Config{})
	boss := anonymous.logIn("boss", "boss password")
	driver := anonymous.logIn("ann", "ann password")
	make := func(name, who string) (string, string) {
		id := boss.do("POST", "/routes", `{"name":"`+name+`","date":"2026-12-07","startMinutes":540}`, 201)["id"].(string)
		boss.do("PATCH", "/routes/"+id, `{"driver":"`+who+`","vehicle":"Vehicle 0001","contract":"Contract 0001","settings":{"roundTrip":true,"autoOptimize":false,"lockLast":false,"travelSlowdown":0,"serviceSlowdown":0,"travelMode":"driving","distanceUnit":"km","directionsBias":"time","avoidHighways":false,"avoidTolls":false,"avoidZones":[],"uTurns":"allow","leftTurns":"allow","rightTurns":"allow","serviceOverrideSeconds":0,"flexibleStart":false,"startEarliest":0,"startLatest":0,"preTripMinutes":0,"postTripMinutes":0,"bundleBy":"none","bundleFirstSeconds":0,"bundleNextSeconds":0,"priorityDistance":0,"priorityTravel":0,"priorityWait":0}}`, 200)
		added := boss.do("POST", "/routes/"+id+"/stops", `{"alias":"A","address":"B","lat":29.8,"lng":-95.4}`, 201)
		stop := jsonNumber(added["destinations"].([]any)[1].(map[string]any)["id"])
		boss.do("PATCH", "/routes/"+id+"/stops/"+stop, `{"revenue":500}`, 200)
		return id, stop
	}
	mine, stop := make("Mine", "Driver 0001")
	theirs, theirStop := make("Theirs", "Driver 0002")
	boss.do("POST", "/routes/"+theirs+"/dispatch", "", 200)

	// Not sent yet: it is not the driver's.
	driver.do("GET", "/driver/routes/"+mine+"/geometry", "", 404)
	driver.do("PUT", "/driver/routes/"+mine+"/status", `{"status":"started"}`, 404)
	boss.do("POST", "/routes/"+mine+"/dispatch", "", 200)
	seen, err := routes.DriverRoutes(context.Background(), "Driver 0001")
	if err != nil {
		t.Fatal(err)
	}
	for _, r := range seen {
		if r.ID == theirs || *r.Driver != "Driver 0001" {
			t.Fatalf("sees %s of %s", r.ID, *r.Driver)
		}
		if r.Contract != nil || r.Destinations[len(r.Destinations)-1].Revenue != 0 {
			t.Fatal("sees what it is worth")
		}
	}
	driver.do("GET", "/driver/routes", "", 200)
	driver.do("GET", "/driver/routes/"+mine+"/geometry", "", 200)

	// Another driver's route does not exist for this one, whatever is tried.
	at := "/driver/routes/" + theirs
	driver.do("GET", at+"/geometry", "", 404)
	driver.do("PUT", at+"/status", `{"status":"started"}`, 404)
	driver.do("PUT", at+"/stops/"+theirStop+"/visit", `{"status":"done"}`, 404)
	driver.do("POST", at+"/stops/"+theirStop+"/notes", `{"text":"x"}`, 404)
	driver.do("POST", at+"/tracking", `{"points":[]}`, 404)
	signature := func(key, who string) string {
		return `{"kind":"signature","by":"` + who + `","key":"` + key + `","data":"` + base64.StdEncoding.EncodeToString([]byte("\x89PNG\r\n\x1a\n"+who)) + `"}`
	}
	driver.do("POST", at+"/stops/"+theirStop+"/proofs", signature("key-theirs", "Eve"), 404)

	own := "/driver/routes/" + mine
	driver.do("PUT", own+"/status", `{"status":"completed"}`, 409)
	driver.do("PUT", own+"/status", `{"status":"planned"}`, 400)
	driver.do("PUT", own+"/status", `{"status":"started"}`, 200)
	driver.do("PUT", own+"/stops/"+stop+"/visit", `{"status":"done","arrivedAt":560,"departedAt":570}`, 200)
	for range 2 { // a phone that retries
		driver.do("POST", own+"/stops/"+stop+"/notes", `{"text":"left at the door"}`, 201)
	}
	driver.do("POST", own+"/tracking", `{"points":[{"second":33600,"lat":29.8,"lng":-95.4,"speedKmh":20}]}`, 204)
	finished := driver.do("PUT", own+"/status", `{"status":"completed"}`, 200)
	if notes := finished["destinations"].([]any)[1].(map[string]any)["notes"].([]any); len(notes) != 1 {
		t.Fatalf("notes: %v", notes)
	}
	events, err := routes.Events(context.Background(), mine)
	if err != nil || events[0].By != "ann" {
		t.Fatalf("history: %v %+v", err, events)
	}

	// Proof of delivery: kept once, a new signature instead of the old, seen by this driver and
	// the office, removed by the office only.
	proofs := func(route map[string]any) []any {
		return route["destinations"].([]any)[1].(map[string]any)["proofs"].([]any)
	}
	driver.do("POST", own+"/stops/"+stop+"/proofs", `{"kind":"photo","key":"key-script","data":"PHN2Zz4="}`, 409)
	driver.do("POST", own+"/stops/"+stop+"/proofs", signature("key-first", "Ann"), 201)
	if got := proofs(driver.do("POST", own+"/stops/"+stop+"/proofs", signature("key-first", "Ann"), 201)); len(got) != 1 {
		t.Fatalf("sent twice: %v", got)
	}
	old := jsonNumber(proofs(boss.do("GET", "/routes/"+mine, "", 200))[0].(map[string]any)["id"])
	signed := proofs(driver.do("POST", own+"/stops/"+stop+"/proofs", signature("key-again", "Bob"), 201))
	if len(signed) != 1 || signed[0].(map[string]any)["by"] != "Bob" {
		t.Fatalf("signed again: %v", signed)
	}
	proof := jsonNumber(signed[0].(map[string]any)["id"])
	for _, seen := range []struct {
		who  client
		path string
	}{{boss, "/routes/" + mine + "/proofs/"}, {driver, own + "/proofs/"}} {
		who, path := seen.who, seen.path
		got := fetch(who, path+proof)
		if got.Code != 200 || got.Header().Get("Content-Type") != "image/png" || !strings.HasSuffix(got.Body.String(), "Bob") {
			t.Fatalf("%s: %d %v", path, got.Code, got.Header())
		}
		if code := fetch(who, path+old).Code; code != 404 {
			t.Fatalf("the replaced signature is still there: %d", code)
		}
	}
	if code := fetch(driver, at+"/proofs/"+proof).Code; code != 404 {
		t.Fatalf("through another's route: %d", code)
	}
	if code := fetch(boss, "/routes/"+theirs+"/proofs/"+proof).Code; code != 404 {
		t.Fatalf("under another route: %d", code)
	}
	if got := proofs(boss.do("DELETE", "/routes/"+mine+"/proofs/"+proof, "", 200)); len(got) != 0 {
		t.Fatalf("not removed: %v", got)
	}
	if code := fetch(boss, "/routes/"+mine+"/proofs/"+proof).Code; code != 404 {
		t.Fatalf("removed but served: %d", code)
	}

}

func TestSessionsEnd(t *testing.T) {
	anonymous, _ := newServer(t, httpapi.Config{})
	driver := anonymous.logIn("ann", "ann password")
	boss := anonymous.logIn("boss", "boss password")
	driver.do("GET", "/auth/me", "", 200)
	// A new password signs the old sessions out.
	boss.do("PUT", "/users/ann", `{"role":"driver","driver":"Driver 0001","password":"another one"}`, 204)
	driver.do("GET", "/auth/me", "", 401)
	driver = anonymous.logIn("ann", "another one")
	driver.do("POST", "/auth/logout", "", 204)
	driver.do("GET", "/auth/me", "", 401)
	driver = anonymous.logIn("ann", "another one")
	boss.do("DELETE", "/users/ann", "", 204)
	driver.do("GET", "/driver/routes", "", 401)
	boss.do("DELETE", "/users/boss", "", 409)
	boss.do("PUT", "/users/boss", `{"role":"driver","driver":"Driver 0001"}`, 409)
	boss.do("PUT", "/users/new", `{"role":"dispatcher"}`, 409)
	boss.do("PUT", "/users/new", `{"role":"dispatcher","password":"short"}`, 409)
}

func TestGuessingPasswordsIsSlowed(t *testing.T) {
	anonymous, _ := newServer(t, httpapi.Config{})
	for range 5 {
		anonymous.do("POST", "/auth/login", `{"login":"boss","password":"wrong one"}`, 409)
	}
	answer := anonymous.do("POST", "/auth/login", `{"login":"boss","password":"boss password"}`, 409)
	if !strings.Contains(answer["error"].(string), "Too many") {
		t.Fatal(answer)
	}
}

func TestBehindAProxy(t *testing.T) {
	logIn := func(c client, password, forwarded string) *httptest.ResponseRecorder {
		request := httptest.NewRequest("POST", "/api/v1/auth/login", strings.NewReader(`{"login":"boss","password":"`+password+`"}`))
		request.Header.Set("Content-Type", "application/json")
		request.Header.Set("X-Forwarded-For", forwarded)
		recorder := httptest.NewRecorder()
		c.handler.ServeHTTP(recorder, request)
		return recorder
	}
	for _, behind := range []bool{true, false} {
		c, _ := newServer(t, httpapi.Config{BehindProxy: behind})
		for range 5 {
			logIn(c, "wrong one", "203.0.113.7")
		}
		// Another visitor is not made to wait, nor can the one who guesses pass for another by
		// claiming an address: the proxy adds the true one after it.
		want := map[string]int{"203.0.113.7": 409, "198.51.100.9": 200, "198.51.100.9, 203.0.113.7": 409}
		if !behind {
			// Without a proxy the header is anyone's word, and all of these are one visitor.
			want = map[string]int{"203.0.113.7": 409, "198.51.100.9": 409}
		}
		for forwarded, status := range want {
			if got := logIn(c, "boss password", forwarded).Code; got != status {
				t.Errorf("behind=%v, from %s: %d, want %d", behind, forwarded, got, status)
			}
		}
		c, _ = newServer(t, httpapi.Config{BehindProxy: behind})
		cookies := logIn(c, "boss password", "203.0.113.7").Result().Cookies()
		if len(cookies) != 1 || cookies[0].Secure != behind {
			t.Errorf("behind=%v: cookies %v", behind, cookies)
		}
	}
}

func TestStaticFilesListNothing(t *testing.T) {
	dir := t.TempDir()
	if err := os.MkdirAll(filepath.Join(dir, "assets"), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "index.html"), []byte("<title>app</title>"), 0o600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "assets", "a.js"), []byte("1"), 0o600); err != nil {
		t.Fatal(err)
	}
	c, _ := newServer(t, httpapi.Config{Web: dir})
	for path, want := range map[string]int{"/": 200, "/assets/a.js": 200, "/assets/": 404, "/assets": 404, "/nope": 404, "/../auth_test.go": 404} {
		recorder := httptest.NewRecorder()
		c.handler.ServeHTTP(recorder, httptest.NewRequest("GET", path, nil))
		if recorder.Code != want {
			t.Errorf("%s: %d, want %d", path, recorder.Code, want)
		}
	}
}

func TestDriverAlertsAboutTheOrderOfVisits(t *testing.T) {
	anonymous, _ := newServer(t, httpapi.Config{})
	boss := anonymous.logIn("boss", "boss password")
	driver := anonymous.logIn("ann", "ann password")
	id := boss.do("POST", "/routes", `{"name":"Order","date":"2026-12-07","startMinutes":540}`, 201)["id"].(string)
	boss.do("PATCH", "/routes/"+id, `{"driver":"Driver 0001","vehicle":"Vehicle 0001"}`, 200)
	var stops []string
	for _, alias := range []string{"A", "B", "C"} {
		added := boss.do("POST", "/routes/"+id+"/stops", `{"alias":"`+alias+`","address":"B","lat":29.8,"lng":-95.4}`, 201)
		list := added["destinations"].([]any)
		stops = append(stops, jsonNumber(list[len(list)-1].(map[string]any)["id"]))
	}
	boss.do("POST", "/routes/"+id+"/dispatch", "", 200)
	own := "/driver/routes/" + id

	if set := boss.do("GET", "/directory", "", 200)["alerts"].(map[string]any); set["voice"] != false || set["adherence"] != float64(80) {
		t.Fatalf("alerts before a choice: %v", set)
	}
	driver.do("PUT", "/directory/alerts", `{"voice":true,"adherence":50}`, 403)
	boss.do("PUT", "/directory/alerts", `{"voice":true,"adherence":101}`, 400)
	if set := boss.do("PUT", "/directory/alerts", `{"voice":false,"adherence":80}`, 200)["alerts"].(map[string]any); set["voice"] != false {
		t.Fatalf("alerts: %v", set)
	}

	// Not asked for: written to the history, not told to the driver.
	quiet := driver.do("PUT", own+"/stops/"+stops[2]+"/visit", `{"status":"done"}`, 200)
	if quiet["alerts"] != nil || quiet["sequenceAdherence"] != float64(0) || quiet["destinations"].([]any)[3].(map[string]any)["outOfSequence"] != true {
		t.Fatalf("quiet: %v", quiet)
	}
	driver.do("PUT", own+"/stops/"+stops[2]+"/visit", `{"status":"pending"}`, 200)

	boss.do("PUT", "/directory/alerts", `{"voice":true,"adherence":80}`, 200)
	loud := driver.do("PUT", own+"/stops/"+stops[2]+"/visit", `{"status":"done"}`, 200)
	told := loud["alerts"].([]any)
	if len(told) != 2 || told[0].(map[string]any)["kind"] != "sequence" || told[1].(map[string]any)["kind"] != "adherence" ||
		told[0].(map[string]any)["text"] != "You visited 'C' out of sequence on route 'Order'" {
		t.Fatalf("told: %v", told)
	}
	// The office marking a stop is not the driver's doing.
	boss.do("PUT", "/routes/"+id+"/stops/"+stops[1]+"/visit", `{"status":"done"}`, 200)
	if after := boss.do("GET", "/routes/"+id, "", 200); len(after["alerts"].([]any)) != 2 {
		t.Fatalf("the office was alerted: %v", after["alerts"])
	}
	history := boss.doList("GET", "/routes/"+id+"/events", "", 200)
	var kinds []string
	for _, e := range history {
		if e["kind"] == "sequence" {
			kinds = append(kinds, e["text"].(string))
		}
	}
	if len(kinds) != 3 { // the quiet visit, the same visit again, and the warning
		t.Fatalf("history: %v", kinds)
	}
}

// The tracking page is open to whoever has a number; it gives that stop and only what the team chose.
func TestTheTrackingPageIsOpenAndGivesOnlyWhatIsChosen(t *testing.T) {
	anonymous, _ := newServer(t, httpapi.Config{})
	boss := anonymous.logIn("boss", "boss password")
	driver := anonymous.logIn("ann", "ann password")
	id := boss.do("POST", "/routes", `{"name":"Parcels","date":"2026-12-07","startMinutes":540}`, 201)["id"].(string)
	boss.do("PATCH", "/routes/"+id, `{"driver":"Driver 0001","vehicle":"Vehicle 0001","contract":"Contract 0001"}`, 200)
	var stops []string
	for i, number := range []string{"WEB-1", "WEB-2"} {
		added := boss.do("POST", "/routes/"+id+"/stops", `{"alias":"Home","address":"`+number+` Main St","lat":29.8,"lng":-95.4}`, 201)
		stop := jsonNumber(added["destinations"].([]any)[i+1].(map[string]any)["id"])
		boss.do("PATCH", "/routes/"+id+"/stops/"+stop, `{"trackingNumber":"`+number+`","orderNo":"O-`+number+`","revenue":500,"customerName":"Jo Smith","phone":"+1 555 0100","weight":2}`, 200)
		stops = append(stops, stop)
	}
	boss.do("POST", "/routes/"+id+"/stops/"+stops[0]+"/notes", `{"text":"Gate code 1234"}`, 201)
	boss.do("POST", "/routes/"+id+"/dispatch", "", 200)

	one := anonymous.do("GET", "/track/WEB-1", "", 200)
	if one["status"] != "preparing" || one["number"] != "WEB-1" || one["driver"] != "Driver 0001" || one["address"] != "WEB-1 Main St" || one["from"] == nil || one["driverLat"] != nil {
		t.Fatalf("not started: %v", one)
	}
	if lower := anonymous.do("GET", "/track/web-1", "", 200); lower["number"] != "WEB-1" {
		t.Fatalf("lower case: %v", lower)
	}
	anonymous.do("GET", "/track/NOPE", "", 404)
	anonymous.do("GET", "/track/%20", "", 404)
	raw := string(anonymous.send("GET", "/track/WEB-1", "", 200))
	for _, private := range []string{"500", "Jo Smith", "555", "O-WEB", "Gate code", "WEB-2", "Parcels"} {
		if strings.Contains(raw, private) {
			t.Fatalf("by default the page gives away %q: %s", private, raw)
		}
	}

	// Settings that are not valid are refused; the logo must be a web address.
	page := func(extra string) string {
		return `{"logoUrl":"","baseUrl":"","hideDriverName":false,"phone":"","hideAddress":false,"etaPadding":0,"expireHours":0,"hideAddressHours":0,"driverWithin":0,"etaSource":"planned","orderTitle":"","orderFields":[],"gallery":"off","showNotes":false` + extra + `}`
	}
	boss.do("PUT", "/directory/tracking-page", strings.Replace(page(""), `"logoUrl":""`, `"logoUrl":"javascript:alert(1)"`, 1), 409)
	boss.do("PUT", "/directory/tracking-page", strings.Replace(page(""), `"orderFields":[]`, `"orderFields":["revenue"]`, 1), 409)
	defer boss.do("PUT", "/directory/tracking-page", page(""), 200)
	chosen := strings.NewReplacer(`"gallery":"off"`, `"gallery":"all"`, `"showNotes":false`, `"showNotes":true`, `"orderFields":[]`, `"orderFields":["weight","order_no"]`,
		`"phone":""`, `"phone":"555 0000"`, `"orderTitle":""`, `"orderTitle":"Your parcel"`, `"etaPadding":0`, `"etaPadding":30`).Replace(page(""))
	if d := boss.do("PUT", "/directory/tracking-page", chosen, 200); d["trackingPage"].(map[string]any)["gallery"] != "all" {
		t.Fatalf("settings: %v", d["trackingPage"])
	}

	// A photo is taken while the route is driven; the page shows it and no other stop's.
	own := "/driver/routes/" + id
	driver.do("PUT", own+"/status", `{"status":"started"}`, 200)
	photo := func(key string) string {
		return `{"kind":"photo","key":"` + key + `","data":"` + base64.StdEncoding.EncodeToString([]byte("\x89PNG\r\n\x1a\n"+key)) + `"}`
	}
	taken := driver.do("POST", own+"/stops/"+stops[0]+"/proofs", photo("photo-key-1"), 201)["destinations"].([]any)[1].(map[string]any)["proofs"].([]any)
	proof := jsonNumber(taken[0].(map[string]any)["id"])
	one = anonymous.do("GET", "/track/WEB-1", "", 200)
	info := one["info"].([]any)
	if one["status"] != "on-its-way" || one["title"] != "Your parcel" || one["phone"] != "555 0000" || len(info) != 2 || info[0].(map[string]any)["name"] != "Weight" ||
		len(one["photos"].([]any)) != 1 || len(one["notes"].([]any)) != 1 {
		t.Fatalf("on its way: %v", one)
	}
	if to, from := one["to"].(float64), one["from"].(float64); to-from != 30 {
		t.Fatalf("a window of 30 minutes: %v to %v", from, to)
	}
	got := fetch(anonymous, "/track/WEB-1/photos/"+proof)
	if got.Code != 200 || got.Header().Get("Content-Type") != "image/png" || !strings.HasSuffix(got.Body.String(), "photo-key-1") {
		t.Fatalf("the photo: %d %v", got.Code, got.Header())
	}
	if code := fetch(anonymous, "/track/WEB-2/photos/"+proof).Code; code != 404 {
		t.Fatalf("a photo through another stop's number: %d", code)
	}
	if code := fetch(anonymous, "/track/NOPE/photos/"+proof).Code; code != 404 {
		t.Fatalf("a photo through an unknown number: %d", code)
	}
	if two := anonymous.do("GET", "/track/WEB-2", "", 200); len(two["photos"].([]any)) != 0 || len(two["notes"].([]any)) != 0 {
		t.Fatalf("the other stop: %v", two)
	}

	// With the gallery off the photo is not served, and once the details expire nothing is left of them.
	boss.do("PUT", "/directory/tracking-page", page(""), 200)
	if code := fetch(anonymous, "/track/WEB-1/photos/"+proof).Code; code != 404 {
		t.Fatalf("the gallery is off: %d", code)
	}
	boss.do("PUT", "/routes/"+id+"/stops/"+stops[0]+"/visit", `{"status":"done","arrivedAt":420}`, 200)
	boss.do("PUT", "/directory/tracking-page", strings.Replace(page(""), `"expireHours":0`, `"expireHours":1`, 1), 200)
	gone := anonymous.do("GET", "/track/WEB-1", "", 200)
	if gone["status"] != "done" || gone["expired"] != true || gone["address"] != "" || gone["driver"] != "" {
		t.Fatalf("expired: %v", gone)
	}
}

func TestACustomerRatesTheDeliveryAndTheOfficeReadsIt(t *testing.T) {
	anonymous, _ := newServer(t, httpapi.Config{})
	boss := anonymous.logIn("boss", "boss password")
	id := boss.do("POST", "/routes", `{"name":"Rated","date":"2026-12-07","startMinutes":540}`, 201)["id"].(string)
	boss.do("PATCH", "/routes/"+id, `{"driver":"Driver 0001","vehicle":"Vehicle 0001","contract":"Contract 0001"}`, 200)
	added := boss.do("POST", "/routes/"+id+"/stops", `{"alias":"Jo","address":"1 Main St","lat":29.8,"lng":-95.4}`, 201)
	stop := jsonNumber(added["destinations"].([]any)[1].(map[string]any)["id"])
	boss.do("PATCH", "/routes/"+id+"/stops/"+stop, `{"trackingNumber":"RATE-1","customerName":"Jo Smith"}`, 200)
	boss.do("POST", "/routes/"+id+"/dispatch", "", 200)

	page := anonymous.do("GET", "/track/RATE-1/survey", "", 200)
	if page["available"] != false || page["question"] != "How satisfied are you with the delivery?" || page["score"] != 0.0 {
		t.Fatalf("not delivered: %v", page)
	}
	anonymous.do("PUT", "/track/RATE-1/survey", `{"score":5,"comment":"Great"}`, 409)
	anonymous.do("GET", "/track/NOPE/survey", "", 404)
	anonymous.do("PUT", "/track/NOPE/survey", `{"score":5,"comment":""}`, 404)

	boss.do("PUT", "/directory/survey", `{"question":"Did we do well?","logoUrl":"","color":"blue"}`, 409)
	boss.do("PUT", "/directory/survey", `{"question":"Did we do well?","logoUrl":"","color":"#a0b1c2"}`, 200)
	defer boss.do("PUT", "/directory/survey", `{"question":"","logoUrl":"","color":""}`, 200)

	boss.do("PUT", "/routes/"+id+"/stops/"+stop+"/visit", `{"status":"done","arrivedAt":600}`, 200)
	anonymous.do("PUT", "/track/RATE-1/survey", `{"score":6,"comment":""}`, 400)
	anonymous.do("PUT", "/track/RATE-1/survey", `{"score":0,"comment":""}`, 400)
	if got := anonymous.do("PUT", "/track/rate-1/survey", `{"score":2,"comment":"  Late  "}`, 200); got["score"] != 2.0 || got["comment"] != "Late" || got["available"] != true || got["question"] != "Did we do well?" || got["color"] != "#a0b1c2" {
		t.Fatalf("rated: %v", got)
	}
	anonymous.do("PUT", "/track/RATE-1/survey", `{"score":4,"comment":"Better"}`, 200)
	if got := anonymous.do("GET", "/track/RATE-1/survey", "", 200); got["score"] != 4.0 || got["comment"] != "Better" {
		t.Fatalf("the last word stays: %v", got)
	}

	rated := boss.doList("GET", "/ratings?from=2026-12-07&to=2026-12-07", "", 200)
	if len(rated) != 1 || rated[0]["score"] != 4.0 || rated[0]["driver"] != "Driver 0001" || rated[0]["customer"] != "Jo Smith" || rated[0]["routeId"] != id || rated[0]["number"] != "RATE-1" {
		t.Fatalf("ratings: %v", rated)
	}
	if none := boss.doList("GET", "/ratings?from=2026-12-08&to=2026-12-09", "", 200); len(none) != 0 {
		t.Fatalf("other days: %v", none)
	}
	// Ratings are the office's: not the page's, not the shared link's, not the driver's.
	anonymous.do("GET", "/ratings?from=2026-12-07&to=2026-12-07", "", 401)
	anonymous.logIn("ann", "ann password").do("GET", "/ratings?from=2026-12-07&to=2026-12-07", "", 403)
	if strings.Contains(string(anonymous.send("GET", "/track/RATE-1", "", 200)), "Better") {
		t.Fatal("the tracking page gives the comment back")
	}
}
