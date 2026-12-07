package demo

import (
	"cmp"
	"slices"

	"routeplanner/internal/domain"
)

// Move is one thing a driver's device reports: a position, or the end of a visit.
type Move struct {
	Second int // from midnight of the route date
	Fix    *domain.Fix
	// Stop is the destination left, with when it was reached and left; 0 for a position.
	Stop              int64
	Arrived, Departed int
}

// Day is what the rest of a route's day looks like to its driver: from where the reports
// end, every destination still pending, visited as planned. line is the path on the map.
func Day(r domain.Route, line []domain.Point) []Move {
	plan := domain.BuildSchedule(r)
	done := 0 // the last destination already reported
	ahead := r
	ahead.Destinations = slices.Clone(r.Destinations)
	var moves []Move
	for i, d := range r.Destinations {
		if d.Reported() {
			done = i
		}
		if d.IsDepot || d.Reported() {
			continue
		}
		ahead.Destinations[i].VisitStatus = domain.Done
		arrived := min(plan.Arrivals[i]+int(plan.Waits[i]), 24*60-1)
		departed := min(arrived+int(plan.Service[i]+0.5), 24*60-1)
		moves = append(moves, Move{Second: departed * 60, Stop: d.ID, Arrived: arrived, Departed: departed})
	}
	from := 0
	if done > 0 {
		from = plan.Departures[done] * 60
	}
	for _, fix := range Track(ahead, line) {
		if fix.Second >= from {
			moves = append(moves, Move{Second: fix.Second, Fix: &fix})
		}
	}
	slices.SortStableFunc(moves, func(a, b Move) int { return cmp.Compare(a.Second, b.Second) })
	return moves
}
