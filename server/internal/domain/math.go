// Estimates only: straight-line distance with a road factor instead of a routing engine.
// Mirrors web/src/entities/route/model/math.ts; parity_test.go keeps the two in step.
package domain

import (
	"math"
	"slices"
)

const roadFactor = 1.3

var averageKmh = map[string]float64{"driving": 40, "bicycling": 15, "walking": 5}

func distanceKm(a, b Destination) float64 {
	rad := func(deg float64) float64 { return deg * math.Pi / 180 }
	dLat := rad(b.Lat - a.Lat)
	dLng := rad(b.Lng - a.Lng)
	h := math.Pow(math.Sin(dLat/2), 2) + math.Cos(rad(a.Lat))*math.Cos(rad(b.Lat))*math.Pow(math.Sin(dLng/2), 2)
	return 2 * 6371 * math.Asin(math.Sqrt(h))
}

// way tells how far it is from one destination of the route to another and how long that takes:
// by road where the router knows it, otherwise estimated from the straight line. The router
// times cars only, so the other travel modes keep their average speed.
func (r Route) way() func(from, to Destination) (km, min float64) {
	known := make(map[[2]int64]Leg, len(r.Roads))
	for _, leg := range r.Roads {
		known[[2]int64{leg.From, leg.To}] = leg
	}
	pace := r.Settings.pace()
	slowdown := 1 + float64(r.Settings.TravelSlowdown)/100
	return func(from, to Destination) (float64, float64) {
		leg, ok := known[[2]int64{from.ID, to.ID}]
		switch {
		case !ok:
			km := distanceKm(from, to) * roadFactor
			return km, km * pace
		case r.Settings.TravelMode == "driving":
			return leg.Km, leg.Min * slowdown
		}
		return leg.Km, leg.Km * pace
	}
}

type Schedule struct {
	// One item per destination. Times are minutes from midnight, the rest are durations in minutes.
	Arrivals   []int
	Departures []int
	Waits      []float64 // until a time window opens
	Service    []float64
	Late       []bool    // arrives after the last time window has closed
	Breaks     []float64 // taken after the service, before leaving

	DistanceKm  float64
	TravelMin   float64
	ServiceMin  float64
	WaitMin     float64
	BreakMin    float64
	DurationMin float64
}

// pace is minutes per kilometre.
func (s Settings) pace() float64 {
	return 60 / averageKmh[s.TravelMode] * (1 + float64(s.TravelSlowdown)/100)
}

// bundleRole is the place a stop has in a bundle of destinations.
type bundleRole int

const (
	unbundled bundleRole = iota
	bundleFirst
	bundleNext
)

func (s Settings) serviceMin(stop Destination, role bundleRole) float64 {
	seconds := stop.ServiceSeconds
	switch {
	case s.ServiceOverrideSeconds > 0 && !stop.IsDepot:
		seconds = s.ServiceOverrideSeconds
	case role == bundleFirst && s.BundleFirstSeconds > 0:
		seconds = s.BundleFirstSeconds
	case role == bundleNext && s.BundleNextSeconds > 0:
		seconds = s.BundleNextSeconds
	}
	return float64(seconds) / 60 * (1 + float64(s.ServiceSlowdown)/100)
}

// timing is what a driver who gets somewhere at that time finds: how long to wait, or that it is too late.
func timing(clock float64, windows []TimeWindow) (wait float64, late bool) {
	arrival := int(math.Round(clock))
	// The first window that is still open, if any.
	for _, w := range windows {
		if arrival <= w.To {
			return max(0, float64(w.From)-clock), false
		}
	}
	return 0, len(windows) > 0
}

// rest is how long the driver pauses before leaving destination number stop, after elapsed
// minutes on the route of which travel were driving. taken counts what each rule has used;
// a rule acts at most once at a destination.
func rest(breaks []Break, taken *[maxBreaks]int, elapsed, travel float64, stop int) (minutes float64) {
	for i, b := range breaks[:min(len(breaks), maxBreaks)] {
		reached := elapsed
		switch b.Type {
		case AfterTravel:
			reached = travel
		case AfterStop:
			reached = float64(stop)
		}
		if taken[i] < b.Repeats && reached >= float64(b.After*(taken[i]+1)) {
			minutes += float64(b.Minutes)
			taken[i]++
		}
	}
	return minutes
}

