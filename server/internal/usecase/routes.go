// Package usecase holds what the application can do. It depends on the domain only;
// storage and time come in through the ports below.
package usecase

import (
	"context"
	"errors"
	"strings"
	"time"

	"routeplanner/internal/domain"
)

// Repository is the storage port.
type Repository interface {
	// List returns all routes, newest first.
	List(ctx context.Context) ([]domain.Route, error)
	// Get returns domain.ErrNoRoute for an unknown id.
	Get(ctx context.Context, id string) (domain.Route, error)
	// Atomic saves everything fn does, or nothing if it fails.
	Atomic(ctx context.Context, fn func(Tx) error) error
}

type Tx interface {
	// ForUpdate reads a route and keeps others from changing it until the transaction ends.
	ForUpdate(id string) (domain.Route, error)
	Insert(domain.Route) error
	Save(domain.Route) error
	Delete(id string) error
	NewRouteID() (string, error)
	NewStopID() (int64, error)
	Empty() (bool, error)
	// ReserveIDs makes new ids start after the given ones.
	ReserveIDs(routes int, lastStop int64) error
}

type Routes struct {
	repo Repository
	now  func() time.Time
	// depot is the start of every new route.
	depot domain.Destination
}

func NewRoutes(repo Repository, now func() time.Time, depot domain.Destination) *Routes {
	return &Routes{repo, now, depot}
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
}

func (u *Routes) Create(ctx context.Context, in NewRoute) (route domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		id, err := tx.NewRouteID()
		if err != nil {
			return err
		}
		depot := u.depot
		if depot.ID, err = tx.NewStopID(); err != nil {
			return err
		}
		route = domain.Route{
			ID: id, Name: strings.TrimSpace(in.Name), Date: in.Date, StartMinutes: in.StartMinutes,
			CreatedAt: u.timestamp(), Status: domain.Planned, Settings: domain.DefaultSettings(),
			Destinations: []domain.Destination{depot},
		}
		return tx.Insert(route)
	})
	return route, err
}

// change loads a route, lets a domain rule modify it and saves it.
func (u *Routes) change(ctx context.Context, id string, fn func(Tx, *domain.Route) error) (route domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		if route, err = tx.ForUpdate(id); err != nil {
			return err
		}
		if err := fn(tx, &route); err != nil {
			return err
		}
		return tx.Save(route)
	})
	return route, err
}

func (u *Routes) Update(ctx context.Context, id string, e domain.Edit) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.Apply(e) })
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
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { r.SetStatus(status); return nil })
}

func (u *Routes) Optimize(ctx context.Context, id string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.Reoptimize() })
}

type NewStop struct {
	Alias   string
	Address string
	Lat     float64
	Lng     float64
}

func (u *Routes) AddStop(ctx context.Context, id string, in NewStop) (domain.Route, error) {
	return u.change(ctx, id, func(tx Tx, r *domain.Route) error {
		stopID, err := tx.NewStopID()
		if err != nil {
			return err
		}
		return r.AddStop(domain.NewDestination(stopID, strings.TrimSpace(in.Alias), strings.TrimSpace(in.Address), in.Lat, in.Lng))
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

func (u *Routes) SetVisitStatus(ctx context.Context, id string, stopID int64, status string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.SetVisitStatus(stopID, status) })
}

func (u *Routes) AddNote(ctx context.Context, id string, stopID int64, text string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.AddNote(stopID, text, u.timestamp()) })
}

func (u *Routes) RemoveNote(ctx context.Context, id string, stopID, noteID int64) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.RemoveNote(stopID, noteID) })
}

// MoveStop returns the source and the target route after the move.
func (u *Routes) MoveStop(ctx context.Context, id string, stopID int64, targetID string) (changed []domain.Route, err error) {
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
		if err := source.MoveStopTo(stopID, &target); err != nil {
			return err
		}
		changed = []domain.Route{source, target}
		if err := tx.Save(source); err != nil {
			return err
		}
		return tx.Save(target)
	})
	return changed, err
}

func (u *Routes) remove(tx Tx, id string) error {
	r, err := tx.ForUpdate(id)
	if err != nil {
		return err
	}
	if err := r.CheckRemovable(); err != nil {
		return err
	}
	return tx.Delete(id)
}

func (u *Routes) Delete(ctx context.Context, id string) error {
	return u.repo.Atomic(ctx, func(tx Tx) error { return u.remove(tx, id) })
}

func (u *Routes) duplicate(tx Tx, id string) (domain.Route, error) {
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
	return copied, tx.Insert(copied)
}

func (u *Routes) Duplicate(ctx context.Context, id string) (route domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		route, err = u.duplicate(tx, id)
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
)

type Skipped struct{ ID, Reason string }

type BulkResult struct {
	Routes  []domain.Route // changed or created
	Removed []string
	Skipped []Skipped
}

// Bulk applies one action to many routes. A route protected by a rule, or already gone,
// is reported as skipped; any other failure cancels the whole action.
func (u *Routes) Bulk(ctx context.Context, action BulkAction, ids []string, edit domain.Edit) (result BulkResult, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		result = BulkResult{}
		for _, id := range ids {
			err := u.bulkOne(tx, action, id, edit, &result)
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

func (u *Routes) bulkOne(tx Tx, action BulkAction, id string, edit domain.Edit, result *BulkResult) error {
	switch action {
	case BulkRemove:
		if err := u.remove(tx, id); err != nil {
			return err
		}
		result.Removed = append(result.Removed, id)
	case BulkDuplicate:
		copied, err := u.duplicate(tx, id)
		if err != nil {
			return err
		}
		result.Routes = append(result.Routes, copied)
	default:
		r, err := tx.ForUpdate(id)
		if err != nil {
			return err
		}
		switch action {
		case BulkDispatch:
			err = r.Dispatch(u.today())
		case BulkOptimize:
			err = r.Reoptimize()
		case BulkReverse:
			err = r.Reverse()
		default:
			err = r.Apply(edit)
		}
		if err != nil {
			return err
		}
		if err := tx.Save(r); err != nil {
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
