package domain

import (
	"math"
	"testing"
)

// bundled is a line of stops where B and D stand at one address, and C and E at one point.
func bundled() Route {
	r := line(5)
	r.Settings.RoundTrip = false
	r.Destinations[0].ServiceSeconds = 0
	for i, address := range []string{"", "Elsewhere 1", "  1 Main  Street ", "Elsewhere 2", "1 MAIN street", "Elsewhere 3"} {
		r.Destinations[i].Address = address
	}
	r.Destinations[5].Lat, r.Destinations[5].Lng = r.Destinations[3].Lat, r.Destinations[3].Lng
	return r
}

func TestBundleTimes(t *testing.T) {
	r := bundled()
	own := BuildSchedule(r).ServiceMin
	if own != 25 {
		t.Fatalf("five stops at five minutes, got %v", own)
	}

	r.Settings.BundleBy, r.Settings.BundleFirstSeconds, r.Settings.BundleNextSeconds = "address", 300, 60
	got := BuildSchedule(r)
	// B first (5 min), D next (1 min); the others keep their own.
	if got.ServiceMin != 5+5+5+1+5 || got.Service[2] != 5 || got.Service[4] != 1 {
		t.Errorf("by address: %v %v", got.ServiceMin, got.Service)
	}

	r.Settings.BundleBy = "coordinates"
	if got := BuildSchedule(r); got.Service[3] != 5 || got.Service[5] != 1 || got.ServiceMin != 21 {
		t.Errorf("by point: %v %v", got.ServiceMin, got.Service)
	}

	// 0 keeps the stop's own time; no bundling is the stop's own time too.
	r.Settings.BundleFirstSeconds, r.Settings.BundleNextSeconds = 0, 0
	if got := BuildSchedule(r).ServiceMin; got != own {
		t.Errorf("zero keeps the times: %v", got)
	}
	r.Settings.BundleBy, r.Settings.BundleNextSeconds = "none", 60
	if got := BuildSchedule(r).ServiceMin; got != own {
		t.Errorf("off: %v", got)
	}

	// The override of the route comes first, the depot is never bundled.
	r.Settings.BundleBy, r.Settings.BundleNextSeconds, r.Settings.ServiceOverrideSeconds = "address", 60, 600
	if got := BuildSchedule(r).ServiceMin; got != 50 {
		t.Errorf("override wins: %v", got)
	}
	r.Destinations[0].Address, r.Destinations[1].Address = "x", "x"
	r.Settings.ServiceOverrideSeconds = 0
	if got, _ := r.Settings.BundleGroups(r.Destinations); got[0] != -1 || got[1] != -1 {
		t.Errorf("the depot is not bundled: %v", got)
	}
}

func TestBundleOfOneIsNoBundle(t *testing.T) {
	r := bundled()
	r.Settings.BundleBy, r.Settings.BundleNextSeconds = "address", 60
	r.Destinations[4].Address = "Somewhere else"
	if got := BuildSchedule(r).ServiceMin; got != 25 {
		t.Errorf("a lone address is not a bundle: %v", got)
	}
}

func TestSearchScoresBundlesAsTheScheduleDoes(t *testing.T) {
	r := bundled()
	r.Settings.BundleBy, r.Settings.BundleFirstSeconds, r.Settings.BundleNextSeconds = "address", 120, 30
	for _, order := range [][]int{{0, 1, 2, 3, 4, 5}, {0, 4, 3, 2, 5, 1}} {
		run := r
		run.Destinations = nil
		for _, i := range order {
			run.Destinations = append(run.Destinations, r.Destinations[i])
		}
		got, want := newSearch(r).score(order), BuildSchedule(run)
		if math.Abs(got.durationMin-want.DurationMin) > 1e-9 {
			t.Errorf("order %v: search %v, schedule %v", order, got.durationMin, want.DurationMin)
		}
	}
}
