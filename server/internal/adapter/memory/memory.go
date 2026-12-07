// Package memory is a repository without a database, for tests and quick runs.
package memory

import (
	"cmp"
	"context"
	"fmt"
	"maps"
	"slices"
	"sync"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

type state struct {
	routes   map[string]domain.Route
	lastID   int
	lastStop int64
}

type Repository struct {
	mu    sync.Mutex
	state state
}

var _ usecase.Repository = (*Repository)(nil)

func New() *Repository { return &Repository{state: state{routes: map[string]domain.Route{}}} }

// clone keeps callers from changing stored stops through a shared slice.
func clone(r domain.Route) domain.Route {
	r.Destinations = slices.Clone(r.Destinations)
	return r
}

func (m *Repository) List(context.Context) ([]domain.Route, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := []domain.Route{}
	for _, r := range m.state.routes {
		list = append(list, clone(r))
	}
	slices.SortFunc(list, func(a, b domain.Route) int {
		return cmp.Or(cmp.Compare(b.CreatedAt, a.CreatedAt), cmp.Compare(b.ID, a.ID))
	})
	return list, nil
}

func (s *state) get(id string) (domain.Route, error) {
	r, ok := s.routes[id]
	if !ok {
		return domain.Route{}, domain.ErrNoRoute
	}
	return clone(r), nil
}

func (m *Repository) Get(_ context.Context, id string) (domain.Route, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.state.get(id)
}

// Atomic works on a copy of the state and keeps it only on success.
func (m *Repository) Atomic(_ context.Context, fn func(usecase.Tx) error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	draft := m.state
	draft.routes = maps.Clone(m.state.routes)
	if err := fn(&tx{&draft}); err != nil {
		return err
	}
	m.state = draft
	return nil
}

type tx struct{ *state }

func (t *tx) ForUpdate(id string) (domain.Route, error) { return t.get(id) }
func (t *tx) Insert(r domain.Route) error               { t.routes[r.ID] = clone(r); return nil }
func (t *tx) Save(r domain.Route) error                 { return t.Insert(r) }
func (t *tx) Delete(id string) error                    { delete(t.routes, id); return nil }
func (t *tx) NewStopID() (int64, error)                 { t.lastStop++; return t.lastStop, nil }
func (t *tx) Empty() (bool, error)                      { return len(t.routes) == 0, nil }

func (t *tx) NewRouteID() (string, error) {
	t.lastID++
	return fmt.Sprintf("r%d", t.lastID), nil
}

func (t *tx) ReserveIDs(routes int, lastStop int64) error {
	t.lastID, t.lastStop = routes, lastStop
	return nil
}
