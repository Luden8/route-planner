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
		"beyond the week":       {{From: 600, To: MaxWindowDays * 24 * 60}},
		"before the route":      {{From: -1, To: 60}},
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

func TestWindowsOnLaterDays(t *testing.T) {
	r := route()
	r.StartMinutes = 540
	r.Destinations[0].Lat, r.Destinations[0].Lng = 29.71, -95.3
	free := BuildSchedule(r)

	// Day 1, 09:00 to 12:00 and Day 2 in the afternoon: the first of them is a night away.
	later := []TimeWindow{{From: 1440 + 540, To: 1440 + 720}, {From: 2*1440 + 840, To: 2*1440 + 900}}
	if err := r.EditStop(2, StopEdit{TimeWindows: &later}); err != nil {
		t.Fatalf("a window on a later day: %v", err)
	}
	s := BuildSchedule(r)
	if s.Late[1] {
		t.Error("a window of the next day is not over yet")
	}
	if want := float64(1440+540) - float64(free.Arrivals[1]); s.Waits[1] < want-1 || s.Waits[1] > want+1 {
		t.Errorf("waits through the night: %v, want about %v", s.Waits[1], want)
	}
	if s.Departures[1] != 1440+545 || s.Arrivals[2] < 1440+545 {
		t.Errorf("the rest of the route goes on the next day: departs %d, then arrives %d", s.Departures[1], s.Arrivals[2])
	}

	// Past the window of Day 1 but before Day 2: the second window is the one to wait for.
	r.StartMinutes = 1440 + 800
	if s := BuildSchedule(r); s.Late[1] || s.Waits[1] < 2*1440+840-float64(s.Arrivals[1])-1 {
		t.Errorf("takes the next window that is open: late %v, waits %v", s.Late[1], s.Waits[1])
	}
	r.StartMinutes = 2*1440 + 960
	if s := BuildSchedule(r); !s.Late[1] {
		t.Error("after the last window of the last day it is late")
	}
}

func TestABreakMayBeANightsRest(t *testing.T) {
	r := route()
	if err := r.Apply(Edit{Breaks: &[]Break{{Type: AfterStop, After: 1, Minutes: MaxBreakMinutes, Repeats: 1}}}); err != nil {
		t.Fatalf("a 16 hour break: %v", err)
	}
	if err := r.Apply(Edit{Breaks: &[]Break{{Type: AfterStop, After: 1, Minutes: MaxBreakMinutes + 1, Repeats: 1}}}); err == nil {
		t.Error("a break longer than 16 hours")
	}
}

func TestOptimizeLeavesAStopOfTheNextDayForLast(t *testing.T) {
	r := route()
	r.StartMinutes = 540
	r.Settings.RoundTrip = false
	r.Destinations[0].Lat, r.Destinations[0].Lng = 29.71, -95.3
	// The nearest stop opens only tomorrow: going there first would be a night's wait for everyone else.
	r.Destinations[1].TimeWindows = []TimeWindow{{From: 1440 + 540, To: 1440 + 600}}
	if err := r.Reoptimize(); err != nil {
		t.Fatal(err)
	}
	if got := order(r); got[len(got)-1] != 2 {
		t.Errorf("the stop of tomorrow goes last: %v", got)
	}
	if s := BuildSchedule(r); slices.Contains(s.Late, true) {
		t.Errorf("nothing is late: %v", s.Late)
	}
}
