// Optimization of a route. It has no counterpart in the web code: only the server runs it.
package domain

import (
	"cmp"
	"math"
	"slices"
)

// OptimizeRoute takes the quickest order, or the shortest if the directions favour distance.
// Stops with a lower priority number come first. When time windows are involved it reorders
// further: as few late stops as possible, then as few minutes late, then priority, then the least
// time, then the shortest path.
func OptimizeRoute(r Route) []Destination {
	way := r.way()
	plain := shortest(r.Destinations, r.Settings.RoundTrip, r.Settings.LockLast, func(from, to Destination) float64 {
		km, min := way(from, to)
		switch {
		case r.Settings.tuned():
			return r.Settings.weighLeg(km, min)
		case r.Settings.DirectionsBias == "distance":
			return km
		}
		return min
	})
	low := firstMovable(r.Destinations)
	high := movableEnd(r.Destinations, r.Settings.LockLast)
	windowed := func(d Destination) bool { return len(d.TimeWindows) > 0 }
	if high-low < 2 || !slices.ContainsFunc(r.Destinations[low:], windowed) {
		return plain
	}

	// The search works with positions in r.Destinations instead of copying the stops around.
	at := map[int64]int{}
	current := make([]int, len(r.Destinations))
	for i, d := range r.Destinations {
		at[d.ID], current[i] = i, i
	}
	first := make([]int, len(plain))
	for i, d := range plain {
		first[i] = at[d.ID]
	}
	byDeadline := slices.Clone(first)
	slices.SortStableFunc(byDeadline[low:high], func(a, b int) int {
		return cmp.Compare(deadline(r.Destinations[a]), deadline(r.Destinations[b]))
	})
	var before [][]int
	if hasPairs(r.Destinations[low:high]) {
		before = make([][]int, len(r.Destinations))
		for i, list := range pickupsBefore(r.Destinations[low:high]) {
			for _, k := range list {
				before[low+i] = append(before[low+i], low+k)
			}
		}
		byDeadline = repair(byDeadline, before, low, high)
		// What stands now may have a drop-off ahead of its pickup; that is no place to start.
		if !ordered(current, before, make([]int, len(current))) {
			current = nil
		}
	}

	// A local search only finds what is near its start, so it gets three of them. The current
	// order is one: optimizing never makes more stops late than there were.
	s := newSearch(r)
	s.before = before
	best, bestScore := s.improve(first, low, high)
	for _, start := range [][]int{byDeadline, current} {
		if start == nil {
			continue
		}
		if order, score := s.improve(start, low, high); score.beats(bestScore) {
			best, bestScore = order, score
		}
	}
	out := make([]Destination, len(best))
	for i, position := range best {
		out[i] = r.Destinations[position]
	}
	return out
}

// deadline is when the last window closes; a stop without windows can wait until the day ends.
func deadline(d Destination) int {
	if len(d.TimeWindows) == 0 {
		return 24 * 60
	}
	return d.TimeWindows[len(d.TimeWindows)-1].To
}

type score struct {
	late, lateMin int
	// delay grows with how far from the front the stops of a lower priority number sit.
	delay                   int
	durationMin, distanceKm float64
	// weighted is what the priorities make of the route; only set when they are.
	weighted float64
	tuned    bool
}

func (a score) beats(b score) bool {
	switch {
	case a.late != b.late:
		return a.late < b.late
	case a.lateMin != b.lateMin:
		return a.lateMin < b.lateMin
	case a.delay != b.delay:
		return a.delay < b.delay
	case a.tuned && math.Abs(a.weighted-b.weighted) > 1e-6:
		return a.weighted < b.weighted
	case math.Abs(a.durationMin-b.durationMin) > 1e-6:
		return a.durationMin < b.durationMin
	}
	return a.distanceKm < b.distanceKm-1e-6
}

