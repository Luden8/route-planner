package usecase_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"routeplanner/internal/adapter/memory"
	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

// fixed gives the same answer whatever is asked, and remembers the question.
type fixed struct {
	solution domain.Solution
	asked    *domain.Problem
}

func (f fixed) Solve(_ context.Context, p domain.Problem) (domain.Solution, error) {
	*f.asked = p
	return f.solution, nil
}

func TestPlanMakesARouteForEveryVehicleThatGotSomething(t *testing.T) {
	var asked domain.Problem
	solver := fixed{domain.Solution{Routes: [][]int{{2, 0}, nil}}, &asked}
	depot := domain.NewDestination(0, "Start", "Depot", 29.76, -95.36)
	depot.IsDepot = true
	routes := usecase.NewRoutes(memory.New(), time.Now, depot, usecase.Services{Solver: solver})
	ctx := context.Background()
	if err := routes.SeedDirectory(ctx, domain.Directory{Vehicles: []domain.Vehicle{{Name: "Van", Weight: 500}, {Name: "Truck"}}}); err != nil {
		t.Fatal(err)
	}
	weight := 40.0
	stop := func(alias string, lat float64) domain.Arrival {
		return domain.Arrival{Stop: domain.NewDestination(0, alias, alias, lat, -95.36), Details: domain.StopEdit{Weight: &weight}}
	}
	ann := "Ann"
	in := usecase.PlanRequest{
		Name: "Monday", Date: "2026-12-07", StartMin: 540, EndMin: 1020, Balance: true, DryRun: true,
		Crewings: []usecase.Crewing{{Driver: &ann, Vehicle: "Van"}, {Vehicle: "Truck"}},
		Stops:    []domain.Arrival{stop("A", 29.80), stop("B", 29.90), stop("C", 29.78)},
	}
	plan, err := routes.Plan(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	if len(asked.Jobs) != 3 || asked.Jobs[0].Load.Weight != 40 || asked.Carts[0].Capacity.Weight != 500 || asked.Carts[0].MaxJobs != 2 || len(asked.Min) != 4 {
		t.Fatalf("asked %+v", asked)
	}
	if len(plan.Routes) != 1 || len(plan.Left) != 1 || plan.Left[0].Stop != 1 || plan.Routes[0].Load.Weight != 80 {
		t.Fatalf("plan %+v", plan)
	}
	if saved, _ := routes.List(ctx); len(saved) != 0 {
		t.Fatal("a dry run saved something")
	}

	in.DryRun = false
	plan, err = routes.Plan(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	made := plan.Routes[0].Route
	saved, _ := routes.List(ctx)
	if len(saved) != 1 || made.Name != "Monday · Ann" || *made.Vehicle != "Van" || !made.Settings.AutoOptimize {
		t.Fatalf("saved %+v", saved)
	}
	// The order of the solver, not the order of the list.
	if got := []string{saved[0].Destinations[1].Alias, saved[0].Destinations[2].Alias}; got[0] != "C" || got[1] != "A" {
		t.Errorf("order %v", got)
	}
}

// greedy fills the carts one after another, up to their limits; the second one takes two at most.
type greedy struct{}

func (greedy) Solve(_ context.Context, p domain.Problem) (domain.Solution, error) {
	out := domain.Solution{Routes: make([][]int, len(p.Carts))}
	job := 0
	for i, cart := range p.Carts {
		room := cart.MaxJobs
		if i == 1 {
			room = min(room, 2)
		}
		for ; room > 0 && job < len(p.Jobs); room-- {
			out.Routes[i] = append(out.Routes[i], job)
			job++
		}
	}
	return out, nil
}

func TestEvenSharingNeverLeavesMoreBehind(t *testing.T) {
	routes := usecase.NewRoutes(memory.New(), time.Now, domain.NewDestination(0, "Start", "Depot", 29.76, -95.36), usecase.Services{Solver: greedy{}})
	in := usecase.PlanRequest{Name: "P", Date: "2026-12-07", StartMin: 540, EndMin: 1020, Balance: true, DryRun: true,
		Crewings: []usecase.Crewing{{Vehicle: "Big"}, {Vehicle: "Small"}}}
	for i := range 20 {
		in.Stops = append(in.Stops, domain.Arrival{Stop: domain.NewDestination(0, "s", "s", 29.8, -95.3-float64(i)/1000)})
	}
	plan, err := routes.Plan(context.Background(), in)
	if err != nil {
		t.Fatal(err)
	}
	// An even share is 12; the small cart takes 2, so the big one has to take the other 18.
	if len(plan.Left) != 0 {
		t.Fatalf("left behind %d", len(plan.Left))
	}
}

func TestPlanStartsEachVehicleAtItsOwnDepot(t *testing.T) {
	var asked domain.Problem
	// The first vehicle takes B, the second takes A: each from where it starts.
	solver := fixed{domain.Solution{Routes: [][]int{{1}, {0}}}, &asked}
	teamStart := domain.NewDestination(0, "Start", "Main depot", 29.76, -95.36)
	teamStart.IsDepot = true
	routes := usecase.NewRoutes(memory.New(), time.Now, teamStart, usecase.Services{Solver: solver})
	ctx := context.Background()
	second := 0
	stop := func(alias string, lat float64) domain.Arrival {
		return domain.Arrival{Stop: domain.NewDestination(0, alias, alias, lat, -95.36)}
	}
	in := usecase.PlanRequest{
		Name: "Monday", Date: "2026-12-07", StartMin: 540, EndMin: 1020, RoundTrip: true, DryRun: true,
		Depots:   []domain.Depot{{Address: " North depot ", Lat: 30.1, Lng: -95.4}},
		Crewings: []usecase.Crewing{{Vehicle: "Van"}, {Vehicle: "Truck", Depot: &second}},
		Stops:    []domain.Arrival{stop("A", 29.8), stop("B", 30.0)},
	}
	plan, err := routes.Plan(ctx, in)
	if err != nil {
		t.Fatal(err)
	}
	// Locations are the start of new routes, the depot, then the two stops.
	if asked.DepotCount() != 2 || asked.Carts[0].Depot != 0 || asked.Carts[1].Depot != 1 || len(asked.Min) != 4 {
		t.Fatalf("asked %+v", asked)
	}
	if asked.Km[1][2] < 30 || asked.Km[1][2] > 60 {
		t.Errorf("the depot is %.1f km from A, the matrix has it somewhere else", asked.Km[1][2])
	}
	if len(plan.Routes) != 2 || plan.Routes[0].Start != "Main depot" || plan.Routes[1].Start != "North depot" {
		t.Fatalf("plan %+v", plan)
	}
	if first := plan.Routes[1].Route.Destinations[0]; !first.IsDepot || first.Lat != 30.1 || first.Address != "North depot" {
		t.Errorf("the route starts at %+v", first)
	}
	if last := plan.Routes[1].Route.Destinations; last[len(last)-1].Alias != "A" {
		t.Errorf("destinations %+v", last)
	}

	in.DryRun = false
	if plan, err = routes.Plan(ctx, in); err != nil {
		t.Fatal(err)
	}
	saved, _ := routes.List(ctx)
	if len(saved) != 2 {
		t.Fatalf("saved %d routes", len(saved))
	}
	for _, r := range saved {
		if r.Destinations[0].ID == 0 || (r.Destinations[0].Address != "Main depot" && r.Destinations[0].Address != "North depot") {
			t.Errorf("the start of %q is %+v", r.Name, r.Destinations[0])
		}
	}
}

func TestPlanRefusesBadDepots(t *testing.T) {
	routes := usecase.NewRoutes(memory.New(), time.Now, domain.NewDestination(0, "Start", "Depot", 29.76, -95.36), usecase.Services{Solver: greedy{}})
	stops := []domain.Arrival{{Stop: domain.NewDestination(0, "s", "s", 29.8, -95.3)}}
	base := usecase.PlanRequest{Name: "P", Date: "2026-12-07", StartMin: 540, EndMin: 1020, DryRun: true, Stops: stops}
	elsewhere := 1
	tests := map[string]func(in *usecase.PlanRequest){
		"a vehicle at a depot nobody listed": func(in *usecase.PlanRequest) {
			in.Depots = []domain.Depot{{Address: "North", Lat: 30, Lng: -95}}
			in.Crewings = []usecase.Crewing{{Vehicle: "Van", Depot: &elsewhere}}
		},
		"a depot without an address": func(in *usecase.PlanRequest) {
			in.Depots = []domain.Depot{{Address: "  ", Lat: 30, Lng: -95}}
			in.Crewings = []usecase.Crewing{{Vehicle: "Van"}}
		},
		"too many depots": func(in *usecase.PlanRequest) {
			for range usecase.MaxDepots + 1 {
				in.Depots = append(in.Depots, domain.Depot{Address: "North", Lat: 30, Lng: -95})
			}
			in.Crewings = []usecase.Crewing{{Vehicle: "Van"}}
		},
	}
	for name, change := range tests {
		in := base
		change(&in)
		if _, err := routes.Plan(context.Background(), in); !errors.As(err, new(domain.RuleError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestPlanSendsPickupsAndDropoffsAsPairs(t *testing.T) {
	var asked domain.Problem
	routes := usecase.NewRoutes(memory.New(), time.Now, domain.NewDestination(0, "Start", "Depot", 29.76, -95.36), usecase.Services{Solver: fixed{domain.Solution{Routes: [][]int{{0, 2}}}, &asked}})
	end := func(alias, kind, pair string, weight float64) domain.Arrival {
		return domain.Arrival{
			Stop:    domain.NewDestination(0, alias, alias, 29.8, -95.3),
			Details: domain.StopEdit{StopType: &kind, Pair: &pair, Weight: &weight},
		}
	}
	plain := domain.Arrival{Stop: domain.NewDestination(0, "Plain", "Plain", 29.9, -95.3)}
	in := usecase.PlanRequest{Name: "P", Date: "2026-12-07", StartMin: 540, EndMin: 1020, DryRun: true,
		Crewings: []usecase.Crewing{{Vehicle: "Van"}},
		Stops:    []domain.Arrival{end("Fetch", "PICKUP", " a ", 30), plain, end("Leave", "DELIVERY", "a", 50)}}
	if _, err := routes.Plan(context.Background(), in); err != nil {
		t.Fatal(err)
	}
	// The label is trimmed; what is carried is the larger of the two loads.
	if len(asked.Pairs) != 1 || asked.Pairs[0].Pickup != 0 || asked.Pairs[0].Delivery != 2 || asked.Pairs[0].Load.Weight != 50 {
		t.Fatalf("pairs %+v", asked.Pairs)
	}
	for name, stops := range map[string][]domain.Arrival{
		"a pickup alone":          {end("Fetch", "PICKUP", "a", 1), plain},
		"a drop-off alone":        {end("Leave", "DELIVERY", "a", 1), plain},
		"two pickups of one pair": {end("F1", "PICKUP", "a", 1), end("F2", "PICKUP", "a", 1), end("Leave", "DELIVERY", "a", 1)},
	} {
		in.Stops = stops
		if _, err := routes.Plan(context.Background(), in); !errors.As(err, new(domain.RuleError)) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestPlanGivesEachVehicleTheSkillsOfItsDriverAndItself(t *testing.T) {
	var asked domain.Problem
	routes := usecase.NewRoutes(memory.New(), time.Now, domain.NewDestination(0, "Start", "Depot", 29.76, -95.36), usecase.Services{Solver: fixed{domain.Solution{Routes: [][]int{{0}, {}}}, &asked}})
	ctx := context.Background()
	for _, add := range []struct {
		kind, name string
		skills     []string
	}{{domain.Drivers, "Ann", []string{"Hazmat"}}, {domain.Vehicles, "Van", []string{"Fridge"}}, {domain.Vehicles, "Truck", nil}} {
		if _, err := routes.AddEntry(ctx, add.kind, domain.Vehicle{Name: add.name}); err != nil {
			t.Fatal(err)
		}
		if add.skills != nil {
			if _, err := routes.SetSkills(ctx, add.kind, add.name, add.skills); err != nil {
				t.Fatal(err)
			}
		}
	}
	ann := "Ann"
	asks := []string{"fridge", "Hazmat"}
	stop := domain.Arrival{Stop: domain.NewDestination(0, "Cold", "Cold", 29.8, -95.3), Details: domain.StopEdit{Skills: &asks}}
	in := usecase.PlanRequest{Name: "P", Date: "2026-12-07", StartMin: 540, EndMin: 1020, DryRun: true,
		Crewings: []usecase.Crewing{{Vehicle: "Van", Driver: &ann}, {Vehicle: "Truck"}},
		Stops:    []domain.Arrival{stop}}
	if _, err := routes.Plan(ctx, in); err != nil {
		t.Fatal(err)
	}
	if len(asked.Jobs[0].Skills) != 2 {
		t.Fatalf("the stop asks for %v", asked.Jobs[0].Skills)
	}
	if got := asked.Carts[0].Skills; len(domain.Missing(got, asks)) != 0 {
		t.Fatalf("the van with Ann has %v", got)
	}
	if got := asked.Carts[1].Skills; len(got) != 0 {
		t.Fatalf("the truck has %v", got)
	}
}

func TestRoutesStartFromAProfileAndKeepWhatTheyGot(t *testing.T) {
	routes := usecase.NewRoutes(memory.New(), time.Now, domain.NewDestination(0, "Start", "Depot", 29.76, -95.36), usecase.Services{})
	ctx := context.Background()
	settings := domain.DefaultSettings()
	settings.RoundTrip, settings.PreTripMinutes = false, 20
	if _, err := routes.AddProfile(ctx, domain.Profile{Name: "Early", RoutePrefix: "AM", Settings: settings}); err != nil {
		t.Fatal(err)
	}
	made, err := routes.Create(ctx, usecase.NewRoute{Name: "Monday", Date: "2026-12-07", StartMinutes: 480, Profile: "Early", KeepOrder: true})
	if err != nil {
		t.Fatal(err)
	}
	if made.Name != "AM Monday" || made.Settings.RoundTrip || made.Settings.PreTripMinutes != 20 || made.Settings.AutoOptimize {
		t.Fatalf("%q %+v", made.Name, made.Settings)
	}
	// The profile changes; the route made from it does not.
	settings.PreTripMinutes = 45
	if _, err := routes.SaveProfile(ctx, "Early", domain.Profile{Name: "Early", Settings: settings}); err != nil {
		t.Fatal(err)
	}
	again, _ := routes.Get(ctx, made.ID)
	if again.Settings.PreTripMinutes != 20 {
		t.Fatalf("the route followed the profile: %+v", again.Settings)
	}
	if _, err := routes.Create(ctx, usecase.NewRoute{Name: "X", Date: "2026-12-07", Profile: "Nobody"}); !errors.As(err, new(domain.NotFoundError)) {
		t.Fatalf("an unknown profile: %v", err)
	}
	// Without a profile the usual settings are used.
	plain, _ := routes.Create(ctx, usecase.NewRoute{Name: "Plain", Date: "2026-12-07"})
	if plain.Settings.PreTripMinutes != 0 || !plain.Settings.RoundTrip {
		t.Fatalf("%+v", plain.Settings)
	}
}
