// Operations that involve a stop or a route from outside: merging, inserting where it is cheapest.
package domain

import "slices"

// Merge makes one new route out of several, which stay as they are. The start, the date, the
// assignments and the settings are those of the first; visits and notes are not carried over.
func Merge(routes []Route, id, name, createdAt string) (Route, error) {
	if len(routes) < 2 {
		return Route{}, RuleError("Choose at least two routes")
	}
	for _, r := range routes {
		if r.Locked {
			return Route{}, ErrLocked
		}
	}
	out := routes[0].Copy(id, createdAt)
	out.Name = name
	for _, r := range routes[1:] {
		others := r.Copy(r.ID, createdAt).Destinations[1:]
		out.Destinations = slices.Insert(out.Destinations, movableEnd(out.Destinations, out.Settings.LockLast), others...)
	}
	return out, nil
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
