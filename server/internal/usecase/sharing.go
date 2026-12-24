// The public link of a route and the positions reported while it is driven.
package usecase

import (
	"cmp"
	"context"
	"crypto/rand"
	"slices"
	"strings"

	"routeplanner/internal/domain"
)

// Share gives the route a secret link; one it already has stays. A lock does not forbid it.
func (u *Routes) Share(ctx context.Context, id string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error {
		r.Share = cmp.Or(r.Share, rand.Text())
		return nil
	})
}

func (u *Routes) Unshare(ctx context.Context, id string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { r.Share = ""; return nil })
}

func (u *Routes) Shared(ctx context.Context, token string) (domain.Route, error) {
	if token == "" {
		return domain.Route{}, domain.ErrNoRoute
	}
	r, err := u.repo.Shared(ctx, token)
	if err != nil {
		return domain.Route{}, err
	}
	return r.Public(), nil
}

// Events are the history of a route, newest first.
func (u *Routes) Events(ctx context.Context, id string) ([]domain.Event, error) {
	r, err := u.repo.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	events := slices.Clone(r.Events)
	slices.Reverse(events)
	return events, nil
}

func (u *Routes) Track(ctx context.Context, id string) ([]domain.Fix, error) {
	if _, err := u.repo.Get(ctx, id); err != nil {
		return nil, err
	}
	return u.repo.Track(ctx, id)
}

func (u *Routes) AddTrack(ctx context.Context, id string, fixes []domain.Fix) error {
	if _, err := u.repo.Get(ctx, id); err != nil {
		return err
	}
	if err := u.repo.AddTrack(ctx, id, fixes, u.now()); err != nil {
		return err
	}
	u.detectVisits(ctx, id)
	return nil
}

// ActivityEvent is an event of a route together with the route.
type ActivityEvent struct {
	RouteID, RouteName string
	Driver             *string
	domain.Event
}

// maxActivity is how many events one answer holds.
const maxActivity = 500

// Activity is what happened on the routes dated within the days (and of the facility, if one is named),
// newest first.
func (u *Routes) Activity(ctx context.Context, from, to, facility string) ([]ActivityEvent, error) {
	all, err := u.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	var out []ActivityEvent
	for _, r := range all {
		if r.Date < from || r.Date > to || (facility != "" && (r.Facility == nil || *r.Facility != facility)) {
			continue
		}
		for _, e := range r.Events {
			out = append(out, ActivityEvent{RouteID: r.ID, RouteName: r.Name, Driver: r.Driver, Event: e})
		}
	}
	slices.SortStableFunc(out, func(a, b ActivityEvent) int { return strings.Compare(b.At, a.At) })
	return out[:min(len(out), maxActivity)], nil
}
