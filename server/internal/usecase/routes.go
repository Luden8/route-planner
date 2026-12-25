// Package usecase holds what the application can do. It depends on the domain only;
// storage and time come in through the ports below.
package usecase

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"routeplanner/internal/domain"
)

// Repository is the storage port.
type Repository interface {
	// List returns all routes, newest first.
	List(ctx context.Context) ([]domain.Route, error)
	// Templates returns the route templates, newest first; List leaves them out.
	Templates(ctx context.Context) ([]domain.Route, error)
	// Get returns domain.ErrNoRoute for an unknown id.
	Get(ctx context.Context, id string) (domain.Route, error)
	// Shared returns the route with that public link, or domain.ErrNoRoute.
	Shared(ctx context.Context, token string) (domain.Route, error)
	// Tracked returns the newest route that has a stop with that tracking number, or domain.ErrNoTracked.
	Tracked(ctx context.Context, number string) (domain.Route, error)
	// Track gives the reported positions of a route, oldest first.
	Track(ctx context.Context, id string) ([]domain.Fix, error)
	// AddTrack keeps more positions of an existing route; they go when it is removed.
	AddTrack(ctx context.Context, id string, fixes []domain.Fix, received time.Time) error
	// OnTheRoad returns the started and paused routes dated since that day or later.
	OnTheRoad(ctx context.Context, since string) ([]domain.Route, error)
	// LastPositions gives the latest position of those of the routes that have any.
	LastPositions(ctx context.Context, ids []string) (map[string]domain.Position, error)
	// Picture gives the content of a proof of that route, or domain.ErrNoProof.
	Picture(ctx context.Context, routeID string, id int64) (domain.Picture, error)
	// Contacts is the address book, oldest first.
	Contacts(ctx context.Context) ([]domain.Contact, error)
	// Orders is every order, oldest first.
	Orders(ctx context.Context) ([]domain.Order, error)
	// Territories is every territory, oldest first.
	Territories(ctx context.Context) ([]domain.Territory, error)
	// Directory gives the lists, empty ones if none were saved.
	Directory(ctx context.Context) (domain.Directory, error)
	// Atomic saves everything fn does, or nothing if it fails.
	Atomic(ctx context.Context, fn func(Tx) error) error
}

type Tx interface {
	// ForUpdate reads a route and keeps others from changing it until the transaction ends.
	ForUpdate(id string) (domain.Route, error)
	Insert(domain.Route) error
	// MadeFrom reads the routes made from a template and keeps others from changing them.
	MadeFrom(templateID string) ([]domain.Route, error)
	Save(domain.Route) error
	Delete(id string) error
	NewRouteID() (string, error)
	NewStopID() (int64, error)
	NewPictureID() (int64, error)
	// SavePicture keeps a picture of an existing route; it goes when the route is removed.
	SavePicture(routeID string, id int64, picture domain.Picture) error
	DeletePicture(id int64) error
	NewContactID() (int64, error)
	AddContact(domain.Contact) error
	// UpdateContact returns domain.ErrNoContact for an unknown id.
	UpdateContact(domain.Contact) error
	// RemoveContacts ignores ids that are not there.
	RemoveContacts(ids []int64) error
	NewOrderID() (int64, error)
	AddOrder(domain.Order) error
	// OrderForUpdate returns domain.ErrNoTracked for an unknown id.
	OrderForUpdate(id int64) (domain.Order, error)
	// UpdateOrder returns domain.ErrNoTracked for an unknown id.
	UpdateOrder(domain.Order) error
	// RemoveOrders ignores ids that are not there.
	RemoveOrders(ids []int64) error
	Territories() ([]domain.Territory, error)
	NewTerritoryID() (int64, error)
	AddTerritory(domain.Territory) error
	// UpdateTerritory returns domain.ErrNoTerritory for an unknown id.
	UpdateTerritory(domain.Territory) error
	// RemoveTerritories ignores ids that are not there.
	RemoveTerritories(ids []int64) error
	Empty() (bool, error)
	// Directory reads without a lock, for what only needs to look.
	Directory() (domain.Directory, error)
	DirectoryForUpdate() (domain.Directory, error)
	SaveDirectory(domain.Directory) error
	// ReserveIDs makes new ids start after the given ones.
	ReserveIDs(routes int, lastStop int64) error
}

