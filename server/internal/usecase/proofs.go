// Proof of delivery. The route names what was taken, the pictures are kept beside it.
package usecase

import (
	"context"

	"routeplanner/internal/domain"
)

// NewProof is what a phone sends.
type NewProof struct {
	Kind, By, Key string
	Data          []byte
}

// DriverProof keeps a photo or a signature taken by the driver of the route.
func (u *Routes) DriverProof(ctx context.Context, driver, id string, stopID int64, proof NewProof) (domain.Route, error) {
	picture, err := domain.NewPicture(proof.Data)
	if err != nil {
		return domain.Route{}, err
	}
	r, err := u.change(ctx, id, func(tx Tx, r *domain.Route) error {
		if !r.DrivenBy(driver) {
			return domain.ErrNoRoute
		}
		pictureID, err := tx.NewPictureID()
		if err != nil {
			return err
		}
		added, replaced, err := r.AddProof(stopID, domain.Proof{ID: pictureID, Kind: proof.Kind, By: proof.By, Key: proof.Key, At: u.timestamp()})
		if err != nil || !added {
			return err
		}
		for _, old := range replaced {
			if err := tx.DeletePicture(old); err != nil {
				return err
			}
		}
		return tx.SavePicture(id, pictureID, picture)
	})
	if err != nil {
		return domain.Route{}, err
	}
	return r.ForDriver(), nil
}

// Picture is the content of one proof of the route.
func (u *Routes) Picture(ctx context.Context, id string, proofID int64) (domain.Picture, error) {
	r, err := u.repo.Get(ctx, id)
	if err != nil {
		return domain.Picture{}, err
	}
	if _, err := r.Proof(proofID); err != nil {
		return domain.Picture{}, err
	}
	return u.repo.Picture(ctx, id, proofID)
}

// DriverPicture is the same, for the driver of the route only.
func (u *Routes) DriverPicture(ctx context.Context, driver, id string, proofID int64) (domain.Picture, error) {
	if _, err := u.Own(ctx, driver, id); err != nil {
		return domain.Picture{}, err
	}
	return u.Picture(ctx, id, proofID)
}

// RemoveProof is the office's: a driver cannot take back what was sent.
func (u *Routes) RemoveProof(ctx context.Context, id string, proofID int64) (domain.Route, error) {
	return u.change(ctx, id, func(tx Tx, r *domain.Route) error {
		if err := r.RemoveProof(proofID); err != nil {
			return err
		}
		return tx.DeletePicture(proofID)
	})
}
