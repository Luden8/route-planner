package domain

import (
	"fmt"
	"math/rand"
	"slices"
	"strings"
	"testing"
)

// paired makes the stop with that letter one end of the pair.
func paired(r *Route, letter byte, stopType, pair string) {
	d := &r.Destinations[letter-'A'+1]
	d.StopType, d.Pair = stopType, pair
}

// before tells whether the first letter is visited ahead of the second.
func before(order string, first, second byte) bool {
	return strings.IndexByte(order, first) < strings.IndexByte(order, second)
}

func TestOptimizeKeepsEveryPickupAheadOfItsDropoff(t *testing.T) {
	cases := []struct {
		name    string
		prepare func(*Route)
		pairs   [][2]byte // pickup, drop-off
	}{
		{"the far pickup goes first although the drop-off is nearer", func(r *Route) {
			paired(r, 'D', "PICKUP", "x")
			paired(r, 'A', "DELIVERY", "x")
		}, [][2]byte{{'D', 'A'}}},
		{"the priority of a drop-off does not take it ahead of the pickup", func(r *Route) {
			paired(r, 'D', "PICKUP", "x")
			paired(r, 'A', "DELIVERY", "x")
			r.Destinations[1].Priority = 0
		}, [][2]byte{{'D', 'A'}}},
		{"a window that closes early cannot take a drop-off ahead of its pickup", func(r *Route) {
			paired(r, 'D', "PICKUP", "x")
			paired(r, 'A', "DELIVERY", "x")
			r.Destinations[1].TimeWindows = []TimeWindow{{From: 540, To: 545}}
		}, [][2]byte{{'D', 'A'}}},
		{"two pairs", func(r *Route) {
			paired(r, 'C', "PICKUP", "x")
			paired(r, 'A', "DELIVERY", "x")
			paired(r, 'D', "PICKUP", "y")
			paired(r, 'B', "DELIVERY", "y")
			r.Destinations[2].TimeWindows = []TimeWindow{{From: 540, To: 550}}
		}, [][2]byte{{'C', 'A'}, {'D', 'B'}}},
		{"every pickup of the pair comes before its drop-off", func(r *Route) {
			paired(r, 'C', "PICKUP", "x")
			paired(r, 'D', "PICKUP", "x")
			paired(r, 'A', "DELIVERY", "x")
		}, [][2]byte{{'C', 'A'}, {'D', 'A'}}},
		{"a stop of another type with the label is not held back", func(r *Route) {
			paired(r, 'D', "SERVICE", "x")
			paired(r, 'A', "DELIVERY", "x")
		}, nil},
	}
	for _, c := range cases {
		r := line(4)
		c.prepare(&r)
		got := visited(OptimizeRoute(r))
		if len(got) != 4 {
			t.Fatalf("%s: %s", c.name, got)
		}
		for _, p := range c.pairs {
			if !before(got, p[0], p[1]) {
				t.Errorf("%s: %s has %c after %c", c.name, got, p[0], p[1])
			}
		}
	}
	// What the pair does not touch stays the shortest path.
	r := line(4)
	paired(&r, 'A', "PICKUP", "x")
	paired(&r, 'B', "DELIVERY", "x")
	if got := visited(OptimizeRoute(r)); got != "ABCD" {
		t.Errorf("a pair in the order already: %s", got)
	}
}

func TestOptimizeHoldsPairsWhateverTheWindows(t *testing.T) {
	rng := rand.New(rand.NewSource(7))
	for round := range 200 {
		r := line(8)
		letters := rng.Perm(8)
		for k := 0; k < 8; k += 2 {
			pair := fmt.Sprint(k)
			paired(&r, byte('A'+letters[k]), "PICKUP", pair)
			paired(&r, byte('A'+letters[k+1]), "DELIVERY", pair)
		}
		for i := 1; i <= 8; i++ {
			r.Destinations[i].Priority = rng.Intn(3)
			if rng.Intn(2) == 0 {
				from := 540 + rng.Intn(60)
				r.Destinations[i].TimeWindows = []TimeWindow{{From: from, To: from + 5 + rng.Intn(60)}}
			}
		}
		r.Settings.RoundTrip = rng.Intn(2) == 0
		slices.Reverse(r.Destinations[1:])
		got := visited(OptimizeRoute(r))
		if len(got) != 8 {
			t.Fatalf("round %d: %s", round, got)
		}
		for k := 0; k < 8; k += 2 {
			if !before(got, byte('A'+letters[k]), byte('A'+letters[k+1])) {
				t.Fatalf("round %d: %s, pickup %c comes after its drop-off %c", round, got, 'A'+letters[k], 'A'+letters[k+1])
			}
		}
	}
}

func TestInOrder(t *testing.T) {
	stop := func(kind, pair string) Destination { return Destination{StopType: kind, Pair: pair} }
	pickup, dropoff := stop("PICKUP", "x"), stop("DELIVERY", "x")
	for name, c := range map[string]struct {
		path []Destination
		want bool
	}{
		"pickup first":                {[]Destination{pickup, dropoff}, true},
		"drop-off first":              {[]Destination{dropoff, pickup}, false},
		"drop-off without a pickup":   {[]Destination{dropoff}, true},
		"another pair does not count": {[]Destination{dropoff, stop("PICKUP", "y")}, true},
		"a label without a type":      {[]Destination{stop("DELIVERY", ""), stop("PICKUP", "")}, true},
		"the last pickup is the one":  {[]Destination{pickup, dropoff, pickup}, false},
	} {
		if got := inOrder(c.path); got != c.want {
			t.Errorf("%s: %v", name, got)
		}
	}
}
