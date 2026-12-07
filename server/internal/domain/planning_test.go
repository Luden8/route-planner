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

func TestABreakIsTakenWhereItsMeasureIsReached(t *testing.T) {
	r := street("a", "A", "B", "C")
	plain := BuildSchedule(r)
	for name, c := range map[string]struct {
		rule Break
		want []float64 // per destination, the start included
	}{
		"after the second destination": {Break{AfterStop, 2, 30, 1}, []float64{0, 0, 30, 0}},
		"after every destination":      {Break{AfterStop, 1, 10, 5}, []float64{0, 10, 10, 10}},
		"twice and no more":            {Break{AfterStop, 1, 10, 2}, []float64{0, 10, 10, 0}},
		// Half of the three equal legs is driven on the way from A to B.
		"after driving":          {Break{AfterTravel, int(plain.TravelMin / 2), 30, 1}, []float64{0, 0, 30, 0}},
		"after time on the road": {Break{AfterElapsed, plain.Arrivals[1] - r.StartMinutes, 30, 1}, []float64{0, 30, 0, 0}},
		"after the route ends":   {Break{AfterElapsed, 600, 30, 1}, []float64{0, 0, 0, 0}},
	} {
		r.Breaks = []Break{c.rule}
		got := BuildSchedule(r)
		if !slices.Equal(got.Breaks, c.want) {
			t.Errorf("%s: %v, want %v", name, got.Breaks, c.want)
		}
		if got.DurationMin != plain.DurationMin+got.BreakMin {
			t.Errorf("%s: not pushed back", name)
		}
	}
}

func TestALockLeavesWhoTheRouteIsForOpen(t *testing.T) {
	r := street("a", "A")
	r.Locked = true
	name, who := "New", "Facility 0001"
	if err := r.Apply(Edit{Facility: Assignment{Set: true, Value: &who}}); err != nil || r.Facility == nil {
		t.Fatalf("facility: %v", err)
	}
	for label, edit := range map[string]Edit{
		"name": {Name: &name}, "driver": {Driver: Assignment{Set: true, Value: &who}},
		"both":    {Name: &name, Contract: Assignment{Set: true, Value: &who}},
		"nothing": {},
	} {
		if err := r.Apply(edit); err != ErrLocked {
			t.Errorf("%s: %v", label, err)
		}
	}
	r.Driver, r.Vehicle = &who, &who
	if err := r.Dispatch("2026-12-07"); err != nil || !r.Locked {
		t.Errorf("a locked route is dispatched and stays locked: %v", err)
	}
	r.Locked = false
	r.CancelDispatch()
	if r.Locked || r.DispatchedAt != nil {
		t.Error("cancelling touched the lock")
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
	if err := r.Apply(Edit{Name: &name, Breaks: &[]Break{{AfterElapsed, 60, 0, 1}}}); err == nil || r.Name == name {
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

func TestMergeMakesANewRouteAndLeavesTheOthers(t *testing.T) {
	first, second := street("a", "A", "B"), street("bb", "C")
	second.Destinations[1].VisitStatus = Done
	second.Destinations[1].Notes = []Note{{ID: 1, Text: "x"}}
	merged, err := Merge([]Route{first, second}, "new", "Merged", "now")
	if err != nil || aliases(merged) != "Start A B C" || merged.ID != "new" || merged.Name != "Merged" {
		t.Fatalf("%v %s %s", err, aliases(merged), merged.Name)
	}
	if last := merged.Destinations[3]; last.Reported() || len(last.Notes) > 0 {
		t.Error("visits and notes were carried over")
	}
	if aliases(first) != "Start A B" || !second.Destinations[1].Reported() {
		t.Error("the originals changed")
	}
	first.Locked = true
	if _, err := Merge([]Route{first, second}, "n", "m", "now"); err != ErrLocked {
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
	r.Record(before, "2026-12-07T10:00:00Z", "ann")
	var texts []string
	for _, e := range r.Events {
		texts = append(texts, e.Text)
	}
	want := []string{"Status changed to Started", "“A” marked Done", "Late arrival at “A”"}
	if !slices.Equal(texts, want) {
		t.Errorf("%q", texts)
	}
}
