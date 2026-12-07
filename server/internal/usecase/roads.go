// Road distances come in through a port. Without them, or where they end, the domain estimates.
package usecase

import (
	"context"
	"slices"

	"routeplanner/internal/domain"
)

// Router is the road network port.
type Router interface {
	// Table gives the road from every destination to every other; pairs it does not know are left out.
	Table(ctx context.Context, stops []domain.Destination) ([]domain.Leg, error)
	// Path gives the points of the road through the destinations in turn.
	Path(ctx context.Context, stops []domain.Destination) ([]domain.Point, error)
}

// survey learns the roads between all destinations of the route, and any about to join it,
// before they are compared. A router that fails leaves the route as it was.
func (u *Routes) survey(ctx context.Context, r *domain.Route, joining ...domain.Destination) {
	stops := append(slices.Clone(r.Destinations), joining...)
	if u.router == nil || len(stops) < 2 {
		return
	}
	if legs, err := u.router.Table(ctx, stops); err == nil {
		r.Roads = append(r.Roads, legs...) // the newer one wins
	}
}

// settle is for a route about to be saved: it has the legs it drives and no others.
func (u *Routes) settle(ctx context.Context, r *domain.Route) {
	if r.NeedsRoads() {
		u.survey(ctx, r)
	}
	r.TrimRoads()
}

// Geometry is the line of a route on the map: along the roads, or straight if they are unknown.
func (u *Routes) Geometry(ctx context.Context, id string) ([]domain.Point, error) {
	r, err := u.repo.Get(ctx, id)
	if err != nil {
		return nil, err
	}
	path := r.Path()
	if u.router != nil && len(path) > 1 {
		if points, err := u.router.Path(ctx, path); err == nil {
			return points, nil
		}
	}
	points := make([]domain.Point, len(path))
	for i, d := range path {
		points[i] = domain.Point{Lat: d.Lat, Lng: d.Lng}
	}
	return points, nil
}

// FillRoads completes routes that were saved without the router. It gives up if the router
// does not answer.
func (u *Routes) FillRoads(ctx context.Context) (filled int, err error) {
	if u.router == nil {
		return 0, nil
	}
	routes, err := u.repo.List(ctx)
	if err != nil {
		return 0, err
	}
	for _, r := range routes {
		if !r.NeedsRoads() {
			continue
		}
		if _, err := u.router.Table(ctx, r.Destinations[:2]); err != nil {
			return filled, err
		}
		changed, err := u.change(ctx, r.ID, func(Tx, *domain.Route) error { return nil })
		if err != nil {
			return filled, err
		}
		if len(changed.Roads) > len(r.Roads) {
			filled++
		}
	}
	return filled, nil
}
