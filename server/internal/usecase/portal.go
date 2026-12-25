// The order tracking page, open to whoever has a tracking number.
package usecase

import (
	"context"
	"slices"

	"routeplanner/internal/domain"
)

// Tracked is what the page shows of the stop with that tracking number.
func (u *Routes) Tracked(ctx context.Context, number string) (domain.Tracked, error) {
	t, _, err := u.tracked(ctx, number)
	return t, err
}

func (u *Routes) tracked(ctx context.Context, number string) (domain.Tracked, domain.Route, error) {
	r, err := u.repo.Tracked(ctx, number)
	if err != nil {
		return domain.Tracked{}, domain.Route{}, err
	}
	stop := r.FindStop(number)
	if stop < 0 {
		return domain.Tracked{}, domain.Route{}, domain.ErrNoTracked
	}
	d, err := u.repo.Directory(ctx)
	if err != nil {
		return domain.Tracked{}, domain.Route{}, err
	}
	var position *domain.Position
	if r.Status == domain.Started || r.Status == domain.Paused {
		last, err := u.repo.LastPositions(ctx, []string{r.ID})
		if err != nil {
			return domain.Tracked{}, domain.Route{}, err
		}
		if p, heard := last[r.ID]; heard {
			position = &p
		}
	}
	return r.Portal(stop, d.TrackingPage, u.now(), position), r, nil
}

// TrackedPhoto is a photo of the stop, if the page shows it.
func (u *Routes) TrackedPhoto(ctx context.Context, number string, proofID int64) (domain.Picture, error) {
	t, r, err := u.tracked(ctx, number)
	if err != nil {
		return domain.Picture{}, err
	}
	if !slices.Contains(t.Photos, proofID) {
		return domain.Picture{}, domain.ErrNoProof
	}
	return u.repo.Picture(ctx, r.ID, proofID)
}
