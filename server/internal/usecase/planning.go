// Work on several routes at once, repeating a route and offering a place for a new stop.
package usecase

import (
	"context"
	"fmt"
	"slices"
	"time"

	"routeplanner/internal/domain"
)

// merge makes one new route out of the given ones, which stay.
func (u *Routes) merge(ctx context.Context, ids []string) (result BulkResult, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		result = BulkResult{}
		// Locked in a fixed order, so that two merges cannot block each other.
		sorted := slices.Compact(slices.Sorted(slices.Values(ids)))
		if len(sorted) != len(ids) {
			return domain.RuleError("A route is listed twice")
		}
		found := map[string]domain.Route{}
		for _, id := range sorted {
			r, err := tx.ForUpdate(id)
			if err != nil {
				return err
			}
			found[id] = r
		}
		routes := make([]domain.Route, len(ids))
		for i, id := range ids {
			routes[i] = found[id]
		}
		id, err := tx.NewRouteID()
		if err != nil {
			return err
		}
		merged, err := domain.Merge(routes, id, "Merged Route "+u.now().Format("Jan 2, 2006 3:04 PM"), u.timestamp())
		if err != nil {
			return err
		}
		for i := range merged.Destinations {
			if merged.Destinations[i].ID, err = tx.NewStopID(); err != nil {
				return err
			}
		}
		// The roads between stops of different routes are only learnt now.
		u.survey(ctx, &merged)
		if err := merged.Reoptimize(); err != nil {
			return err
		}
		u.settle(ctx, &merged)
		merged.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: fmt.Sprintf("Merged from %d routes", len(ids))}}
		result.Routes = []domain.Route{merged}
		return tx.Insert(merged)
	})
	return result, err
}

// Repeat makes copies of a route for later days, every so many days.
func (u *Routes) Repeat(ctx context.Context, id string, everyDays, times int) (copies []domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		copies = nil
		source, err := tx.ForUpdate(id)
		if err != nil {
			return err
		}
		date, err := time.Parse(time.DateOnly, source.Date)
		if err != nil {
			return fmt.Errorf("date of %s: %w", id, err)
		}
		for n := 1; n <= times; n++ {
			newID, err := tx.NewRouteID()
			if err != nil {
				return err
			}
			next := source.Copy(newID, u.timestamp())
			next.Name, next.Date = source.Name, date.AddDate(0, 0, n*everyDays).Format(time.DateOnly)
			for i := range next.Destinations {
				if next.Destinations[i].ID, err = tx.NewStopID(); err != nil {
					return err
				}
			}
			u.settle(ctx, &next)
			next.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: "Repeated from " + source.Date}}
			if err := tx.Insert(next); err != nil {
				return err
			}
			copies = append(copies, next)
		}
		return nil
	})
	return copies, err
}

const maxInsertions = 5

// StopRef names a destination that is already on a route.
type StopRef struct {
	RouteID string
	StopID  int64
}

// Insertions finds the routes of a day that would take a destination most cheaply, best first.
// It is a new one at the point, or one being moved away from the route it is on.
func (u *Routes) Insertions(ctx context.Context, date string, lat, lng float64, moving *StopRef) ([]domain.Insertion, error) {
	routes, err := u.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	stop := domain.NewDestination(-1, "New", "", lat, lng)
	if moving != nil {
		source, err := u.repo.Get(ctx, moving.RouteID)
		if err != nil {
			return nil, err
		}
		i := slices.IndexFunc(source.Destinations, func(d domain.Destination) bool { return d.ID == moving.StopID })
		if i < 0 {
			return nil, domain.ErrNoStop
		}
		stop = source.Destinations[i]
		// No stored stop has this id, so its roads cannot be taken for another's.
		stop.ID = -1
	}
	found := []domain.Insertion{}
	for _, r := range routes {
		if r.Date != date || r.Locked || r.Status == domain.Completed || (moving != nil && r.ID == moving.RouteID) {
			continue
		}
		u.survey(ctx, &r, stop)
		if best, ok := r.BestInsertion(stop); ok {
			found = append(found, best)
		}
	}
	slices.SortStableFunc(found, func(a, b domain.Insertion) int {
		switch {
		case a.Cheaper(b):
			return -1
		case b.Cheaper(a):
			return 1
		}
		return 0
	})
	return found[:min(len(found), maxInsertions)], nil
}