type Routes struct {
	repo Repository
	now  func() time.Time
	// depot is the start of new routes until the team chooses its own.
	depot domain.Destination
	// router may be nil: distances are then estimated.
	router Router
	// geocoder may be nil: addresses are then not searched.
	geocoder Geocoder
	// solver may be nil: destinations are then not shared between drivers.
	solver Solver
}

// Services are the outside help the application can do without.
type Services struct {
	Router   Router
	Geocoder Geocoder
	Solver   Solver
}

func NewRoutes(repo Repository, now func() time.Time, depot domain.Destination, services Services) *Routes {
	return &Routes{repo, now, depot, services.Router, services.Geocoder, services.Solver}
}

func (u *Routes) today() string     { return u.now().Format(time.DateOnly) }
func (u *Routes) timestamp() string { return u.now().UTC().Format(time.RFC3339) }

func (u *Routes) List(ctx context.Context) ([]domain.Route, error) { return u.repo.List(ctx) }

func (u *Routes) Get(ctx context.Context, id string) (domain.Route, error) {
	return u.repo.Get(ctx, id)
}

func (u *Routes) Schedule(ctx context.Context, id string) (domain.Schedule, error) {
	r, err := u.repo.Get(ctx, id)
	if err != nil {
		return domain.Schedule{}, err
	}
	return domain.BuildSchedule(r), nil
}

type NewRoute struct {
	Name         string
	Date         string
	StartMinutes int
	// Stops are the destinations it starts with.
	Stops []domain.Arrival
	// KeepOrder leaves them as given, and turns automatic optimization off so that they stay so.
	KeepOrder bool
	// Profile is the name of the profile whose settings the route starts with; empty for the usual ones.
	Profile string
}

// blank is a route with nothing but its start, which still needs ids and a name.
func (u *Routes) blank(start domain.Destination, date string, startMinutes int) domain.Route {
	return domain.Route{
		Date: date, StartMinutes: startMinutes, CreatedAt: u.timestamp(), Status: domain.Planned,
		Settings: domain.DefaultSettings(), Destinations: []domain.Destination{start},
		Equipment: []string{}, Custom: []domain.Field{}, Breaks: []domain.Break{},
	}
}

func (u *Routes) Create(ctx context.Context, in NewRoute) (route domain.Route, err error) {
	directory, err := u.repo.Directory(ctx)
	if err != nil {
		return route, err
	}
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		id, err := tx.NewRouteID()
		if err != nil {
			return err
		}
		depot := u.start(directory)
		if depot.ID, err = tx.NewStopID(); err != nil {
			return err
		}
		route = u.blank(depot, in.Date, in.StartMinutes)
		route.ID, route.Name, route.Destinations[0] = id, strings.TrimSpace(in.Name), depot
		if in.Profile != "" {
			profile, ok := directory.FindProfile(in.Profile)
			if !ok {
				return domain.ErrNoEntry
			}
			profile.Start(&route, route.Name)
		}
		route.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: "Route created"}}
		route.Settings.AutoOptimize = route.Settings.AutoOptimize && !in.KeepOrder
		if len(in.Stops) > 0 {
			if err := u.arrive(ctx, tx, &route, in.Stops); err != nil {
				return err
			}
			u.settle(ctx, &route)
			route.Events = append(route.Events, domain.Event{At: u.timestamp(), Kind: "stops", Text: fmt.Sprintf("%d destinations imported", len(in.Stops))})
		}
		return tx.Insert(route)
	})
	return route, err
}

// snapshot is the route as it was, safe from rules that change stops in place.
func snapshot(r domain.Route) domain.Route {
	r.Destinations = slices.Clone(r.Destinations)
	return r
}

// save completes the roads of a changed route, writes down what changed and stores it.
func (u *Routes) save(ctx context.Context, tx Tx, before domain.Route, r *domain.Route) error {
	u.settle(ctx, r)
	// A template that changed in what is driven passes it on to the routes that are still to be driven.
	passes := r.Recurrence != nil && !r.SameWork(before)
	// The team's messages are looked up only for the changes that call for one.
	if r.HasNotifications(before) {
		if directory, err := tx.Directory(); err == nil {
			r.Notify(before, directory.Notifications, directory.TrackingPage.BaseURL, u.now())
		}
	}
	r.Record(before, u.timestamp(), actor(ctx))
	if err := tx.Save(*r); err != nil {
		return err
	}
	if passes {
		return u.followTemplate(ctx, tx, *r)
	}
	return nil
}

