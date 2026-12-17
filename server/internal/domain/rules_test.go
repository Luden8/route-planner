package domain

import (
	"errors"
	"slices"
	"testing"
)

func route() Route {
	driver, vehicle := "D", "V"
	stops := []Destination{{ID: 1, IsDepot: true}}
	for i := int64(2); i <= 5; i++ {
		stops = append(stops, NewDestination(i, "S", "A", 29.7+float64(i)/100, -95.3))
	}
	return Route{Driver: &driver, Vehicle: &vehicle, Status: Planned, Settings: DefaultSettings(), Destinations: stops}
}

func order(r Route) (ids []int64) {
	for _, d := range r.Destinations {
		ids = append(ids, d.ID)
	}
	return ids
}

func TestLockForbidsChanges(t *testing.T) {
	r := route()
	r.Locked = true
	name := "x"
	for what, err := range map[string]error{
		"edit":     r.Apply(Edit{Name: &name}),
		"stop":     r.EditStop(2, StopEdit{Alias: &name}),
		"add":      r.AddStop(Destination{ID: 9}),
		"remove":   r.RemoveStops([]int64{2}),
		"order":    r.OrderStops(order(r)),
		"optimize": r.Reoptimize(),
		"delete":   r.CheckUnlocked(),
	} {
		if !errors.Is(err, ErrLocked) {
			t.Errorf("%s: %v", what, err)
		}
	}
	r.SetStatus(Completed)
	if r.Status != Completed || !r.Destinations[1].Reported() {
		t.Error("status must still change")
	}
	if c := r.Copy("c", "now"); c.Locked || c.Destinations[1].Reported() || !r.Destinations[1].Reported() {
		t.Error("the copy is unlocked, unvisited and does not share stops")
	}
}

func TestDispatch(t *testing.T) {
	r := route()
	r.Driver = nil
	if err := r.Dispatch("d"); err == nil {
		t.Fatal("dispatched without a user")
	}
	r = route()
	if err := r.Dispatch("d"); err != nil || r.Locked {
		t.Fatal(err)
	}
	r.Locked = false
	if err := r.Apply(Edit{Vehicle: Assignment{Set: true}}); err == nil || r.Vehicle == nil {
		t.Error("a dispatched route lost its vehicle")
	}
	r.CancelDispatch()
	if r.DispatchedAt != nil || r.Locked {
		t.Error("cancel")
	}
}

func TestStops(t *testing.T) {
	r := route()
	r.Destinations[1].VisitStatus = Done
	if err := r.RemoveStops([]int64{3, 2}); !errors.Is(err, ErrVisited) || len(r.Destinations) != 5 {
		t.Errorf("a visited stop or its neighbour was removed: %v", err)
	}
	if err := r.RemoveStops([]int64{1}); err == nil {
		t.Error("removed the start")
	}
	if err := r.OrderStops([]int64{1, 3, 2, 4, 5}); !errors.Is(err, ErrFixedOrder) {
		t.Errorf("moved a visited stop: %v", err)
	}
	if err := r.OrderStops([]int64{1, 2, 3, 3, 5}); !errors.Is(err, ErrBadOrder) {
		t.Errorf("accepted a repeated stop: %v", err)
	}
	r.Settings.LockLast = true
	if err := r.OrderStops([]int64{1, 2, 3, 5, 4}); !errors.Is(err, ErrFixedOrder) {
		t.Errorf("moved the locked last stop: %v", err)
	}
	if err := r.OrderStops([]int64{1, 2, 4, 3, 5}); err != nil || !slices.Equal(order(r), []int64{1, 2, 4, 3, 5}) {
		t.Errorf("order: %v %v", err, order(r))
	}
	if err := r.AddStop(Destination{ID: 9, Lat: 29.8, Lng: -95.3}); err != nil || order(r)[len(r.Destinations)-1] != 5 {
		t.Errorf("the locked last stop is not last: %v", order(r))
	}
}

