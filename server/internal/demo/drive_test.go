package demo

import (
	"testing"

	"routeplanner/internal/domain"
)

func TestDayReportsEveryPendingDestinationInOrder(t *testing.T) {
	routes := Seed("2026-12-07", 25)
	var r domain.Route
	for _, candidate := range routes {
		if candidate.Status == domain.Started {
			r = candidate
		}
	}
	line := make([]domain.Point, len(r.Path()))
	for i, d := range r.Path() {
		line[i] = domain.Point{Lat: d.Lat, Lng: d.Lng}
	}
	moves := Day(r, line)
	var visited []int64
	last, fixes := 0, 0
	for _, m := range moves {
		if m.Second < last {
			t.Fatal("time runs backwards")
		}
		last = m.Second
		if m.Fix != nil {
			fixes++
			continue
		}
		visited = append(visited, m.Stop)
	}
	var pending []int64
	for _, d := range r.Destinations {
		if !d.IsDepot && !d.Reported() {
			pending = append(pending, d.ID)
		}
	}
	if len(pending) == 0 || len(visited) != len(pending) || visited[0] != pending[0] || fixes == 0 {
		t.Errorf("visited %v of %v, %d positions", visited, pending, fixes)
	}
}
