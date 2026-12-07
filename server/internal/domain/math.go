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

type Schedule struct {
	// One item per destination. Times are minutes from midnight, the rest are durations in minutes.
	Arrivals   []int
	Departures []int
	Waits      []float64 // until a time window opens
	Service    []float64
	Late       []bool // arrives after the last time window has closed

	DistanceKm  float64
	TravelMin   float64
	ServiceMin  float64
	WaitMin     float64
	DurationMin float64
}

// pace is minutes per kilometre.
func (s Settings) pace() float64 {
	return 60 / averageKmh[s.TravelMode] * (1 + float64(s.TravelSlowdown)/100)
}

func (s Settings) serviceMin(stop Destination) float64 {
	seconds := stop.ServiceSeconds
	if s.ServiceOverrideSeconds > 0 && !stop.IsDepot {
		seconds = s.ServiceOverrideSeconds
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

func BuildSchedule(r Route) Schedule {
	s := Schedule{Arrivals: []int{}, Departures: []int{}, Waits: []float64{}, Service: []float64{}, Late: []bool{}}
	pace := r.Settings.pace()
	clock := float64(r.StartMinutes)
	drive := func(from, to Destination) {
		leg := distanceKm(from, to) * roadFactor
		s.DistanceKm += leg
		s.TravelMin += leg * pace
		clock += leg * pace
	}
	stops := r.Destinations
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
		service := r.Settings.serviceMin(stop)
		clock += service
		s.Service = append(s.Service, service)
		s.Departures = append(s.Departures, int(math.Round(clock)))
		s.ServiceMin += service
	}
	if r.Settings.RoundTrip && len(stops) > 1 {
		drive(stops[len(stops)-1], stops[0])
	}
	s.DurationMin = s.TravelMin + s.ServiceMin + s.WaitMin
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

func pathLength(path []Destination, end *Destination) float64 {
	total := 0.0
	for i := 1; i < len(path); i++ {
		total += distanceKm(path[i-1], path[i])
	}
	if end != nil {
		total += distanceKm(path[len(path)-1], *end)
	}
	return total
}

// Optimize is nearest neighbour followed by 2-opt over the stops that are not fixed yet.
func Optimize(stops []Destination, roundTrip, lockLast bool) []Destination {
	low := firstMovable(stops)
	high := movableEnd(stops, lockLast)
	if high-low < 2 {
		return stops
	}
	fixed := stops[:low]
	tail := stops[high:]
	rest := slices.Clone(stops[low:high])

	var end *Destination
	if len(tail) > 0 {
		end = &tail[0]
	} else if roundTrip {
		end = &stops[0]
	}
	path := []Destination{fixed[len(fixed)-1]}
	for len(rest) > 0 {
		from := path[len(path)-1]
		best := 0
		for i := 1; i < len(rest); i++ {
			if distanceKm(from, rest[i]) < distanceKm(from, rest[best]) {
				best = i
			}
		}
		path = append(path, rest[best])
		rest = slices.Delete(rest, best, best+1)
	}

	for improved := true; improved; {
		improved = false
		for i := 1; i < len(path)-1; i++ {
			for j := i + 1; j < len(path); j++ {
				candidate := slices.Clone(path)
				slices.Reverse(candidate[i : j+1])
				if pathLength(candidate, end)+1e-9 < pathLength(path, end) {
					path = candidate
					improved = true
				}
			}
		}
	}
	return slices.Concat(fixed, path[1:], tail)
}
