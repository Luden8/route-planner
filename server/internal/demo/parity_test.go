package demo

import (
	"encoding/json"
	"math"
	"os"
	"slices"
	"strings"
	"testing"

	"routeplanner/internal/domain"
)

// testdata/parity.json is what the web code produces (createMockRoutes and buildSchedule).
// The domain types have no tags; their field names match the JSON ignoring case.
// The Go port must give the same data, the same stop order and the same times.
func TestMatchesTheWebImplementation(t *testing.T) {
	raw, err := os.ReadFile("testdata/parity.json")
	if err != nil {
		t.Fatal(err)
	}
	var cases []struct {
		Today     string
		Total     int
		Routes    []domain.Route
		Schedules []domain.Schedule
	}
	decoder := json.NewDecoder(strings.NewReader(string(raw)))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&cases); err != nil {
		t.Fatal(err)
	}
	for _, c := range cases {
		routes := Seed(c.Today, c.Total)
		if len(routes) != len(c.Routes) {
			t.Fatalf("%d: got %d routes, want %d", c.Total, len(routes), len(c.Routes))
		}
		for i, got := range routes {
			want := c.Routes[i]
			// Coordinates may differ in the last bit between engines.
			for k := range min(len(got.Destinations), len(want.Destinations)) {
				if math.Abs(got.Destinations[k].Lat-want.Destinations[k].Lat) < 1e-9 && math.Abs(got.Destinations[k].Lng-want.Destinations[k].Lng) < 1e-9 {
					want.Destinations[k].Lat, want.Destinations[k].Lng = got.Destinations[k].Lat, got.Destinations[k].Lng
				}
			}
			g, _ := json.Marshal(got)
			w, _ := json.Marshal(want)
			if string(g) != string(w) {
				t.Fatalf("%d: route %s differs\n got %s\nwant %s", c.Total, got.ID, g, w)
			}
			schedule, expected := domain.BuildSchedule(got), c.Schedules[i]
			for k, arrival := range schedule.Arrivals {
				if arrival != expected.Arrivals[k] {
					t.Fatalf("%d: %s arrival %d = %d, want %d", c.Total, got.ID, k, arrival, expected.Arrivals[k])
				}
			}
			if !slices.Equal(schedule.Departures, expected.Departures) || !slices.Equal(schedule.Late, expected.Late) {
				t.Fatalf("%d: %s departures or late marks differ", c.Total, got.ID)
			}
			if math.Abs(schedule.DistanceKm-expected.DistanceKm) > 1e-6 || math.Abs(schedule.DurationMin-expected.DurationMin) > 1e-6 ||
				math.Abs(schedule.WaitMin-expected.WaitMin) > 1e-6 {
				t.Fatalf("%d: %s totals differ: %+v vs %+v", c.Total, got.ID, schedule, expected)
			}
		}
	}
}
