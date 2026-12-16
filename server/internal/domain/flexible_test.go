package domain

import (
	"slices"
	"testing"
)

func flexibleLine(windows ...TimeWindow) Route {
	r := line(3)
	r.Settings.FlexibleStart, r.Settings.StartEarliest, r.Settings.StartLatest = true, 8*60, 12*60
	r.Destinations[1].TimeWindows = windows
	return r
}

func durationOf(r Route) score {
	order := make([]int, len(r.Destinations))
	for i := range order {
		order[i] = i
	}
	return newSearch(r).score(order)
}

func TestFlexibleStartLeavesWhenTheFirstWindowOpens(t *testing.T) {
	r := flexibleLine(TimeWindow{From: 10 * 60, To: 11 * 60})
	fixed := r
	fixed.Settings.FlexibleStart = false
	fixed.Destinations = OptimizeRoute(fixed)

	r.optimize()
	if r.StartMinutes <= fixed.StartMinutes || r.StartMinutes >= 10*60 {
		t.Fatalf("start %d, want later than %d and before the window opens", r.StartMinutes, fixed.StartMinutes)
	}
	got, base := durationOf(r), durationOf(fixed)
	if got.late != 0 || got.durationMin >= base.durationMin-20 {
		t.Fatalf("flexible %+v, fixed %+v: the wait at the first stop should be gone", got, base)
	}
}

func TestFlexibleStartKeepsTheRangeAndNeverMakesAStopLate(t *testing.T) {
	// The only way to meet this window is to leave early.
	r := flexibleLine(TimeWindow{From: 8 * 60, To: 8*60 + 20})
	r.StartMinutes = 11 * 60
	r.optimize()
	if r.StartMinutes < 8*60 || r.StartMinutes > 8*60+20 {
		t.Fatalf("start %d is outside what the window allows", r.StartMinutes)
	}
	if late := durationOf(r).late; late != 0 {
		t.Fatalf("%d late stops", late)
	}
}

func TestFlexibleStartWithoutWindowsIsTheEarliest(t *testing.T) {
	r := flexibleLine()
	r.StartMinutes = 11 * 60
	r.optimize()
	if r.StartMinutes != 8*60 {
		t.Fatalf("start %d, want the earliest", r.StartMinutes)
	}
}

func TestFixedStartIsNotMoved(t *testing.T) {
	r := flexibleLine(TimeWindow{From: 10 * 60, To: 11 * 60})
	r.Settings.FlexibleStart = false
	r.optimize()
	if r.StartMinutes != 540 {
		t.Fatalf("start %d, want 540", r.StartMinutes)
	}
}

func TestStartTimes(t *testing.T) {
	if got := startTimes(480, 500); !slices.Equal(got, []int{480, 485, 490, 495, 500}) {
		t.Fatalf("%v", got)
	}
	if got := startTimes(600, 600); !slices.Equal(got, []int{600}) {
		t.Fatalf("%v", got)
	}
	if got := startTimes(480, 502); got[len(got)-1] != 502 || len(got) != 6 {
		t.Fatalf("%v: the latest start is always tried", got)
	}
	wide := startTimes(0, 1439)
	if len(wide) > maxStarts || wide[0] != 0 || wide[len(wide)-1] != 1439 || !slices.IsSorted(wide) {
		t.Fatalf("%d times, %v…", len(wide), wide[:3])
	}
}

func TestEditRefusesAnImpossibleStartRangeAndChangesNothing(t *testing.T) {
	r := line(2)
	for _, s := range []Settings{
		{FlexibleStart: true, StartEarliest: 700, StartLatest: 600},
		{FlexibleStart: true, StartEarliest: -1, StartLatest: 600},
		{FlexibleStart: true, StartEarliest: 600, StartLatest: 1440},
	} {
		name := "changed"
		if err := r.Apply(Edit{Name: &name, Settings: &s}); err == nil {
			t.Fatalf("%+v accepted", s)
		}
		if r.Name == "changed" {
			t.Fatal("a refused edit changed the name")
		}
	}
	// A range that is switched off is not looked at.
	if err := r.Apply(Edit{Settings: &Settings{StartEarliest: 700, StartLatest: 600}}); err != nil {
		t.Fatal(err)
	}
}
