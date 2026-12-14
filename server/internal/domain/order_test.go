package domain

import "testing"

func routeWith(id, date, created string, stops ...Destination) Route {
	return Route{ID: id, Name: "Route " + id, Date: date, CreatedAt: created, Destinations: stops}
}

func stopOf(order int64, visit string) Destination {
	d := NewDestination(order, "S", "Somewhere", 1, 1)
	d.OrderID, d.VisitStatus = order, visit
	return d
}

func TestAnOrderIsAsItIsInTheLatestRoute(t *testing.T) {
	orders := []Order{
		{Contact: Contact{ID: 1}},
		{Contact: Contact{ID: 2}, ScheduledFor: "2026-12-20"},
		{Contact: Contact{ID: 3}, ScheduledFor: "2026-12-20"},
		{Contact: Contact{ID: 4}, ScheduledFor: "2026-12-20"},
		{Contact: Contact{ID: 5}, ScheduledFor: "2026-12-20"},
		{Contact: Contact{ID: 6}, ScheduledFor: "2026-12-20", Canceled: true},
		{Contact: Contact{ID: 7}, ScheduledFor: "2026-12-20", Canceled: true},
	}
	routes := []Route{
		routeWith("a", "2026-12-20", "t1", stopOf(3, Pending), stopOf(4, Failed), stopOf(5, Done), stopOf(7, Done)),
		// The failed one is tried again the next day, so that route says where it stands.
		routeWith("b", "2026-12-21", "t2", stopOf(4, Pending), stopOf(6, Pending)),
		// The unvisited stop of an order done elsewhere does not count against it.
		routeWith("c", "2026-12-19", "t0", stopOf(5, Pending)),
	}
	states := OrderStates(orders, routes)
	want := map[int64]OrderState{
		1: {Status: OrderNew},
		2: {Status: OrderScheduled},
		3: {Status: OrderRouted, RouteID: "a", RouteName: "Route a", Routes: 1},
		4: {Status: OrderRouted, RouteID: "b", RouteName: "Route b", Routes: 2},
		5: {Status: OrderClosed, RouteID: "a", RouteName: "Route a", Routes: 2},
		6: {Status: OrderCanceled, RouteID: "b", RouteName: "Route b", Routes: 1},
		7: {Status: OrderClosed, RouteID: "a", RouteName: "Route a", Routes: 1},
	}
	for id, w := range want {
		if got := states[id]; got != w {
			t.Errorf("order %d: got %+v, want %+v", id, got, w)
		}
	}
}

func TestAnOrderSkippedOnTheRoadIsToBePlannedAgain(t *testing.T) {
	order := Order{Contact: Contact{ID: 1}, ScheduledFor: "2026-12-20"}
	states := OrderStates([]Order{order}, []Route{routeWith("a", "2026-12-20", "t", stopOf(1, Skipped))})
	if got := states[1].Status; got != OrderScheduled {
		t.Errorf("status %q, want scheduled", got)
	}
}

func TestAnOrderIsCheckedLikeAContactAndAskedForAValidDay(t *testing.T) {
	good, err := Order{Contact: Contact{Address: " 1 Main St "}, ScheduledFor: " 2026-12-20 "}.Checked()
	if err != nil || good.Alias != "1 Main St" || good.ScheduledFor != "2026-12-20" {
		t.Fatalf("got %+v, %v", good, err)
	}
	if _, err := (Order{Contact: Contact{Address: "x"}, ScheduledFor: "20/12/2026"}).Checked(); err == nil {
		t.Error("a day written another way was accepted")
	}
	if _, err := (Order{ScheduledFor: "2026-12-20"}).Checked(); err == nil {
		t.Error("an order without an address was accepted")
	}
	if _, err := (Order{Contact: Contact{Address: "x"}}).Checked(); err != nil {
		t.Errorf("an order without a day was refused: %v", err)
	}
}
