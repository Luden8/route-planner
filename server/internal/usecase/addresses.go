// Finding addresses and taking many destinations at once. The search comes in through a port.
package usecase

import (
	"context"
	"strings"
	"sync"

	"routeplanner/internal/domain"
)

// Geocoder is the address search port.
type Geocoder interface {
	// Search gives the places that fit the address, the best first; none is not an error.
	Search(ctx context.Context, address string) ([]domain.Place, error)
}

const errNoSearch = domain.UnavailableError("Address search is not running")

// Find looks one address up.
func (u *Routes) Find(ctx context.Context, address string) ([]domain.Place, error) {
	found, err := u.Locate(ctx, []string{address})
	if err != nil {
		return nil, err
	}
	return found[0], nil
}

// Locate looks many addresses up, a few at a time; the answers are in the order of the questions.
func (u *Routes) Locate(ctx context.Context, addresses []string) ([][]domain.Place, error) {
	if u.geocoder == nil {
		return nil, errNoSearch
	}
	found := make([][]domain.Place, len(addresses))
	var wait sync.WaitGroup
	var once sync.Once
	var failed error
	turns := make(chan struct{}, 4)
	for i, address := range addresses {
		found[i] = []domain.Place{}
		if strings.TrimSpace(address) == "" {
			continue
		}
		turns <- struct{}{}
		wait.Go(func() {
			defer func() { <-turns }()
			places, err := u.geocoder.Search(ctx, address)
			if err != nil {
				once.Do(func() { failed = err })
				return
			}
			if places != nil {
				found[i] = places
			}
		})
	}
	wait.Wait()
	if failed != nil {
		return nil, errNoSearch
	}
	return found, nil
}

// arrive gives the new destinations ids of their own and adds them to the route.
func (u *Routes) arrive(ctx context.Context, tx Tx, r *domain.Route, list []domain.Arrival) (err error) {
	stops := make([]domain.Destination, len(list))
	for i := range list {
		if list[i].Stop.ID, err = tx.NewStopID(); err != nil {
			return err
		}
		stops[i] = list[i].Stop
	}
	if r.Settings.AutoOptimize {
		u.survey(ctx, r, stops...)
	}
	if err := r.AddStops(list, u.timestamp()); err != nil {
		return err
	}
	if r.Settings.AutoOptimize && len(list) > 0 {
		return r.Reoptimize()
	}
	return nil
}

// AddStops adds many destinations to a route at once.
func (u *Routes) AddStops(ctx context.Context, id string, list []domain.Arrival) (domain.Route, error) {
	return u.change(ctx, id, func(tx Tx, r *domain.Route) error { return u.arrive(ctx, tx, r, list) })
}
