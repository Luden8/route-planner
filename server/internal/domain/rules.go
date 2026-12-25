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
	Customer     Assignment
	Crew         Assignment
	Equipment    *[]string
	// Custom sets the named fields and leaves the others; an empty value removes one.
	Custom   []Field
	Breaks   *[]Break
	Settings *Settings
}

// onlyRelations tells whether the edit changes nothing but what a lock leaves open: who the
// route is for and where it belongs.
func (e Edit) onlyRelations() bool {
	return (e.Facility.Set || e.Contract.Set || e.Customer.Set) &&
		e.Name == nil && e.Date == nil && e.StartMinutes == nil && e.Settings == nil &&
		!e.Driver.Set && !e.Vehicle.Set && !e.Crew.Set &&
		e.Equipment == nil && len(e.Custom) == 0 && e.Breaks == nil
}

func (r *Route) Apply(e Edit) error {
	if r.Locked && !e.onlyRelations() {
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
	// Checked first: a refused edit changes nothing.
	if e.Settings != nil {
		if err := e.Settings.checkStart(); err != nil {
			return err
		}
	}
	custom, err := mergeFields(r.Custom, e.Custom)
	if err != nil {
		return err
	}
	if e.Breaks != nil {
		if err := checkBreaks(*e.Breaks); err != nil {
			return err
		}
		r.Breaks = append([]Break{}, *e.Breaks...)
	}
	r.Custom = custom
	set(&r.Equipment, e.Equipment)
	e.Customer.apply(&r.Customer)
	e.Crew.apply(&r.Crew)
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

// Dispatch sends the route to its driver. It neither needs nor changes the lock.
func (r *Route) Dispatch(today string) error {
	switch {
	case r.Recurrence != nil:
		return RuleError("A route template cannot be dispatched")
	case r.DispatchedAt != nil:
		return RuleError("Already dispatched")
	case r.Driver == nil:
		return RuleError("Assign a user first")
	case r.Vehicle == nil:
		return RuleError("Assign a vehicle first")
	}
	r.DispatchedAt = &today
	return nil
}

func (r *Route) CancelDispatch() { r.DispatchedAt = nil }

// SetStatus is allowed on a locked route. Completed marks pending stops done, Planned clears every report.
func (r *Route) SetStatus(status string) {
	r.Status = status
	if status == Started || status == Paused {
		return
	}
	for i := range r.Destinations {
		switch d := &r.Destinations[i]; {
		case status == Planned || d.IsDepot:
			d.VisitStatus, d.ArrivedAt, d.DepartedAt, d.OutOfSequence = Pending, nil, nil, false
		case !d.Reported():
			d.VisitStatus = Done
		}
	}
}

// CheckUnlocked refuses what a lock forbids and no rule of its own covers.
func (r Route) CheckUnlocked() error {
	if r.Locked {
		return ErrLocked
	}
	return nil
}

// Copy is an unlocked, not dispatched duplicate without visit reports, notes and proofs.
func (r Route) Copy(id, createdAt string) Route {
	r.ID = id
	r.Name += " (Duplicate)"
	r.CreatedAt = createdAt
	r.DispatchedAt = nil
	r.Locked = false
	r.Destinations = slices.Clone(r.Destinations)
	// The legs name the stops of the original, which the copy does not share.
	r.Roads = nil
	r.Share, r.Events, r.Messages, r.Alerts, r.AdherenceAlertAt, r.Notifications = "", nil, nil, nil, "", nil
	if r.Recurrence != nil {
		again := *r.Recurrence
		again.Rules, again.Exceptions, again.Generated = slices.Clone(again.Rules), slices.Clone(again.Exceptions), nil
		r.Recurrence = &again
	}
	r.SetStatus(Planned)
	for i := range r.Destinations {
		r.Destinations[i].Notes = []Note{}
		r.Destinations[i].Proofs = []Proof{}
		r.Destinations[i].Rating = nil
	}
	return r
}

// Public is what the holder of a link may see: where and when, not who pays, whom to call
// or what was noted. Fields are listed, so that a new one stays private until added here.
func (r Route) Public() Route {
	out := Route{
		ID: r.ID, Name: r.Name, Date: r.Date, StartMinutes: r.StartMinutes, Status: r.Status,
		Settings: r.Settings, Roads: r.Roads, Breaks: r.Breaks, Equipment: []string{}, Custom: []Field{},
	}
	for _, d := range r.Destinations {
		out.Destinations = append(out.Destinations, Destination{
			ID: d.ID, Alias: d.Alias, Address: d.Address, IsDepot: d.IsDepot, Lat: d.Lat, Lng: d.Lng,
			StopType: d.StopType, VisitStatus: d.VisitStatus, TimeWindows: d.TimeWindows,
			ServiceSeconds: d.ServiceSeconds, Notes: []Note{}, Custom: []Field{}, Proofs: []Proof{},
		})
	}
	return out
}

// StopEdit changes stop data. Position, order, visit status and notes are not editable here.
type StopEdit struct {
	Alias, Address, StopType                      *string
	ServiceSeconds, Priority                      *int
	TrackingNumber, OrderNo, InvoiceNo, Reference *string
	Pair                                          *string
	Skills                                        *[]string
	Revenue, Cost, Cube, Pieces, Weight           *float64
	TimeWindows                                   *[]TimeWindow
	ServiceType, ServiceCode                      *string
	CustomerName, Phone, Email                    *string
	Custom                                        []Field
	Lat, Lng                                      *float64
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
	var skills []string
	if e.Skills != nil {
		var err error
		if skills, err = CleanSkills(*e.Skills); err != nil {
			return err
		}
	}
	custom, err := mergeFields(d.Custom, e.Custom)
	if err != nil {
		return err
	}
	moved := (e.Lat != nil && *e.Lat != d.Lat) || (e.Lng != nil && *e.Lng != d.Lng)
	if moved && d.Reported() {
		return RuleError("A reported destination cannot be relocated")
	}
	if moved {
		set(&d.Lat, e.Lat)
		set(&d.Lng, e.Lng)
		// The known roads lead to the old place.
		r.Roads = slices.DeleteFunc(slices.Clone(r.Roads), func(leg Leg) bool { return leg.From == id || leg.To == id })
	}
	d.Custom = custom
	set(&d.ServiceType, e.ServiceType)
	set(&d.ServiceCode, e.ServiceCode)
	set(&d.CustomerName, e.CustomerName)
	set(&d.Phone, e.Phone)
	set(&d.Email, e.Email)
	set(&d.TimeWindows, e.TimeWindows)
	set(&d.Alias, e.Alias)
	set(&d.Address, e.Address)
	set(&d.StopType, e.StopType)
	set(&d.ServiceSeconds, e.ServiceSeconds)
	set(&d.Priority, e.Priority)
	if e.Skills != nil {
		d.Skills = skills
	}
	if e.Pair != nil {
		trimmed := strings.TrimSpace(*e.Pair)
		set(&d.Pair, &trimmed)
	}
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
		case len(r.Destinations[i].Proofs) > 0:
			return ErrProven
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

func (r *Route) Reoptimize() error {
	_, err := r.ReoptimizeAvoiding(nil)
	return err
}

// ReoptimizeAvoiding reorders the stops. First the stops in the avoidance zones the route has
// switched on are taken out and returned; the start and a stop that has been reported stay.
func (r *Route) ReoptimizeAvoiding(zones []Territory) (excluded []Destination, err error) {
	if r.Locked {
		return nil, ErrLocked
	}
	excluded = r.keepOutOf(zones)
	r.optimize()
	return excluded, nil
}

// keepOutOf takes out the stops that lie in one of the zones the route avoids.
func (r *Route) keepOutOf(zones []Territory) (out []Destination) {
	var avoided []Shape
	for _, z := range zones {
		if z.Avoid && slices.Contains(r.Settings.AvoidZones, z.ID) {
			avoided = append(avoided, z.Shape)
		}
	}
	if len(avoided) == 0 {
		return nil
	}
	kept := make([]Destination, 0, len(r.Destinations))
	for i, d := range r.Destinations {
		at := Point{Lat: d.Lat, Lng: d.Lng}
		if i > 0 && !d.IsDepot && !d.Reported() && slices.ContainsFunc(avoided, func(s Shape) bool { return s.Contains(at) }) {
			out = append(out, d)
			continue
		}
		kept = append(kept, d)
	}
	r.Destinations = kept
	return out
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

// ReverseEntire turns the whole route around, the start with it: the last stop becomes the start
// and the old start the last stop. A round trip ends where it starts, so it is the usual Reverse.
func (r *Route) ReverseEntire() error {
	if r.Settings.RoundTrip || len(r.Destinations) < 2 {
		return r.Reverse()
	}
	if r.Locked {
		return ErrLocked
	}
	if r.Settings.LockLast {
		return RuleError("The last destination is locked: unlock it to turn the whole route around")
	}
	last := r.Destinations[len(r.Destinations)-1]
	if err := r.MakeStart(last.ID); err != nil {
		return err
	}
	slices.Reverse(r.Destinations[1:])
	return nil
}

// DuplicateStop puts a copy with all the data but the visit next to the original, without
// moving fixed stops.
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
	copied.ID, copied.VisitStatus, copied.Notes = newID, Pending, append([]Note{}, copied.Notes...)
	copied.ArrivedAt, copied.DepartedAt, copied.Proofs, copied.OutOfSequence = nil, nil, []Proof{}, false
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

// MoveStopTo takes an unvisited stop away and adds it to another route: right after the given
// destination, or where AddStop puts it.
func (r *Route) MoveStopTo(id int64, target *Route, after *int64) error {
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
	// Both are checked before either route changes.
	taken := *target
	taken.Destinations = slices.Clone(target.Destinations)
	var err error
	if after != nil {
		err = taken.InsertStop(stop, *after)
	} else {
		err = taken.AddStop(stop)
	}
	if err != nil {
		return err
	}
	if err := r.RemoveStops([]int64{id}); err != nil {
		return err
	}
	*target = taken
	return nil
}
