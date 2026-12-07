package domain

import (
	"errors"
	"slices"
	"strings"
	"testing"
)

func TestVisitStatus(t *testing.T) {
	r := route()
	r.Locked = true
	if err := r.SetVisitStatus(2, Report{Status: Failed}); err != nil {
		t.Fatalf("a dispatched, locked route is where visits are reported: %v", err)
	}
	if r.Status != Started || !r.Destinations[1].Reported() {
		t.Errorf("the first report starts the route: %s", r.Status)
	}
	if err := r.SetVisitStatus(1, Report{Status: Done}); err == nil {
		t.Error("the start has no visit status")
	}
	if err := r.SetVisitStatus(99, Report{Status: Done}); !errors.Is(err, ErrNoStop) {
		t.Errorf("unknown stop: %v", err)
	}

	r.SetStatus(Completed)
	got := []string{}
	for _, d := range r.Destinations[1:] {
		got = append(got, d.VisitStatus)
	}
	if !slices.Equal(got, []string{Failed, Done, Done, Done}) {
		t.Errorf("completing keeps what was reported: %v", got)
	}
	if err := r.SetVisitStatus(3, Report{Status: Pending}); err != nil || r.Status != Started {
		t.Errorf("a completed route with a pending stop is started again: %v %s", err, r.Status)
	}
	r.SetStatus(Planned)
	if slices.ContainsFunc(r.Destinations, Destination.Reported) {
		t.Error("planned clears every report")
	}
}

func TestSkippedCountsAsReported(t *testing.T) {
	r := route()
	if err := r.SetVisitStatus(3, Report{Status: Skipped}); err != nil {
		t.Fatal(err)
	}
	if err := r.RemoveStops([]int64{3}); !errors.Is(err, ErrVisited) {
		t.Errorf("removed a skipped stop: %v", err)
	}
	if err := r.OrderStops([]int64{1, 3, 2, 4, 5}); !errors.Is(err, ErrFixedOrder) {
		t.Errorf("moved a stop before a reported one: %v", err)
	}
}

func TestTimeWindows(t *testing.T) {
	r := route()
	good := []TimeWindow{{From: 600, To: 660}, {From: 840, To: 900}}
	if err := r.EditStop(2, StopEdit{TimeWindows: &good}); err != nil || !slices.Equal(r.Destinations[1].TimeWindows, good) {
		t.Fatalf("set: %v", err)
	}
	for name, bad := range map[string][]TimeWindow{
		"ends before it starts": {{From: 600, To: 600}},
		"overlapping":           {{From: 600, To: 700}, {From: 650, To: 800}},
		"out of order":          {{From: 840, To: 900}, {From: 600, To: 660}},
		"three":                 {{From: 1, To: 2}, {From: 3, To: 4}, {From: 5, To: 6}},
		"past midnight":         {{From: 600, To: 1440}},
	} {
		if err := r.EditStop(2, StopEdit{TimeWindows: &bad}); err == nil {
			t.Errorf("accepted windows %s", name)
		}
	}
	if err := r.EditStop(1, StopEdit{TimeWindows: &good}); err == nil {
		t.Error("the start has no time windows")
	}
	if err := r.MakeStart(2); err == nil {
		t.Error("making a stop with time windows the start would lose them")
	}
}

func TestScheduleWaitsAndIsLate(t *testing.T) {
	r := route()
	r.StartMinutes = 540
	// Next to the stops: the shared fixture leaves the start in the Atlantic.
	r.Destinations[0].Lat, r.Destinations[0].Lng = 29.71, -95.3
	free := BuildSchedule(r)

	r.Destinations[1].TimeWindows = []TimeWindow{{From: 600, To: 660}}
	r.Destinations[4].TimeWindows = []TimeWindow{{From: 300, To: 360}}
	s := BuildSchedule(r)
	if s.Arrivals[1] != free.Arrivals[1] {
		t.Error("the window does not change when the driver gets there")
	}
	if wait := 600 - float64(free.Arrivals[1]); s.Waits[1] < wait-1 || s.Waits[1] > wait+1 {
		t.Errorf("waits until the window opens: %v, want about %v", s.Waits[1], wait)
	}
	if s.Departures[1] != 605 || s.Arrivals[2] <= free.Arrivals[2] {
		t.Errorf("the wait delays the rest: departs %d", s.Departures[1])
	}
	if s.WaitMin != s.Waits[1] || s.DurationMin != s.TravelMin+s.ServiceMin+s.WaitMin {
		t.Errorf("totals: %+v", s)
	}
	if !slices.Equal(s.Late, []bool{false, false, false, false, true}) {
		t.Errorf("late: %v", s.Late)
	}

	// The second window still applies when the first one is missed.
	r.Destinations[1].TimeWindows = []TimeWindow{{From: 300, To: 360}, {From: 700, To: 760}}
	if s := BuildSchedule(r); s.Late[1] || s.Departures[1] != 705 {
		t.Errorf("second window: late %v, departs %d", s.Late[1], s.Departures[1])
	}
}

func TestNotes(t *testing.T) {
	r := route()
	r.Locked = true
	if err := r.AddNote(2, "  gate code 12  ", "2026-12-07T10:00:00Z"); err != nil {
		t.Fatalf("notes are written while a route is being driven: %v", err)
	}
	if err := r.AddNote(2, "second", "2026-12-07T11:00:00Z"); err != nil {
		t.Fatal(err)
	}
	notes := r.Destinations[1].Notes
	if len(notes) != 2 || notes[0].Text != "gate code 12" || notes[0].ID == notes[1].ID {
		t.Fatalf("notes: %+v", notes)
	}
	for _, bad := range []string{"", "   ", strings.Repeat("x", 2001)} {
		if err := r.AddNote(2, bad, "now"); err == nil {
			t.Errorf("accepted a note of %d characters", len(bad))
		}
	}
	if err := r.RemoveNote(2, notes[0].ID); err != nil || len(r.Destinations[1].Notes) != 1 {
		t.Errorf("remove: %v", err)
	}
	if err := r.RemoveNote(2, 999); !errors.Is(err, ErrNoNote) {
		t.Errorf("unknown note: %v", err)
	}
}

func TestCopiesStartClean(t *testing.T) {
	r := route()
	r.Destinations[1].TimeWindows = []TimeWindow{{From: 600, To: 660}}
	r.Destinations[1].Notes = []Note{{ID: 1, Text: "x"}}
	r.Destinations[1].VisitStatus = Done

	copied := r.Copy("b", "now")
	if d := copied.Destinations[1]; d.Reported() || len(d.Notes) != 0 || len(d.TimeWindows) != 1 {
		t.Errorf("a route copy keeps windows, not reports or notes: %+v", d)
	}
	if len(r.Destinations[1].Notes) != 1 || r.Destinations[1].VisitStatus != Done {
		t.Error("copying changed the original")
	}
	if err := r.DuplicateStop(2, 10); err != nil {
		t.Fatal(err)
	}
	if d := r.Destinations[2]; d.ID != 10 || d.Reported() || len(d.Notes) != 1 || len(d.TimeWindows) != 1 {
		t.Errorf("a stop copy keeps its data, not the visit: %+v", d)
	}
}
