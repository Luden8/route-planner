package domain

import (
	"strings"
	"time"
)

// ErrNoOrder is an order that does not exist.
const ErrNoOrder = NotFoundError("Order not found")

// What an order is up to. Only Canceled and the date are kept; the rest follows from the routes.
const (
	OrderNew       = "new"
	OrderScheduled = "scheduled"
	OrderRouted    = "routed"
	OrderClosed    = "closed"
	OrderFailed    = "failed"
	OrderCanceled  = "canceled"
)

// Order is something to deliver or collect, on a day. A destination made from it is a copy
// that remembers the order, and the order is routed, closed or failed as that destination is.
type Order struct {
	Contact
	// ScheduledFor is a day, or empty while it is not planned for any.
	ScheduledFor string
	Canceled     bool
	CreatedAt    string
}

// Checked gives the order as it is kept, or what is wrong with it.
func (o Order) Checked() (Order, error) {
	c, err := o.Contact.Checked()
	if err != nil {
		return o, err
	}
	o.Contact = c
	o.ScheduledFor = strings.TrimSpace(o.ScheduledFor)
	if _, err := time.Parse(time.DateOnly, o.ScheduledFor); o.ScheduledFor != "" && err != nil {
		return o, RuleError("The day of an order is written year-month-day")
	}
	return o, nil
}

// OrderState is where an order stands in the routes.
type OrderState struct {
	Status string
	// RouteID and RouteName are of the latest route it is in, empty for none.
	RouteID, RouteName string
	// Routes is how many routes it is in.
	Routes int
}

// OrderStates tells where each order stands. An order in several routes is as it is in the
// latest of them, the one with the later day (and, on the same day, the later creation).
func OrderStates(orders []Order, routes []Route) map[int64]OrderState {
	type seen struct {
		route Route
		stop  Destination
		count int
	}
	latest := map[int64]seen{}
	for _, r := range routes {
		for _, d := range r.Destinations {
			if d.OrderID == 0 {
				continue
			}
			s := latest[d.OrderID]
			s.count++
			if s.count == 1 || r.Date > s.route.Date || (r.Date == s.route.Date && r.CreatedAt > s.route.CreatedAt) {
				s.route, s.stop = r, d
			}
			latest[d.OrderID] = s
		}
	}
	states := make(map[int64]OrderState, len(orders))
	for _, o := range orders {
		state := OrderState{Status: OrderNew}
		if o.ScheduledFor != "" {
			state.Status = OrderScheduled
		}
		if s, ok := latest[o.ID]; ok {
			state.RouteID, state.RouteName, state.Routes = s.route.ID, s.route.Name, s.count
			switch s.stop.VisitStatus {
			case Done:
				state.Status = OrderClosed
			case Failed:
				state.Status = OrderFailed
			case Skipped:
				state.Status = OrderScheduled
			default:
				state.Status = OrderRouted
			}
		}
		if o.Canceled && state.Status != OrderClosed {
			state.Status = OrderCanceled
		}
		states[o.ID] = state
	}
	return states
}
