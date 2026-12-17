package domain

import "testing"

// A is on the way to B but opens only at noon; going to B first spends part of the wait on the road.
func waitingFirst() Route {
	r := line(2)
	r.Settings.RoundTrip = false
	r.Destinations[1].TimeWindows = []TimeWindow{{From: 720, To: 780}}
	return r
}

func TestPrioritiesChooseWhatOptimizationCaresAbout(t *testing.T) {
	cases := []struct {
		name                      string
		distance, travel, waiting int
		want                      string
	}{
		{"untuned keeps the quickest", 0, 0, 0, "BA"},
		{"distance first takes the short way", 100, 0, 0, "AB"},
		{"waiting first spends the wait driving", 0, 0, 100, "BA"},
		{"a little of both: distance still wins when waiting hardly counts", 100, 0, 1, "AB"},
	}
	for _, c := range cases {
		r := waitingFirst()
		r.Settings.PriorityDistance, r.Settings.PriorityTravel, r.Settings.PriorityWait = c.distance, c.travel, c.waiting
		stops := OptimizeRoute(r)
		if got := visited(stops); got != c.want {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
	}
}

func TestPrioritiesOnARouteWithoutWindows(t *testing.T) {
	r := line(4)
	r.Settings.RoundTrip = false
	r.Settings.PriorityTravel = 50
	if got := visited(OptimizeRoute(r)); got != "ABCD" {
		t.Errorf("stops on a line, by travel time: %s", got)
	}
}
