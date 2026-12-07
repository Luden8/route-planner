package domain

import (
	"slices"
	"strings"
	"testing"
)

func stopAt(id int64, alias string, lng float64) Destination {
	return NewDestination(id, alias, "", 29.76, lng)
}

func street(id string, aliases ...string) Route {
	r := Route{ID: id, StartMinutes: 540, Status: Planned, Settings: Settings{TravelMode: "driving"}}
	depot := stopAt(1, "Start", -95.36)
	depot.IsDepot, depot.ServiceSeconds = true, 0
	r.Destinations = []Destination{depot}
	for i, alias := range aliases {
		n := int64(len(id)*100 + int(alias[0]))
		r.Destinations = append(r.Destinations, stopAt(n, alias, -95.36+0.02*float64(i+1)))
	}
	return r
}

func aliases(r Route) string {
	var out []string
	for _, d := range r.Destinations {
		out = append(out, d.Alias)
	}
	return strings.Join(out, " ")
}

func TestBreaksAreTakenAtTheFirstDepartureAfterTheirTime(t *testing.T) {
	r := street("a", "A", "B", "C")
	plain := BuildSchedule(r)
	// Due while the driver is at A, which is left after 09:00 plus the drive and 5 minutes of service.
	r.Breaks = []Break{{From: plain.Arrivals[1], Minutes: 30}}
	got := BuildSchedule(r)
	if !slices.Equal(got.Breaks, []float64{0, 30, 0, 0}) || got.BreakMin != 30 {
		t.Fatalf("breaks %v", got.Breaks)
	}
	if got.Departures[1] != plain.Departures[1]+30 || got.Arrivals[2] != plain.Arrivals[2]+30 || got.DurationMin != plain.DurationMin+30 {
		t.Errorf("not pushed back: %+v", got)
	}
}

func TestABreakAfterTheRouteEndsIsNotTaken(t *testing.T) {
	r := street("a", "A")
	r.Breaks = []Break{{From: 1200, Minutes: 30}}
	if got := BuildSchedule(r); got.BreakMin != 0 {
		t.Errorf("took %v", got.BreakMin)
	}
}

func TestOwnFieldsAreMergedAndARefusalChangesNothing(t *testing.T) {
	r := street("a")
	if err := r.Apply(Edit{Custom: []Field{{"Gate", "12"}, {"Floor", "3"}}}); err != nil {
		t.Fatal(err)
	}
	if err := r.Apply(Edit{Custom: []Field{{"Gate", "14"}, {"Floor", ""}}}); err != nil {
		t.Fatal(err)
	}
	if !slices.Equal(r.Custom, []Field{{"Gate", "14"}}) {
		t.Fatalf("%v", r.Custom)
	}
	name := "New"
	if err := r.Apply(Edit{Name: &name, Breaks: &[]Break{{From: 700, Minutes: 0}}}); err == nil || r.Name == name {
		t.Errorf("accepted: %v %q", err, r.Name)
	}
}

func TestRelocatingForgetsTheRoadsOfThatStop(t *testing.T) {
	r := street("a", "A", "B")
	a, b := r.Destinations[1].ID, r.Destinations[2].ID
	r.Roads = []Leg{{From: 1, To: a}, {From: a, To: b}, {From: b, To: 1}}
	lat := 29.9
	if err := r.EditStop(a, StopEdit{Lat: &lat}); err != nil {
		t.Fatal(err)
	}
	if len(r.Roads) != 1 || r.Roads[0].From != b {
		t.Errorf("%v", r.Roads)
	}
	r.Destinations[1].VisitStatus = Done
	lat = 30
	if err := r.EditStop(a, StopEdit{Lat: &lat}); err == nil {
		t.Error("a reported stop moved")
	}
}

func TestMergeTakesAllStopsIntoTheFirstRoute(t *testing.T) {
	first, second := street("a", "A", "B"), street("bb", "C")
	merged, err := Merge([]Route{first, second})
	if err != nil || aliases(merged) != "Start A B C" {
		t.Fatalf("%v %s", err, aliases(merged))
	}
	second.Destinations[1].VisitStatus = Done
	if _, err := Merge([]Route{first, second}); err != ErrHasVisits {
		t.Errorf("%v", err)
	}
	first.Locked = true
	if _, err := Merge([]Route{first, street("c")}); err != ErrLocked {
		t.Errorf("%v", err)
	}
}

func TestBestInsertionPutsTheStopOnTheWay(t *testing.T) {
	r := street("a", "A", "B", "C")
	best, ok := r.BestInsertion(stopAt(-1, "New", -95.33)) // between A and B
	if !ok || best.After != r.Destinations[1].ID {
		t.Fatalf("%+v %v", best, ok)
	}
	if err := r.InsertStop(stopAt(9, "New", -95.33), best.After); err != nil || aliases(r) != "Start A New B C" {
		t.Errorf("%v %s", err, aliases(r))
	}
}

func TestHistoryTellsWhatChanged(t *testing.T) {
	r := street("a", "A", "B")
	r.Destinations[1].TimeWindows = []TimeWindow{{From: 540, To: 600}}
	before := r
	before.Destinations = slices.Clone(r.Destinations)
	arrived := 700
	if err := r.SetVisitStatus(r.Destinations[1].ID, Report{Status: Done, Arrived: Clock{Set: true, Value: &arrived}}); err != nil {
		t.Fatal(err)
	}
	r.Record(before, "2026-12-07T10:00:00Z")
	var texts []string
	for _, e := range r.Events {
		texts = append(texts, e.Text)
	}
	want := []string{"Status changed to Started", "“A” marked Done", "Late arrival at “A”"}
	if !slices.Equal(texts, want) {
		t.Errorf("%q", texts)
	}
}
