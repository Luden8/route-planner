package domain

import (
	"math"
	"testing"
)

func TestPreAndPostTripTimeShiftTheScheduleAndLengthenTheRoute(t *testing.T) {
	r := line(3)
	base := BuildSchedule(r)
	r.Settings.PreTripMinutes, r.Settings.PostTripMinutes = 30, 15
	got := BuildSchedule(r)

	if got.Arrivals[0] != r.StartMinutes || got.Departures[0] != base.Departures[0]+30 {
		t.Fatalf("the start: arrives %d, leaves %d (was %d)", got.Arrivals[0], got.Departures[0], base.Departures[0])
	}
	for i := 1; i < len(base.Arrivals); i++ {
		if got.Arrivals[i] != base.Arrivals[i]+30 {
			t.Fatalf("stop %d arrives at %d, want %d", i, got.Arrivals[i], base.Arrivals[i]+30)
		}
	}
	if math.Abs(got.DurationMin-(base.DurationMin+45)) > 1e-9 || got.DistanceKm != base.DistanceKm {
		t.Fatalf("duration %v, want %v more than %v", got.DurationMin, 45.0, base.DurationMin)
	}
}

func TestPreTripTimeMakesAWindowLate(t *testing.T) {
	r := line(2)
	r.Destinations[1].TimeWindows = []TimeWindow{{From: 540, To: 560}}
	if BuildSchedule(r).Late[1] {
		t.Fatal("late without pre-trip time")
	}
	r.Settings.PreTripMinutes = 30
	if !BuildSchedule(r).Late[1] {
		t.Fatal("30 minutes at the depot should make the first stop late")
	}
}

func TestSearchCountsTheTripTimeAsTheScheduleDoes(t *testing.T) {
	r := line(4)
	r.Settings.RoundTrip = true
	r.Settings.PreTripMinutes, r.Settings.PostTripMinutes = 20, 10
	r.Destinations[3].TimeWindows = []TimeWindow{{From: 540, To: 560}}
	got, want := newSearch(r).score([]int{0, 1, 2, 3, 4}), BuildSchedule(r)
	if got.late != 1 || !want.Late[3] || math.Abs(got.durationMin-want.DurationMin) > 1e-9 {
		t.Fatalf("%+v, schedule %+v", got, want)
	}
}
