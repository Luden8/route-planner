package domain

import "testing"

func TestRoads(t *testing.T) {
	r := line(2)
	r.Settings.RoundTrip = true
	leg := func(from, to int64, min float64) Leg { return Leg{From: from, To: to, Km: min / 2, Min: min} }
	// The way back to the start from B is a long detour; the way there is not.
	r.Roads = []Leg{leg(0, 1, 10), leg(1, 2, 10), leg(2, 0, 90), leg(0, 2, 10), leg(2, 1, 10), leg(1, 0, 10)}

	s := BuildSchedule(r)
	if s.TravelMin != 110 || s.DistanceKm != 55 {
		t.Fatalf("roads: %v min, %v km", s.TravelMin, s.DistanceKm)
	}
	if got := visited(OptimizeRoute(r)); got != "BA" {
		t.Errorf("one-way roads: %s, want BA", got)
	}
	r.Settings.DirectionsBias = "distance"
	r.Roads[2].Km = 1 // the detour is slow but short
	if got := visited(OptimizeRoute(r)); got != "AB" {
		t.Errorf("by distance: %s, want AB", got)
	}

	if r.NeedsRoads() {
		t.Error("every driven leg is known")
	}
	r.TrimRoads()
	if len(r.Roads) != 3 {
		t.Errorf("kept %d legs, want the 3 driven ones", len(r.Roads))
	}
	r.Destinations[1], r.Destinations[2] = r.Destinations[2], r.Destinations[1]
	if !r.NeedsRoads() {
		t.Error("a new order has unknown legs")
	}
}
