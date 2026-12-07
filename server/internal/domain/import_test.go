package domain

import "testing"

func TestAddStopsTakesAllOrNone(t *testing.T) {
	r := street("a", "A")
	kind := "PICKUP"
	good := Arrival{Stop: stopAt(7, "B", -95.3), Details: StopEdit{StopType: &kind}, Note: "ring"}
	bad := Arrival{Stop: stopAt(8, "C", -95.2), Details: StopEdit{TimeWindows: &[]TimeWindow{{From: 600, To: 500}}}}
	if err := r.AddStops([]Arrival{good, bad}, "now"); err == nil || len(r.Destinations) != 2 {
		t.Fatalf("%v %s", err, aliases(r))
	}
	if err := r.AddStops([]Arrival{good}, "now"); err != nil || aliases(r) != "Start A B" {
		t.Fatalf("%v %s", err, aliases(r))
	}
	if d := r.Destinations[2]; d.StopType != "PICKUP" || len(d.Notes) != 1 {
		t.Errorf("%+v", d)
	}
	r.Locked = true
	if err := r.AddStops(nil, "now"); err != ErrLocked {
		t.Errorf("%v", err)
	}
}
