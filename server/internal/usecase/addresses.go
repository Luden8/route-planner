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
	found, _, err := u.Locate(ctx, []string{address})
	if err != nil {
		return nil, err
	}
	return found[0], nil
}

// Locate looks many addresses up, a few at a time; the answers are in the order of the questions.
// failed lists the addresses the search did not answer about: the others are still good. Only
// when it answered about none is the search taken to be away.
func (u *Routes) Locate(ctx context.Context, addresses []string) (found [][]domain.Place, failed []int, err error) {
	if u.geocoder == nil {
		return nil, nil, errNoSearch
	}
	found = make([][]domain.Place, len(addresses))
	lost := make([]bool, len(addresses))
	var wait sync.WaitGroup
	turns := make(chan struct{}, 4)
	asked := 0
	for i, address := range addresses {
		found[i] = []domain.Place{}
		if strings.TrimSpace(address) == "" {
			continue
		}
		asked++
		turns <- struct{}{}
		wait.Go(func() {
			defer func() { <-turns }()
			places, err := u.geocoder.Search(ctx, address)
			if err != nil {
				lost[i] = true
				return
			}
			if places != nil {
				found[i] = places
			}
		})
	}
	wait.Wait()
	failed = []int{}
	for i := range lost {
		if lost[i] {
			failed = append(failed, i)
		}
	}
	if asked > 0 && len(failed) == asked {
		return nil, nil, errNoSearch
	}
	return found, failed, nil
}

// arrive gives the new destinations ids of their own and adds them to the route.
func (u *Routes) arrive(ctx context.Context, tx Tx, r *domain.Route, list []domain.Arrival) (err error) {
	if len(list) > 0 {
		directory, err := tx.Directory()
		if err != nil {
			return err
		}
		// What a stop takes follows from its service type, unless the file or the book says.
		for i := range list {
			if seconds, ok := directory.ServiceSecondsFor(list[i].Stop, list[i].Details); ok {
				list[i].Details.ServiceSeconds = &seconds
			}
		}
	}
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