// change loads a route, lets a domain rule modify it and saves it.
func (u *Routes) change(ctx context.Context, id string, fn func(Tx, *domain.Route) error) (route domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		if route, err = tx.ForUpdate(id); err != nil {
			return err
		}
		before := snapshot(route)
		if err := fn(tx, &route); err != nil {
			return err
		}
		return u.save(ctx, tx, before, &route)
	})
	return route, err
}

func (u *Routes) Update(ctx context.Context, id string, e domain.Edit) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error {
		// New settings may switch optimization on, which compares all the roads.
		if e.Settings != nil {
			u.survey(ctx, r)
		}
		return r.Apply(e)
	})
}

func (u *Routes) Dispatch(ctx context.Context, id string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.Dispatch(u.today()) })
}

func (u *Routes) CancelDispatch(ctx context.Context, id string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { r.CancelDispatch(); return nil })
}

func (u *Routes) SetLock(ctx context.Context, id string, locked bool) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { r.Locked = locked; return nil })
}

func (u *Routes) SetStatus(ctx context.Context, id, status string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error {
		if r.Recurrence != nil {
			return domain.RuleError("A route template is not driven")
		}
		r.SetStatus(status)
		return nil
	})
}

// Optimize reorders a route. The stops it has to leave out, being in its avoidance zones, go to a
// route of their own, which comes second in the answer.
func (u *Routes) Optimize(ctx context.Context, id string) (changed []domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		r, err := tx.ForUpdate(id)
		if err != nil {
			return err
		}
		before := snapshot(r)
		unrouted, err := u.reoptimize(ctx, tx, &r)
		if err != nil {
			return err
		}
		if err := u.save(ctx, tx, before, &r); err != nil {
			return err
		}
		changed = []domain.Route{r}
		if unrouted != nil {
			changed = append(changed, *unrouted)
		}
		return nil
	})
	return changed, err
}

// reoptimize is Reoptimize for a route held in a transaction, with its avoidance zones. What they
// take out of the route is put in a new one, the unrouted route, when there is anything.
func (u *Routes) reoptimize(ctx context.Context, tx Tx, r *domain.Route) (*domain.Route, error) {
	var zones []domain.Territory
	if len(r.Settings.AvoidZones) > 0 {
		var err error
		if zones, err = tx.Territories(); err != nil {
			return nil, err
		}
	}
	u.survey(ctx, r)
	excluded, err := r.ReoptimizeAvoiding(zones)
	if err != nil || len(excluded) == 0 {
		return nil, err
	}
	id, err := tx.NewRouteID()
	if err != nil {
		return nil, err
	}
	depot := r.Destinations[0]
	if depot.ID, err = tx.NewStopID(); err != nil {
		return nil, err
	}
	out := u.blank(depot, r.Date, r.StartMinutes)
	out.ID, out.Name = id, r.Name+" Unrouted"
	out.Settings.AutoOptimize, out.Settings.RoundTrip = false, r.Settings.RoundTrip
	out.Destinations = append(out.Destinations, excluded...)
	out.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: fmt.Sprintf("%d destinations in avoidance zones, left out of %s", len(excluded), r.Name)}}
	u.settle(ctx, &out)
	return &out, tx.Insert(out)
}

type NewStop struct {
	Alias   string
	Address string
	Lat     float64
	Lng     float64
	// After puts the stop right after this one and leaves the order alone.
	After *int64
	// ContactID and Details are of a stop made from an address book contact.
	ContactID int64
	Details   domain.StopEdit
	// OrderID is of a stop made from an order, which brings its details too.
	OrderID int64
}

