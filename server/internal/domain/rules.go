// What may be done to a route. Mirrors web/src/entities/route/model/rules.ts: the web asks to explain, the server enforces.
package domain

import (
	"slices"
	"strings"
)

// RuleError is a change that a rule forbids.
type RuleError string

func (e RuleError) Error() string { return string(e) }

// NotFoundError is a missing route or stop.
type NotFoundError string

func (e NotFoundError) Error() string { return string(e) }

const (
	ErrLocked     = RuleError("Route is locked")
	ErrVisited    = RuleError("Destinations with a visit status cannot be removed")
	ErrFixedOrder = RuleError("The start, reported stops and a locked last stop cannot be moved")
	ErrBadOrder   = RuleError("The order must list every destination once")
	ErrNoRoute    = NotFoundError("Route not found")
	ErrNoStop     = NotFoundError("Destination not found")
	ErrHasVisits  = RuleError("Some destinations already have a visit status")
)

// Assignment is an optional change of a field that may be empty:
// Set is false to keep the value, a nil Value clears it.
type Assignment struct {
	Set   bool
	Value *string
}

func (a Assignment) clears() bool { return a.Set && a.Value == nil }

func (a Assignment) apply(field **string) {
	if a.Set {
		*field = a.Value
	}
}

// Edit changes route parameters. Nil and unset fields stay as they are.
type Edit struct {
	Name         *string
	Date         *string
	StartMinutes *int
	Driver       Assignment
	Vehicle      Assignment
	Facility     Assignment
	Contract     Assignment
	Settings     *Settings
}

func (r *Route) Apply(e Edit) error {
	if r.Locked {
		return ErrLocked
	}
	if r.DispatchedAt != nil {
		if e.Driver.clears() {
			return RuleError("A dispatched route needs a user")
		}
		if e.Vehicle.clears() {
			return RuleError("A dispatched route needs a vehicle")
		}
	}
	if e.Name != nil {
		r.Name = strings.TrimSpace(*e.Name)
	}
	if e.Date != nil {
		r.Date = *e.Date
	}
	if e.StartMinutes != nil {
		r.StartMinutes = *e.StartMinutes
	}
	e.Driver.apply(&r.Driver)
	e.Vehicle.apply(&r.Vehicle)
	e.Facility.apply(&r.Facility)
	e.Contract.apply(&r.Contract)
	if e.Settings != nil {
		// Optimization runs when it is switched on, not on every save.
		reorder := e.Settings.AutoOptimize && !r.Settings.AutoOptimize
		r.Settings = *e.Settings
		if reorder {
			r.optimize()
		}
	}
	return nil
}

func (r *Route) Dispatch(today string) error {
	switch {
	case r.DispatchedAt != nil:
		return RuleError("Already dispatched")
	case r.Locked:
		return ErrLocked
	case r.Driver == nil:
		return RuleError("Assign a user first")
	case r.Vehicle == nil:
		return RuleError("Assign a vehicle first")
	}
	r.DispatchedAt = &today
	r.Locked = true
	return nil
}

// CancelDispatch is allowed on a locked route: it undoes the lock that dispatching set.
func (r *Route) CancelDispatch() {
	if r.DispatchedAt != nil {
		r.DispatchedAt = nil
		r.Locked = false
	}
}

// SetStatus is allowed on a locked route. Completed marks pending stops done, Planned clears every report.
func (r *Route) SetStatus(status string) {
	r.Status = status
	if status == Started || status == Paused {
		return
	}
	for i := range r.Destinations {
		switch d := &r.Destinations[i]; {
		case status == Planned || d.IsDepot:
			d.VisitStatus = Pending
		case !d.Reported():
			d.VisitStatus = Done
		}
	}
}

func (r Route) CheckRemovable() error {
	if r.Locked {
		return ErrLocked
	}
	return nil
}

// Copy is an unlocked, not dispatched duplicate without visit reports and notes.
func (r Route) Copy(id, createdAt string) Route {
	r.ID = id
	r.Name += " (Copy)"
	r.CreatedAt = createdAt
	r.DispatchedAt = nil
	r.Locked = false
	r.Destinations = slices.Clone(r.Destinations)
	r.SetStatus(Planned)
	for i := range r.Destinations {
		r.Destinations[i].Notes = []Note{}
	}
	return r
}

// StopEdit changes stop data. Position, order, visit status and notes are not editable here.
type StopEdit struct {
	Alias, Address, StopType                      *string
	ServiceSeconds, Priority                      *int
	TrackingNumber, OrderNo, InvoiceNo, Reference *string
	Revenue, Cost, Cube, Pieces, Weight           *float64
	TimeWindows                                   *[]TimeWindow
}

func set[T any](field *T, value *T) {
	if value != nil {
		*field = *value
	}
}

func (r *Route) indexOfStop(id int64) int {
	return slices.IndexFunc(r.Destinations, func(d Destination) bool { return d.ID == id })
}

func (r *Route) EditStop(id int64, e StopEdit) error {
	if r.Locked {
		return ErrLocked
	}
	i := r.indexOfStop(id)
	if i < 0 {
		return ErrNoStop
	}
	d := &r.Destinations[i]
	// Checked first: a refused edit changes nothing.
	if e.TimeWindows != nil {
		if d.IsDepot && len(*e.TimeWindows) > 0 {
			return RuleError("The start has no time windows")
		}
		if err := checkWindows(*e.TimeWindows); err != nil {
			return err
		}
	}
	set(&d.TimeWindows, e.TimeWindows)
	set(&d.Alias, e.Alias)
	set(&d.Address, e.Address)
	set(&d.StopType, e.StopType)
	set(&d.ServiceSeconds, e.ServiceSeconds)
	set(&d.Priority, e.Priority)
	set(&d.TrackingNumber, e.TrackingNumber)
	set(&d.OrderNo, e.OrderNo)
	set(&d.InvoiceNo, e.InvoiceNo)
	set(&d.ReferenceNo, e.Reference)
	set(&d.Revenue, e.Revenue)
	set(&d.Cost, e.Cost)
	set(&d.Cube, e.Cube)
	set(&d.Pieces, e.Pieces)
	set(&d.Weight, e.Weight)
	return nil
}

