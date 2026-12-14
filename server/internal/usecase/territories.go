// Territories: named areas of the map.
package usecase

import (
	"context"
	"fmt"
	"strings"

	"routeplanner/internal/domain"
)

const errNameTaken = domain.RuleError("There is already a territory with that name")

func (u *Routes) Territories(ctx context.Context) ([]domain.Territory, error) {
	return u.repo.Territories(ctx)
}

// taken tells whether a name is used by another of the territories, regardless of case.
func taken(all []domain.Territory, name string, except int64) bool {
	for _, t := range all {
		if t.ID != except && strings.EqualFold(t.Name, name) {
			return true
		}
	}
	return false
}

// AddTerritories keeps all of them or, if one is refused, none.
func (u *Routes) AddTerritories(ctx context.Context, list []domain.Territory) ([]domain.Territory, error) {
	added := make([]domain.Territory, len(list))
	for i, t := range list {
		checked, err := t.Checked()
		if err != nil {
			return nil, domain.RuleError(fmt.Sprintf("Territory %d, %s: %s", i+1, t.Name, err))
		}
		added[i] = checked
	}
	err := u.repo.Atomic(ctx, func(tx Tx) error {
		all, err := tx.Territories()
		if err != nil {
			return err
		}
		for i := range added {
			if taken(all, added[i].Name, 0) {
				return domain.RuleError(fmt.Sprintf("%s: %s", added[i].Name, errNameTaken))
			}
			if added[i].ID, err = tx.NewTerritoryID(); err != nil {
				return err
			}
			if err := tx.AddTerritory(added[i]); err != nil {
				return err
			}
			all = append(all, added[i])
		}
		return nil
	})
	return added, err
}

func (u *Routes) EditTerritory(ctx context.Context, t domain.Territory) (domain.Territory, error) {
	t, err := t.Checked()
	if err != nil {
		return t, err
	}
	return t, u.repo.Atomic(ctx, func(tx Tx) error {
		all, err := tx.Territories()
		if err != nil {
			return err
		}
		if taken(all, t.Name, t.ID) {
			return errNameTaken
		}
		return tx.UpdateTerritory(t)
	})
}

// RemoveTerritories leaves the orders and contacts in them alone: they were never part of one.
func (u *Routes) RemoveTerritories(ctx context.Context, ids []int64) error {
	return u.repo.Atomic(ctx, func(tx Tx) error { return tx.RemoveTerritories(ids) })
}
