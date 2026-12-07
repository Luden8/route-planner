package usecase_test

import (
	"context"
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
