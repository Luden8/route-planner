// The address book.
package usecase

import (
	"context"
	"fmt"

	"routeplanner/internal/domain"
)

func (u *Routes) Contacts(ctx context.Context) ([]domain.Contact, error) {
	return u.repo.Contacts(ctx)
}

// AddContacts keeps all of them or, if one is refused, none.
func (u *Routes) AddContacts(ctx context.Context, list []domain.Contact) ([]domain.Contact, error) {
	added := make([]domain.Contact, len(list))
	for i, c := range list {
		checked, err := c.Checked()
		if err != nil {
			return nil, domain.RuleError(fmt.Sprintf("Contact %d, %s: %s", i+1, c.Address, err))
		}
		added[i] = checked
	}
	err := u.repo.Atomic(ctx, func(tx Tx) (err error) {
		for i := range added {
			if added[i].ID, err = tx.NewContactID(); err != nil {
				return err
			}
			if err := tx.AddContact(added[i]); err != nil {
				return err
			}
		}
		return nil
	})
	return added, err
}

func (u *Routes) EditContact(ctx context.Context, c domain.Contact) (domain.Contact, error) {
	c, err := c.Checked()
	if err != nil {
		return c, err
	}
	return c, u.repo.Atomic(ctx, func(tx Tx) error { return tx.UpdateContact(c) })
}

// RemoveContacts leaves the destinations made from them as they are.
func (u *Routes) RemoveContacts(ctx context.Context, ids []int64) error {
	return u.repo.Atomic(ctx, func(tx Tx) error { return tx.RemoveContacts(ids) })
}