func TestStopActions(t *testing.T) {
	r := route()
	r.ID = "a"
	if err := r.DuplicateStop(2, 9); err != nil || !slices.Equal(order(r), []int64{1, 2, 9, 3, 4, 5}) {
		t.Errorf("duplicate: %v %v", err, order(r))
	}
	if err := r.DuplicateStop(1, 10); err == nil {
		t.Error("duplicated the start")
	}
	if err := r.Reverse(); err != nil || !slices.Equal(order(r), []int64{1, 5, 4, 3, 9, 2}) {
		t.Errorf("reverse: %v %v", err, order(r))
	}
	service := r.Destinations[r.indexOfStop(4)].ServiceSeconds
	if err := r.MakeStart(4); err != nil || !slices.Equal(order(r), []int64{4, 1, 5, 3, 9, 2}) {
		t.Errorf("make start: %v %v", err, order(r))
	}
	if !r.Destinations[0].IsDepot || r.Destinations[2].IsDepot {
		t.Error("exactly the new start is the depot")
	}
	if r.Destinations[0].ServiceSeconds != 0 || r.Destinations[1].ServiceSeconds != service {
		t.Error("service time belongs to the customer, not to the start")
	}

	target := route()
	target.ID, target.Locked = "b", true
	if err := r.MoveStopTo(3, &target, nil); !errors.Is(err, ErrLocked) {
		t.Errorf("moved into a locked route: %v", err)
	}
	target = route()
	target.ID = "b"
	if err := r.MoveStopTo(4, &target, nil); err == nil {
		t.Error("moved the start away")
	}
	if err := r.MoveStopTo(9, &target, nil); err != nil || len(r.Destinations) != 5 || target.indexOfStop(9) < 0 {
		t.Errorf("move: %v", err)
	}

	r.Destinations[1].VisitStatus = Done
	if err := r.Reverse(); !errors.Is(err, ErrHasVisits) {
		t.Errorf("reversed a started route: %v", err)
	}
	if err := r.MakeStart(3); !errors.Is(err, ErrHasVisits) {
		t.Errorf("changed the start of a started route: %v", err)
	}
	if err := r.MoveStopTo(1, &target, nil); !errors.Is(err, ErrVisited) {
		t.Errorf("moved a visited stop: %v", err)
	}
}

func TestServiceOverride(t *testing.T) {
	r := route()
	r.Settings.ServiceOverrideSeconds = 600
	if got := BuildSchedule(r).ServiceMin; got != 40 {
		t.Errorf("four stops at ten minutes, got %v", got)
	}
}

func TestReverseEntireRoute(t *testing.T) {
	// One way: the last stop becomes the start, the old start the last stop.
	r := route()
	r.Settings.RoundTrip = false
	r.Destinations[0].Alias = "Start"
	r.Destinations[4].ServiceSeconds = 300
	if err := r.ReverseEntire(); err != nil || !slices.Equal(order(r), []int64{5, 4, 3, 2, 1}) {
		t.Fatalf("reverse entire: %v %v", err, order(r))
	}
	if !r.Destinations[0].IsDepot || r.Destinations[4].IsDepot {
		t.Error("exactly the new start is the depot")
	}
	if r.Destinations[0].ServiceSeconds != 0 || r.Destinations[0].Alias != "Start" {
		t.Error("the start serves nobody and keeps the generic name")
	}
	if err := r.ReverseEntire(); err != nil || !slices.Equal(order(r), []int64{1, 2, 3, 4, 5}) || !r.Destinations[0].IsDepot {
		t.Errorf("turning twice gives the route back: %v %v", err, order(r))
	}

	// A round trip ends where it starts: only the stops turn.
	round := route()
	if err := round.ReverseEntire(); err != nil || !slices.Equal(order(round), []int64{1, 5, 4, 3, 2}) {
		t.Errorf("round trip: %v %v", err, order(round))
	}

	// Refusals leave the route as it was.
	for what, change := range map[string]func(*Route){
		"locked last stop": func(r *Route) { r.Settings.LockLast = true },
		"time window on the last stop": func(r *Route) {
			r.Destinations[4].TimeWindows = []TimeWindow{{From: 600, To: 700}}
		},
		"a visit": func(r *Route) { r.Destinations[2].VisitStatus = Done },
		"locked":  func(r *Route) { r.Locked = true },
	} {
		r := route()
		r.Settings.RoundTrip = false
		change(&r)
		if err := r.ReverseEntire(); err == nil || !slices.Equal(order(r), []int64{1, 2, 3, 4, 5}) {
			t.Errorf("%s: %v %v", what, err, order(r))
		}
	}
}
