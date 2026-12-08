// The public link of a route and the positions reported while it is driven.
package usecase

import (
	"cmp"
	"context"
	"crypto/rand"
	"slices"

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
	return u.repo.AddTrack(ctx, id, fixes, u.now())
}
