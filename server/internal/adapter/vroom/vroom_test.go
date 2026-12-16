package vroom

import (
	"context"
	"os"
	"slices"
	"testing"

	"routeplanner/internal/domain"
)

// Needs the real solver: SOLVER_URL=http://127.0.0.1:54382 go test ./...
func TestSolve(t *testing.T) {
	url := os.Getenv("SOLVER_URL")
	if url == "" {
		t.Skip("SOLVER_URL is not set")
	}
	line := [][]float64{{0, 10, 20, 30, 30}, {10, 0, 10, 20, 20}, {20, 10, 0, 10, 10}, {30, 20, 10, 0, 0}, {30, 20, 10, 0, 0}}
	p := domain.Problem{
		Km: line, Min: line, StartMin: 540, EndMin: 1020, RoundTrip: true,
		Carts: []domain.Cart{{Capacity: domain.Load{Pieces: 2}, MaxJobs: 10}, {Capacity: domain.Load{Pieces: 2}, MaxJobs: 10}},
		Jobs: []domain.Job{
			{ServiceSeconds: 300, Load: domain.Load{Pieces: 1}, Priority: 1},
			{ServiceSeconds: 300, Load: domain.Load{Pieces: 1}, Priority: 1, Windows: []domain.TimeWindow{{From: 600, To: 660}}},
			{ServiceSeconds: 300, Load: domain.Load{Pieces: 1}, Priority: 1},
			{ServiceSeconds: 300, Load: domain.Load{Pieces: 5}, Priority: 1},
		},
	}
	got, err := New(url).Solve(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	if left := got.Leftover(len(p.Jobs)); !slices.Equal(left, []int{3}) {
		t.Fatalf("left %v, routes %v", left, got.Routes)
	}
	if p.WhyLeft(3) != "Too big for every vehicle" {
		t.Error(p.WhyLeft(3))
	}
}

// Two depots a long way apart: each vehicle takes the stops by its own depot.
func TestSolveFromSeveralDepots(t *testing.T) {
	url := os.Getenv("SOLVER_URL")
	if url == "" {
		t.Skip("SOLVER_URL is not set")
	}
	// Positions on a line: the depots at 0 and 100, then stops at 1, 2, 99 and 98.
	at := []float64{0, 100, 1, 2, 99, 98}
	line := make([][]float64, len(at))
	for i := range at {
		line[i] = make([]float64, len(at))
		for k := range at {
			line[i][k] = max(at[i]-at[k], at[k]-at[i])
		}
	}
	job := domain.Job{ServiceSeconds: 60, Priority: 1}
	p := domain.Problem{
		Km: line, Min: line, StartMin: 540, EndMin: 1020 * 2, RoundTrip: true, Depots: 2,
		Carts: []domain.Cart{{MaxJobs: 10, Depot: 0}, {MaxJobs: 10, Depot: 1}},
		Jobs:  []domain.Job{job, job, job, job},
	}
	got, err := New(url).Solve(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(got.Routes[0])
	slices.Sort(got.Routes[1])
	if !slices.Equal(got.Routes[0], []int{0, 1}) || !slices.Equal(got.Routes[1], []int{2, 3}) {
		t.Fatalf("routes %v", got.Routes)
	}
}

// A pickup and its drop-off are done by one vehicle, the pickup first, however far apart they are.
func TestSolveShipments(t *testing.T) {
	url := os.Getenv("SOLVER_URL")
	if url == "" {
		t.Skip("SOLVER_URL is not set")
	}
	// Positions on a line: the depots at 0 and 100, then stops at 99 (pickup), 1 (drop-off), 2 and 98.
	at := []float64{0, 100, 99, 1, 2, 98}
	line := make([][]float64, len(at))
	for i := range at {
		line[i] = make([]float64, len(at))
		for k := range at {
			line[i][k] = max(at[i]-at[k], at[k]-at[i])
		}
	}
	job := domain.Job{ServiceSeconds: 60, Priority: 1}
	p := domain.Problem{
		Km: line, Min: line, StartMin: 540, EndMin: 1020 * 2, Depots: 2,
		Carts: []domain.Cart{{MaxJobs: 10, Depot: 0}, {MaxJobs: 10, Depot: 1}},
		Jobs:  []domain.Job{job, job, job, job},
		Pairs: []domain.Pair{{Pickup: 0, Delivery: 1}},
	}
	got, err := New(url).Solve(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	for _, route := range got.Routes {
		pickup, dropoff := slices.Index(route, 0), slices.Index(route, 1)
		if (pickup < 0) != (dropoff < 0) || (pickup >= 0 && pickup > dropoff) {
			t.Fatalf("the pair is split or turned around: %v", got.Routes)
		}
	}
	if left := got.Leftover(len(p.Jobs)); len(left) != 0 {
		t.Fatalf("left %v", left)
	}
}

// A job that asks for skills goes only to a vehicle that has all of them, in any case; one that
// nobody can serve is left over.
func TestSolveSkills(t *testing.T) {
	url := os.Getenv("SOLVER_URL")
	if url == "" {
		t.Skip("SOLVER_URL is not set")
	}
	line := [][]float64{{0, 10, 20, 30, 40}, {10, 0, 10, 20, 30}, {20, 10, 0, 10, 20}, {30, 20, 10, 0, 10}, {40, 30, 20, 10, 0}}
	job := domain.Job{ServiceSeconds: 60, Priority: 1}
	cold, nobody := job, job
	cold.Skills = []string{"FRIDGE", "hazmat"}
	nobody.Skills = []string{"crane"}
	p := domain.Problem{
		Km: line, Min: line, StartMin: 540, EndMin: 2000, RoundTrip: true,
		// The first vehicle is nearest to everything, and the second is the one that can serve.
		Carts: []domain.Cart{{MaxJobs: 10}, {MaxJobs: 10, Skills: []string{"Fridge", "Hazmat", "extra"}}},
		Jobs:  []domain.Job{cold, job, nobody},
	}
	got, err := New(url).Solve(context.Background(), p)
	if err != nil {
		t.Fatal(err)
	}
	if !slices.Contains(got.Routes[1], 0) || slices.Contains(got.Routes[0], 0) {
		t.Fatalf("the job that asks for skills is not on the vehicle that has them: %v", got.Routes)
	}
	if left := got.Leftover(len(p.Jobs)); !slices.Equal(left, []int{2}) {
		t.Fatalf("left %v, want only the job that asks for a crane", left)
	}
}