func (u *Routes) AddStop(ctx context.Context, id string, in NewStop) (domain.Route, error) {
	return u.change(ctx, id, func(tx Tx, r *domain.Route) error {
		stop := domain.NewDestination(0, strings.TrimSpace(in.Alias), strings.TrimSpace(in.Address), in.Lat, in.Lng)
		stop.ContactID, stop.OrderID = in.ContactID, in.OrderID
		// A time window has to be there before the order is worked out.
		if (in.ContactID != 0 || in.OrderID != 0) && in.After == nil {
			return u.arrive(ctx, tx, r, []domain.Arrival{{Stop: stop, Details: in.Details}})
		}
		stopID, err := tx.NewStopID()
		if err != nil {
			return err
		}
		stop.ID = stopID
		if in.After != nil {
			if err := r.InsertStop(stop, *in.After); err != nil {
				return err
			}
			// The point comes with the stop; editing it here would count as relocating.
			details := in.Details
			details.Alias, details.Address, details.Lat, details.Lng = nil, nil, nil, nil
			return r.EditStop(stopID, details)
		}
		if r.Settings.AutoOptimize {
			u.survey(ctx, r, stop)
		}
		return r.AddStop(stop)
	})
}

func (u *Routes) EditStop(ctx context.Context, id string, stopID int64, e domain.StopEdit) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.EditStop(stopID, e) })
}

func (u *Routes) OrderStops(ctx context.Context, id string, stopIDs []int64) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.OrderStops(stopIDs) })
}

func (u *Routes) RemoveStops(ctx context.Context, id string, stopIDs []int64) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.RemoveStops(stopIDs) })
}

func (u *Routes) DuplicateStop(ctx context.Context, id string, stopID int64) (domain.Route, error) {
	return u.change(ctx, id, func(tx Tx, r *domain.Route) error {
		newID, err := tx.NewStopID()
		if err != nil {
			return err
		}
		return r.DuplicateStop(stopID, newID)
	})
}

func (u *Routes) MakeStart(ctx context.Context, id string, stopID int64) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.MakeStart(stopID) })
}

// ApplyServiceRules gives the stops of a route the service time that the rules work out for them.
func (u *Routes) ApplyServiceRules(ctx context.Context, id string) (domain.Route, error) {
	directory, err := u.repo.Directory(ctx)
	if err != nil {
		return domain.Route{}, err
	}
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error {
		_, err := r.ApplyServiceRules(directory)
		return err
	})
}

func (u *Routes) ReverseEntire(ctx context.Context, id string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.ReverseEntire() })
}

func (u *Routes) SetVisitStatus(ctx context.Context, id string, stopID int64, report domain.Report) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.SetVisitStatus(stopID, report) })
}

func (u *Routes) AddNote(ctx context.Context, id string, stopID int64, text string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.AddNote(stopID, text, u.timestamp()) })
}

func (u *Routes) RemoveNote(ctx context.Context, id string, stopID, noteID int64) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.RemoveNote(stopID, noteID) })
}

// MoveStop returns the source and the target route after the move.
func (u *Routes) MoveStop(ctx context.Context, id string, stopID int64, targetID string, after *int64) (changed []domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		// Lock both in a fixed order, so that two opposite moves cannot block each other.
		locked := map[string]domain.Route{}
		for _, key := range []string{min(id, targetID), max(id, targetID)} {
			r, err := tx.ForUpdate(key)
			if err != nil {
				return err
			}
			locked[key] = r
		}
		source, target := locked[id], locked[targetID]
		beforeSource, beforeTarget := snapshot(source), snapshot(target)
		if target.Settings.AutoOptimize || after != nil {
			for _, d := range source.Destinations {
				if d.ID == stopID {
					u.survey(ctx, &target, d)
				}
			}
		}
		if err := source.MoveStopTo(stopID, &target, after); err != nil {
			return err
		}
		if err := u.save(ctx, tx, beforeSource, &source); err != nil {
			return err
		}
		if err := u.save(ctx, tx, beforeTarget, &target); err != nil {
			return err
		}
		changed = []domain.Route{source, target}
		return nil
	})
	return changed, err
}

func (u *Routes) remove(tx Tx, id string) error {
	r, err := tx.ForUpdate(id)
	if err != nil {
		return err
	}
	if err := r.CheckUnlocked(); err != nil {
		return err
	}
	return tx.Delete(id)
}

func (u *Routes) Delete(ctx context.Context, id string) error {
	return u.repo.Atomic(ctx, func(tx Tx) error { return u.remove(tx, id) })
}

