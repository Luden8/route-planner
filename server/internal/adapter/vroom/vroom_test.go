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