func BuildSchedule(r Route) Schedule {
	s := Schedule{Arrivals: []int{}, Departures: []int{}, Waits: []float64{}, Service: []float64{}, Late: []bool{}, Breaks: []float64{}}
	way := r.way()
	var taken [maxBreaks]int
	clock := float64(r.StartMinutes)
	drive := func(from, to Destination) {
		km, min := way(from, to)
		s.DistanceKm += km
		s.TravelMin += min
		clock += min
	}
	stops := r.Destinations
	roles := r.Settings.bundleRoles(stops)
	for i, stop := range stops {
		if i > 0 {
			drive(stops[i-1], stop)
		}
		s.Arrivals = append(s.Arrivals, int(math.Round(clock)))
		wait, late := timing(clock, stop.TimeWindows)
		s.Late = append(s.Late, late)
		s.Waits = append(s.Waits, wait)
		s.WaitMin += wait
		clock += wait
		service := r.Settings.serviceMin(stop, roles[i])
		clock += service
		s.Service = append(s.Service, service)
		pause := rest(r.Breaks, &taken, clock-float64(r.StartMinutes), s.TravelMin, i)
		clock += pause
		s.Breaks = append(s.Breaks, pause)
		s.BreakMin += pause
		if i == 0 {
			clock += float64(r.Settings.PreTripMinutes)
		}
		s.Departures = append(s.Departures, int(math.Round(clock)))
		s.ServiceMin += service
	}
	if r.Settings.RoundTrip && len(stops) > 1 {
		drive(stops[len(stops)-1], stops[0])
	}
	s.DurationMin = s.TravelMin + s.ServiceMin + s.WaitMin + s.BreakMin + float64(r.Settings.PreTripMinutes+r.Settings.PostTripMinutes)
	return s
}

// firstMovable is the first stop that may still be reordered: everything up to the last reported one is fixed.
func firstMovable(stops []Destination) int {
	last := 0
	for i, d := range stops {
		if d.Reported() {
			last = i
		}
	}
	return last + 1
}

// movableEnd is the index after the last stop that may be reordered.
func movableEnd(stops []Destination, lockLast bool) int {
	if lockLast && len(stops) > 1 {
		return len(stops) - 1
	}
	return len(stops)
}

type costFunc func(from, to Destination) float64

func pathCost(path []Destination, end *Destination, cost costFunc) float64 {
	total := 0.0
	for i := 1; i < len(path); i++ {
		total += cost(path[i-1], path[i])
	}
	if end != nil {
		total += cost(path[len(path)-1], *end)
	}
	return total
}

// Optimize is shortest by straight line.
func Optimize(stops []Destination, roundTrip, lockLast bool) []Destination {
	return shortest(stops, roundTrip, lockLast, distanceKm)
}

// shortest is nearest neighbour followed by 2-opt over the stops that are not fixed yet.
// Stops with a lower priority number come before those with a higher one; within one number the
// path is the shortest.
func shortest(stops []Destination, roundTrip, lockLast bool, cost costFunc) []Destination {
	low := firstMovable(stops)
	high := movableEnd(stops, lockLast)
	if high-low < 2 {
		return stops
	}
	fixed := stops[:low]
	tail := stops[high:]
	rest := stops[low:high]

	var end *Destination
	if len(tail) > 0 {
		end = &tail[0]
	} else if roundTrip {
		end = &stops[0]
	}
	path := []Destination{fixed[len(fixed)-1]}
	// A pickup and its drop-off are of one tier, so that priority cannot split them.
	tier := pairPriorities(rest)
	numbers := make([]int, 0, len(rest))
	for _, d := range rest {
		if !slices.Contains(numbers, tier[d.ID]) {
			numbers = append(numbers, tier[d.ID])
		}
	}
	slices.Sort(numbers)
	for k, number := range numbers {
		var group []Destination
		for _, d := range rest {
			if tier[d.ID] == number {
				group = append(group, d)
			}
		}
		// Only the last tier knows where the route ends.
		var to *Destination
		if k == len(numbers)-1 {
			to = end
		}
		path = shortestPath(path, group, to, cost)
	}
	return slices.Concat(fixed, path[1:], tail)
}

// priorities are the distinct priority numbers of the stops, the most important first.
func priorities(stops []Destination) []int {
	var out []int
	for _, d := range stops {
		if !slices.Contains(out, d.Priority) {
			out = append(out, d.Priority)
		}
	}
	slices.Sort(out)
	return out
}

// shortestPath continues path through all of rest, ending towards end when there is one.
func shortestPath(path, rest []Destination, end *Destination, cost costFunc) []Destination {
	first := len(path) - 1
	rest = slices.Clone(rest)
	path = slices.Clone(path)
	paired := hasPairs(rest)
	for len(rest) > 0 {
		from := path[len(path)-1]
		best := -1
		for i := range rest {
			// A drop-off has to wait until its pickups are done.
			if paired && rest[i].dropoff() && slices.ContainsFunc(rest, func(d Destination) bool { return d.pickup() && d.Pair == rest[i].Pair }) {
				continue
			}
			if best < 0 || cost(from, rest[i]) < cost(from, rest[best]) {
				best = i
			}
		}
		path = append(path, rest[best])
		rest = slices.Delete(rest, best, best+1)
	}

	// Only what was added is turned around; the part before it is already settled.
	for improved := true; improved; {
		improved = false
		for i := first + 1; i < len(path)-1; i++ {
			for j := i + 1; j < len(path); j++ {
				candidate := slices.Clone(path)
				slices.Reverse(candidate[i : j+1])
				if paired && !inOrder(candidate) {
					continue
				}
				if pathCost(candidate[first:], end, cost)+1e-9 < pathCost(path[first:], end, cost) {
					path = candidate
					improved = true
				}
			}
		}
	}
	return path
}
