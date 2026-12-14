// Orders: what is to be delivered, planned on a day and put into routes.
package usecase

import (
	"context"
	"fmt"
	"time"

	"routeplanner/internal/domain"
)

// OrderView is an order and where it stands in the routes.
type OrderView struct {
	domain.Order
	domain.OrderState
}

func (u *Routes) views(ctx context.Context, orders []domain.Order) ([]OrderView, error) {
	routes, err := u.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	return viewsOf(orders, routes), nil
}

func viewsOf(orders []domain.Order, routes []domain.Route) []OrderView {
	states := domain.OrderStates(orders, routes)
	out := make([]OrderView, len(orders))
	for i, o := range orders {
		out[i] = OrderView{o, states[o.ID]}
	}
	return out
}

func (u *Routes) Orders(ctx context.Context) ([]OrderView, error) {
	orders, err := u.repo.Orders(ctx)
	if err != nil {
		return nil, err
	}
	return u.views(ctx, orders)
}

// AddOrders keeps all of them or, if one is refused, none.
func (u *Routes) AddOrders(ctx context.Context, list []domain.Order) ([]OrderView, error) {
	added := make([]domain.Order, len(list))
	for i, o := range list {
		checked, err := o.Checked()
		if err != nil {
			return nil, domain.RuleError(fmt.Sprintf("Order %d, %s: %s", i+1, o.Address, err))
		}
		checked.Canceled, checked.CreatedAt = false, u.timestamp()
		added[i] = checked
	}
	err := u.repo.Atomic(ctx, func(tx Tx) (err error) {
		for i := range added {
			if added[i].ID, err = tx.NewOrderID(); err != nil {
				return err
			}
			if err := tx.AddOrder(added[i]); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	// New orders are in no route yet.
	return viewsOf(added, nil), nil
}

// EditOrder changes what the order says; whether it is canceled stays as it was.
func (u *Routes) EditOrder(ctx context.Context, o domain.Order) (OrderView, error) {
	o, err := o.Checked()
	if err != nil {
		return OrderView{}, err
	}
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		before, err := tx.OrderForUpdate(o.ID)
		if err != nil {
			return err
		}
		o.Canceled, o.CreatedAt = before.Canceled, before.CreatedAt
		return tx.UpdateOrder(o)
	})
	if err != nil {
		return OrderView{}, err
	}
	list, err := u.views(ctx, []domain.Order{o})
	return list[0], err
}

// RemoveOrders leaves the destinations made from them as they are.
func (u *Routes) RemoveOrders(ctx context.Context, ids []int64) error {
	return u.repo.Atomic(ctx, func(tx Tx) error { return tx.RemoveOrders(ids) })
}

type OrderAction string

const (
	Reschedule   OrderAction = "reschedule"
	CancelOrder  OrderAction = "cancel"
	RestoreOrder OrderAction = "restore"
)

// ChangeOrders reschedules, cancels or brings back orders, all of them or none. A closed
// order is done and stays so.
func (u *Routes) ChangeOrders(ctx context.Context, action OrderAction, ids []int64, day string) ([]OrderView, error) {
	switch action {
	case Reschedule:
		if _, err := time.Parse(time.DateOnly, day); err != nil {
			return nil, domain.RuleError("The day of an order is written year-month-day")
		}
	case CancelOrder, RestoreOrder:
	default:
		return nil, domain.RuleError("Unknown action " + string(action))
	}
	all, err := u.repo.Orders(ctx)
	if err != nil {
		return nil, err
	}
	known := map[int64]domain.Order{}
	for _, o := range all {
		known[o.ID] = o
	}
	chosen := make([]domain.Order, 0, len(ids))
	for _, id := range ids {
		o, ok := known[id]
		if !ok {
			return nil, domain.ErrNoOrder
		}
		chosen = append(chosen, o)
	}
	current, err := u.views(ctx, chosen)
	if err != nil {
		return nil, err
	}
	for _, v := range current {
		if v.Status == domain.OrderClosed {
			return nil, domain.RuleError(fmt.Sprintf("%s is closed and cannot be changed", v.Alias))
		}
	}
	changed := make([]domain.Order, len(chosen))
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		for i, id := range ids {
			o, err := tx.OrderForUpdate(id)
			if err != nil {
				return err
			}
			switch action {
			case Reschedule:
				o.ScheduledFor, o.Canceled = day, false
			case CancelOrder:
				o.Canceled = true
			case RestoreOrder:
				o.Canceled = false
			}
			if err := tx.UpdateOrder(o); err != nil {
				return err
			}
			changed[i] = o
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return u.views(ctx, changed)
}
