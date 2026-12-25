// Finding from the positions of a driver when they came to a stop and left it.
package usecase

import (
	"context"

	"routeplanner/internal/domain"
)

// SetGeofences chooses whether arrivals are found from the positions, and the circle of a stop.
func (u *Routes) SetGeofences(ctx context.Context, g domain.Geofences) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetGeofences(g) })
}

// SetTrackingPage chooses how the order tracking page looks.
func (u *Routes) SetTrackingPage(ctx context.Context, t domain.TrackingPage) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetTrackingPage(t) })
}

// SetNotifications chooses what customers are told, and in which hours.
func (u *Routes) SetNotifications(ctx context.Context, n domain.Notifications) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetNotifications(n) })
}

// detectVisits writes down the arrivals and departures that the positions of a route tell. The
// positions are already kept, so a failure here is not the driver's: the next report finds the
// same visits again.
func (u *Routes) detectVisits(ctx context.Context, id string) {
	directory, err := u.repo.Directory(ctx)
	if err != nil || !directory.Geofences.Auto {
		return
	}
	track, err := u.repo.Track(ctx, id)
	if err != nil {
		return
	}
	contacts, err := u.repo.Contacts(ctx)
	if err != nil {
		return
	}
	fences := map[int64]domain.Geofence{}
	for _, c := range contacts {
		if c.Geofence != nil {
			fences[c.ID] = *c.Geofence
		}
	}
	fenceOf := func(d domain.Destination) domain.Fence {
		if g, ok := fences[d.ContactID]; ok && d.ContactID != 0 {
			return domain.Fence{Shape: g.Shape, MinVisitSeconds: g.MinVisitSeconds}
		}
		return directory.Geofences.FenceAround(d)
	}
	// Most reports bring nothing new: look before taking the lock of the route.
	route, err := u.repo.Get(ctx, id)
	if err != nil || !route.DetectVisits(track, fenceOf, u.timestamp(), actor(ctx)) {
		return
	}
	_, _ = u.change(ctx, id, func(_ Tx, r *domain.Route) error {
		r.DetectVisits(track, fenceOf, u.timestamp(), actor(ctx))
		return nil
	})
}
