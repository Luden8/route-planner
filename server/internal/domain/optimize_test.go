package domain

import (
	"fmt"
	"math"
	"regexp"
	"slices"
	"testing"
)

// line is a start and stops A, B, C… going straight north, so the shortest path visits them in turn.
func line(stops int) Route {
	r := Route{StartMinutes: 540, Settings: Settings{TravelMode: "driving"}}
	for i := range stops + 1 {
		d := NewDestination(int64(i), fmt.Sprintf("%c", '@'+i), "", 29.76+0.02*float64(i), -95.36)
		d.IsDepot = i == 0
		r.Destinations = append(r.Destinations, d)
	}
	return r
}

func visited(stops []Destination) (out string) {
	for _, d := range stops[1:] {
		out += d.Alias
	}
	return out
}

// Stops on one line often give paths of equal length, hence the patterns.
func TestOptimizeRouteMeetsTimeWindows(t *testing.T) {
	cases := []struct {
		name    string
		prepare func(*Route)
		want    string
	}{
		{"without windows the path is the shortest", func(r *Route) {
			slices.Reverse(r.Destinations[1:])
		}, "ABCD"},
		{"a stop with a lower priority number comes first", func(r *Route) {
			r.Destinations[4].Priority = 0
		}, "DCBA"},
		{"the priorities are kept in turn, the path shortest within each", func(r *Route) {
			r.Destinations[2].Priority = 2
			r.Destinations[4].Priority = 0
		}, "DCAB"},
		{"a low priority stop goes last even when it is nearest", func(r *Route) {
			r.Destinations[1].Priority = 2
		}, "BCDA"},
		{"a window outweighs priority, which orders the rest", func(r *Route) {
			r.Destinations[1].Priority = 0
			r.Destinations[4].TimeWindows = []TimeWindow{{From: 540, To: 556}}
		}, "DABC"},
		{"priority orders what the windows leave open", func(r *Route) {
			r.Destinations[3].Priority = 0
			r.Destinations[1].TimeWindows = []TimeWindow{{From: 540, To: 900}}
		}, "CDBA"},
		{"a window pulls the far stop to the front", func(r *Route) {
			r.Destinations[4].TimeWindows = []TimeWindow{{From: 540, To: 560}}
		}, "DCBA"},
		{"an impossible window does not spoil one that can be met", func(r *Route) {
			r.Destinations[3].TimeWindows = []TimeWindow{{From: 540, To: 556}}
			r.Destinations[4].TimeWindows = []TimeWindow{{From: 540, To: 541}}
		}, "CDBA"},
		{"a stop that opens late is visited last", func(r *Route) {
			r.Destinations[1].TimeWindows = []TimeWindow{{From: 840, To: 900}}
		}, "[BCD]{3}A"},
		{"a locked last stop stays", func(r *Route) {
			r.Settings.LockLast = true
			r.Destinations[3].TimeWindows = []TimeWindow{{From: 540, To: 556}}
		}, "C[AB]{2}D"},
		{"reported stops stay", func(r *Route) {
			r.Destinations[1].VisitStatus = Done
			r.Destinations[4].TimeWindows = []TimeWindow{{From: 540, To: 560}}
		}, "ADCB"},
	}
	for _, c := range cases {
		r := line(4)
		c.prepare(&r)
		if got := visited(OptimizeRoute(r)); !regexp.MustCompile("^" + c.want + "$").MatchString(got) {
			t.Errorf("%s: %s, want %s", c.name, got, c.want)
		}
	}
}

// The search scores orders without building a schedule; the two must agree.
func TestSearchScoresAsTheScheduleDoes(t *testing.T) {
	r := line(6)
	r.Settings.RoundTrip = true
	r.Destinations[2].TimeWindows = []TimeWindow{{From: 700, To: 720}}
	r.Destinations[5].TimeWindows = []TimeWindow{{From: 540, To: 545}}
	identity := []int{0, 1, 2, 3, 4, 5, 6}
	got, want := newSearch(r).score(identity), BuildSchedule(r)
	if got.late != 1 || !want.Late[5] || got.lateMin != want.Arrivals[5]-545 ||
		math.Abs(got.durationMin-want.DurationMin) > 1e-9 || math.Abs(got.distanceKm-want.DistanceKm) > 1e-9 {
		t.Fatalf("%+v, schedule %+v", got, want)
	}
}

// The search is cubic; this keeps an eye on a route larger than the demo ones.
func BenchmarkOptimizeRoute100(b *testing.B) {
	r := line(100)
	for i := 1; i < len(r.Destinations); i++ {
		d := &r.Destinations[i]
		d.Lat, d.Lng = 29.76+float64((i*37)%101)*0.0025, -95.36+float64((i*61)%103)*0.0033
		if i%3 != 0 {
			from := 540 + (i*7)%10*40
			d.TimeWindows = []TimeWindow{{From: from, To: from + 90}}
		}
	}
	for b.Loop() {
		OptimizeRoute(r)
	}
}
