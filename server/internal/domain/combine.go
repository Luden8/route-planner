// Operations that involve a stop or a route from outside: merging, inserting where it is cheapest.
package domain

import "slices"

// Merge moves every stop of the other routes into the first one.
func Merge(routes []Route) (Route, error) {
	if len(routes) < 2 {
		return Route{}, RuleError("Choose at least two routes")
	}
	for _, r := range routes {
		switch {
		case r.Locked:
			return Route{}, ErrLocked
		case slices.ContainsFunc(r.Destinations, Destination.Reported):
			return Route{}, ErrHasVisits
		}
	}
	out := routes[0]
	out.Destinations = slices.Clone(out.Destinations)
	out.Roads = slices.Clone(out.Roads)
	for _, r := range routes[1:] {
		out.Destinations = slices.Insert(out.Destinations, movableEnd(out.Destinations, out.Settings.LockLast), r.Destinations[1:]...)
		out.Roads = append(out.Roads, r.Roads...)
	}
	out.reopen()
	if out.Settings.AutoOptimize {
		out.optimize()
	}
	return out, nil
}

// Unlink stops the route from being reordered on its own.
func (r *Route) Unlink() error {
	if r.Locked {
		return ErrLocked
	}
	r.Settings.AutoOptimize = false
	return nil
}

// InsertStop puts the stop right after another one and leaves the order as it is.
func (r *Route) InsertStop(d Destination, after int64) error {
	if r.Locked {
		return ErrLocked
	}
	i := r.indexOfStop(after)
	if i < 0 {
		return ErrNoStop
	}
	if at := i + 1; at < firstMovable(r.Destinations) || at > movableEnd(r.Destinations, r.Settings.LockLast) {
		return ErrFixedOrder
	}
	r.Destinations = slices.Insert(slices.Clone(r.Destinations), i+1, d)
	r.reopen()
	return nil
}

// Insertion is the best place for a new stop on a route and what it costs there.
type Insertion struct {
	RouteID  string
	After    int64
	ExtraKm  float64
	ExtraMin float64
	// Late is how many more stops would be reached after their windows.
	Late int
}

// Cheaper ranks insertions: nobody new is late first, then the least added time.
func (a Insertion) Cheaper(b Insertion) bool {
	if a.Late != b.Late {
		return a.Late < b.Late
	}
	return a.ExtraMin < b.ExtraMin
}

func lateStops(s Schedule) (n int) {
	for _, late := range s.Late {
		if late {
			n++
		}
	}
	return n
}

// BestInsertion tries every place the stop could take. It is false when the route takes none.
func (r Route) BestInsertion(d Destination) (best Insertion, ok bool) {
	if r.Locked || r.Status == Completed {
		return Insertion{}, false
	}
	base := BuildSchedule(r)
	for at := firstMovable(r.Destinations); at <= movableEnd(r.Destinations, r.Settings.LockLast); at++ {
		candidate := r
		candidate.Destinations = slices.Insert(slices.Clone(r.Destinations), at, d)
		s := BuildSchedule(candidate)
		found := Insertion{
			RouteID: r.ID, After: r.Destinations[at-1].ID,
			ExtraKm: s.DistanceKm - base.DistanceKm, ExtraMin: s.DurationMin - base.DurationMin,
			Late: lateStops(s) - lateStops(base),
		}
		if !ok || found.Cheaper(best) {
			best, ok = found, true
		}
	}
	return best, ok
}