// AddStop puts the stop at the end (before a locked last one) and reorders if optimization is on.
func (r *Route) AddStop(d Destination) error {
	if r.Locked {
		return ErrLocked
	}
	r.Destinations = slices.Insert(r.Destinations, movableEnd(r.Destinations, r.Settings.LockLast), d)
	r.reopen()
	if r.Settings.AutoOptimize {
		r.optimize()
	}
	return nil
}

func (r *Route) RemoveStops(ids []int64) error {
	if r.Locked {
		return ErrLocked
	}
	for _, id := range ids {
		i := r.indexOfStop(id)
		switch {
		case i < 0:
			return ErrNoStop
		case r.Destinations[i].IsDepot:
			return RuleError("The start cannot be removed")
		case r.Destinations[i].Reported():
			return ErrVisited
		}
	}
	r.Destinations = slices.DeleteFunc(r.Destinations, func(d Destination) bool { return slices.Contains(ids, d.ID) })
	return nil
}

// OrderStops takes every stop id, start included, in the new order.
func (r *Route) OrderStops(ids []int64) error {
	if r.Locked {
		return ErrLocked
	}
	if len(ids) != len(r.Destinations) {
		return ErrBadOrder
	}
	next := make([]Destination, 0, len(ids))
	seen := map[int64]bool{}
	for _, id := range ids {
		i := r.indexOfStop(id)
		if i < 0 || seen[id] {
			return ErrBadOrder
		}
		seen[id] = true
		next = append(next, r.Destinations[i])
	}
	low := firstMovable(r.Destinations)
	high := movableEnd(r.Destinations, r.Settings.LockLast)
	for i := range next {
		if (i < low || i >= high) && next[i].ID != r.Destinations[i].ID {
			return ErrFixedOrder
		}
	}
	r.Destinations = next
	return nil
}

func (r *Route) optimize() {
	r.Destinations = OptimizeRoute(*r)
}

func (r *Route) Reoptimize() error {
	if r.Locked {
		return ErrLocked
	}
	r.optimize()
	return nil
}

// Reverse turns the stops around; the start and a locked last stop stay.
func (r *Route) Reverse() error {
	if r.Locked {
		return ErrLocked
	}
	if slices.ContainsFunc(r.Destinations, Destination.Reported) {
		return ErrHasVisits
	}
	if end := movableEnd(r.Destinations, r.Settings.LockLast); end > 1 {
		next := slices.Clone(r.Destinations)
		slices.Reverse(next[1:end])
		r.Destinations = next
	}
	return nil
}

// DuplicateStop puts an unvisited copy next to the original, without moving fixed stops.
func (r *Route) DuplicateStop(id, newID int64) error {
	if r.Locked {
		return ErrLocked
	}
	i := r.indexOfStop(id)
	switch {
	case i < 0:
		return ErrNoStop
	case r.Destinations[i].IsDepot:
		return RuleError("The start cannot be duplicated")
	}
	copied := r.Destinations[i]
	copied.ID, copied.VisitStatus, copied.Notes = newID, Pending, []Note{}
	at := min(max(i+1, firstMovable(r.Destinations)), movableEnd(r.Destinations, r.Settings.LockLast))
	r.Destinations = slices.Insert(slices.Clone(r.Destinations), at, copied)
	r.reopen()
	return nil
}

// MakeStart makes a stop the start; the old start becomes the first stop. Not once driving has begun.
func (r *Route) MakeStart(id int64) error {
	if r.Locked {
		return ErrLocked
	}
	i := r.indexOfStop(id)
	switch {
	case i < 0:
		return ErrNoStop
	case r.Destinations[i].IsDepot:
		return RuleError("Already the start")
	case len(r.Destinations[i].TimeWindows) > 0:
		return RuleError("A destination with time windows cannot be the start")
	case slices.ContainsFunc(r.Destinations, Destination.Reported):
		return ErrHasVisits
	}
	next := slices.Clone(r.Destinations)
	start, old := next[i], next[0]
	start.IsDepot, old.IsDepot = true, false
	// The generic name belongs to the position, not to the place.
	if old.Alias == "Start" {
		start.Alias, old.Alias = old.Alias, start.Alias
	}
	// Nobody is served at the start; the old one becomes a customer again.
	start.ServiceSeconds, old.ServiceSeconds = old.ServiceSeconds, start.ServiceSeconds
	next = slices.Delete(next, i, i+1)
	next[0] = old
	r.Destinations = slices.Insert(next, 0, start)
	return nil
}

// MoveStopTo takes an unvisited stop away and adds it to another route.
func (r *Route) MoveStopTo(id int64, target *Route) error {
	if r.ID == target.ID {
		return RuleError("The destination is already on this route")
	}
	i := r.indexOfStop(id)
	if i < 0 {
		return ErrNoStop
	}
	stop := r.Destinations[i]
	// Checked first: a refused move must leave both routes as they were.
	if target.Locked {
		return ErrLocked
	}
	if err := r.RemoveStops([]int64{id}); err != nil {
		return err
	}
	return target.AddStop(stop)
}
