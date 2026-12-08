package usecase_test

import (
	"context"
	"testing"
	"time"

	"routeplanner/internal/adapter/memory"
	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func TestLiveShowsWhoIsOnTheRoad(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 8, 12, 0, 0, 0, time.UTC)
	depot := domain.NewDestination(0, "Start", "Depot", 29.76, -95.36)
	depot.IsDepot = true
	routes := usecase.NewRoutes(memory.New(), func() time.Time { return now }, depot, usecase.Services{})
	create := func(name, date, status string) string {
		r, err := routes.Create(ctx, usecase.NewRoute{Name: name, Date: date, StartMinutes: 540})
		if err != nil {
			t.Fatal(err)
		}
		if status != domain.Planned {
			if _, err := routes.SetStatus(ctx, r.ID, status); err != nil {
				t.Fatal(err)
			}
		}
		return r.ID
	}
	moving := create("A moving", "2026-12-08", domain.Started)
	create("B paused since yesterday", "2026-12-07", domain.Paused)
	create("C forgotten", "2026-12-06", domain.Started)
	create("D not yet", "2026-12-08", domain.Planned)

	// The later position is the one shown, in whatever order they came.
	for _, second := range []int{40_000, 36_000} {
		if err := routes.AddTrack(ctx, moving, []domain.Fix{{Second: second, Lat: float64(second), Lng: 1}}); err != nil {
			t.Fatal(err)
		}
	}
	now = now.Add(90 * time.Second)
	live, err := routes.Live(ctx)
	if err != nil {
		t.Fatal(err)
	}
	if len(live) != 2 || live[0].Route.Name != "A moving" || live[1].Route.Name != "B paused since yesterday" {
		t.Fatalf("on the road: %+v", live)
	}
	if p := live[0].Position; p == nil || p.Second != 40_000 || live[0].Age == nil || *live[0].Age != 90*time.Second {
		t.Fatalf("position %+v, age %v", p, live[0].Age)
	}
	if live[1].Position != nil || live[1].Age != nil {
		t.Fatalf("heard from nobody, got %+v", live[1])
	}
}