// search holds what does not depend on the order, worked out once.
type search struct {
	route   Route
	km, min [][]float64 // from any destination to any other
	service []float64
	// group is the bundle a destination belongs to, -1 for none; first and next are its service times
	// as the first of its bundle and as a later one.
	group       []int
	groups      int
	first, next []float64
	urgency     []int // 0 for the least important priority number, higher for the more important ones
	// before lists, for a drop-off, the pickups that must come first; nil when there are none.
	before [][]int
}

func newSearch(r Route) search {
	s := search{route: r}
	way := r.way()
	numbers := priorities(r.Destinations)
	for _, from := range r.Destinations {
		km := make([]float64, len(r.Destinations))
		min := make([]float64, len(r.Destinations))
		for i, to := range r.Destinations {
			km[i], min[i] = way(from, to)
		}
		s.km, s.min = append(s.km, km), append(s.min, min)
		s.service = append(s.service, r.Settings.serviceMin(from, unbundled))
		s.first = append(s.first, r.Settings.serviceMin(from, bundleFirst))
		s.next = append(s.next, r.Settings.serviceMin(from, bundleNext))
		s.urgency = append(s.urgency, len(numbers)-1-slices.Index(numbers, from.Priority))
	}
	if r.Settings.BundleBy != "" && r.Settings.BundleBy != "none" {
		s.group, s.groups = r.Settings.BundleGroups(r.Destinations)
	}
	return s
}

// score is BuildSchedule cut down to what ranks an order.
func (s search) score(order []int) (out score) {
	start := float64(s.route.StartMinutes)
	clock := start + float64(s.route.Settings.PreTripMinutes)
	travel, waiting := 0.0, 0.0
	drive := func(from, to int) {
		out.distanceKm += s.km[from][to]
		clock += s.min[from][to]
		travel += s.min[from][to]
	}
	var taken [maxBreaks]int
	var seen []bool
	if s.groups > 0 {
		seen = make([]bool, s.groups)
	}
	for k, i := range order {
		if k > 0 {
			drive(order[k-1], i)
		}
		stop := &s.route.Destinations[i]
		service := s.service[i]
		if s.groups > 0 && s.group[i] >= 0 {
			service = s.next[i]
			if !seen[s.group[i]] {
				seen[s.group[i]], service = true, s.first[i]
			}
		}
		out.delay += s.urgency[i] * k
		wait, late := timing(clock, stop.TimeWindows)
		if late {
			out.late++
			out.lateMin += int(math.Round(clock)) - deadline(*stop)
		}
		clock += wait + service
		waiting += wait
		clock += rest(s.route.Breaks, &taken, clock-start, travel, k)
	}
	if s.route.Settings.RoundTrip && len(order) > 1 {
		drive(order[len(order)-1], order[0])
	}
	out.durationMin = clock - start + float64(s.route.Settings.PostTripMinutes)
	if s.route.Settings.tuned() {
		out.tuned = true
		out.weighted = s.route.Settings.weigh(out.distanceKm, travel, waiting)
	}
	return out
}

// improve moves single stops and turns segments around for as long as that helps.
func (s search) improve(start []int, low, high int) ([]int, score) {
	order := slices.Clone(start)
	best := s.score(order)
	candidate := make([]int, len(order))
	at := make([]int, len(s.route.Destinations))
	improved := true
	try := func() {
		if s.before != nil && !ordered(candidate, s.before, at) {
			return
		}
		if next := s.score(candidate); next.beats(best) {
			copy(order, candidate)
			best, improved = next, true
		}
	}
	for improved {
		improved = false
		for i := low; i < high; i++ {
			for j := low; j < high; j++ {
				if i == j {
					continue
				}
				// The stop at i moves to j.
				copy(candidate, order)
				if i < j {
					copy(candidate[i:j], order[i+1:j+1])
				} else {
					copy(candidate[j+1:i+1], order[j:i])
				}
				candidate[j] = order[i]
				try()
				if i < j {
					copy(candidate, order)
					slices.Reverse(candidate[i : j+1])
					try()
				}
			}
		}
	}
	return order, best
}