func (u *Routes) duplicate(ctx context.Context, tx Tx, id string) (domain.Route, error) {
	source, err := tx.ForUpdate(id)
	if err != nil {
		return domain.Route{}, err
	}
	newID, err := tx.NewRouteID()
	if err != nil {
		return domain.Route{}, err
	}
	copied := source.Copy(newID, u.timestamp())
	// Stops get ids of their own, so that one can later be moved back to the original.
	for i := range copied.Destinations {
		if copied.Destinations[i].ID, err = tx.NewStopID(); err != nil {
			return domain.Route{}, err
		}
	}
	u.settle(ctx, &copied)
	copied.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: "Copied from " + source.Name}}
	return copied, tx.Insert(copied)
}

func (u *Routes) Duplicate(ctx context.Context, id string) (route domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		route, err = u.duplicate(ctx, tx, id)
		return err
	})
	return route, err
}

type BulkAction string

const (
	BulkUpdate    BulkAction = "update"
	BulkDispatch  BulkAction = "dispatch"
	BulkDuplicate BulkAction = "duplicate"
	BulkRemove    BulkAction = "remove"
	BulkOptimize  BulkAction = "optimize"
	BulkReverse   BulkAction = "reverse"
	BulkMerge     BulkAction = "merge"
	BulkRefresh   BulkAction = "refresh"
)

type Skipped struct{ ID, Reason string }

type BulkResult struct {
	Routes  []domain.Route // changed or created
	Removed []string
	Skipped []Skipped
}

// Bulk applies one action to many routes. A route protected by a rule, or already gone,
// is reported as skipped; any other failure cancels the whole action. Merging is all or nothing.
func (u *Routes) Bulk(ctx context.Context, action BulkAction, ids []string, edit domain.Edit) (result BulkResult, err error) {
	if action == BulkMerge {
		return u.merge(ctx, ids)
	}
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		result = BulkResult{}
		for _, id := range ids {
			err := u.bulkOne(ctx, tx, action, id, edit, &result)
			var rule domain.RuleError
			var missing domain.NotFoundError
			switch {
			case errors.As(err, &rule), errors.As(err, &missing):
				result.Skipped = append(result.Skipped, Skipped{id, err.Error()})
			case err != nil:
				return err
			}
		}
		return nil
	})
	return result, err
}

func (u *Routes) bulkOne(ctx context.Context, tx Tx, action BulkAction, id string, edit domain.Edit, result *BulkResult) error {
	switch action {
	case BulkRemove:
		if err := u.remove(tx, id); err != nil {
			return err
		}
		result.Removed = append(result.Removed, id)
	case BulkDuplicate:
		copied, err := u.duplicate(ctx, tx, id)
		if err != nil {
			return err
		}
		result.Routes = append(result.Routes, copied)
	default:
		r, err := tx.ForUpdate(id)
		if err != nil {
			return err
		}
		before := snapshot(r)
		switch action {
		case BulkDispatch:
			err = r.Dispatch(u.today())
		case BulkRefresh:
			err = r.CheckUnlocked()
			if err == nil {
				// Asked for again from the router: the map may have been rebuilt.
				r.Roads = nil
				u.survey(ctx, &r)
			}
		case BulkOptimize:
			var unrouted *domain.Route
			if unrouted, err = u.reoptimize(ctx, tx, &r); err == nil && unrouted != nil {
				result.Routes = append(result.Routes, *unrouted)
			}
		case BulkReverse:
			err = r.Reverse()
		default:
			if edit.Settings != nil {
				u.survey(ctx, &r)
			}
			err = r.Apply(edit)
		}
		if err != nil {
			return err
		}
		if err := u.save(ctx, tx, before, &r); err != nil {
			return err
		}
		result.Routes = append(result.Routes, r)
	}
	return nil
}

// Seed fills an empty storage and reports whether it did.
func (u *Routes) Seed(ctx context.Context, routes []domain.Route) (seeded bool, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		empty, err := tx.Empty()
		if err != nil || !empty {
			return err
		}
		lastStop := int64(0)
		for _, r := range routes {
			if err := tx.Insert(r); err != nil {
				return err
			}
			for _, d := range r.Destinations {
				lastStop = max(lastStop, d.ID)
			}
		}
		seeded = true
		return tx.ReserveIDs(len(routes), lastStop)
	})
	return seeded, err
}
