// Work on several routes at once, repeating a route and offering a place for a new stop.
package usecase

import (
	"context"
	"fmt"
	"slices"
	"time"

	"routeplanner/internal/domain"
)

// merge moves the stops of all routes into the first and removes the rest.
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
		merged, err := domain.Merge(routes)
		if err != nil {
			return err
		}
		if merged.Settings.AutoOptimize {
			// The roads between stops of different routes are only learnt now.
			u.survey(ctx, &merged)
			if err := merged.Reoptimize(); err != nil {
				return err
			}
		}
		if err := u.save(ctx, tx, snapshot(routes[0]), &merged); err != nil {
			return err
		}
		result.Routes = []domain.Route{merged}
		for _, id := range ids[1:] {
			if err := tx.Delete(id); err != nil {
				return err
			}
			result.Removed = append(result.Removed, id)
		}
		return nil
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

// Insertions finds the routes of a day that would take a new stop most cheaply, best first.
func (u *Routes) Insertions(ctx context.Context, date string, lat, lng float64) ([]domain.Insertion, error) {
	routes, err := u.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	// No stored stop has this id, so its roads cannot be taken for another's.
	stop := domain.NewDestination(-1, "New", "", lat, lng)
	found := []domain.Insertion{}
	for _, r := range routes {
		if r.Date != date || r.Locked || r.Status == domain.Completed {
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
