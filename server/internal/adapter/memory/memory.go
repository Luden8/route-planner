// Package memory is a repository without a database, for tests and quick runs.
package memory

import (
	"cmp"
	"context"
	"fmt"
	"maps"
	"slices"
	"sync"
	"time"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

type session struct {
	login string
	until time.Time
}

type state struct {
	directory domain.Directory
	routes    map[string]domain.Route
	tracks    map[string][]domain.Fix
	lastID    int
	lastStop  int64
}

type Repository struct {
	mu    sync.Mutex
	state state
	// Accounts are not part of any transaction with routes.
	users    map[string]domain.User
	sessions map[string]session
}

var _ usecase.Repository = (*Repository)(nil)

func New() *Repository {
	return &Repository{
		state: state{routes: map[string]domain.Route{}, tracks: map[string][]domain.Fix{}},
		users: map[string]domain.User{}, sessions: map[string]session{},
	}
}

// clone keeps callers from changing stored stops through a shared slice.
func clone(r domain.Route) domain.Route {
	r.Destinations = slices.Clone(r.Destinations)
	r.Roads = slices.Clone(r.Roads)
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

func (m *Repository) Shared(_ context.Context, token string) (domain.Route, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, r := range m.state.routes {
		if r.Share == token {
			return clone(r), nil
		}
	}
	return domain.Route{}, domain.ErrNoRoute
}

func (m *Repository) Track(_ context.Context, id string) ([]domain.Fix, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]domain.Fix{}, m.state.tracks[id]...), nil
}

func (m *Repository) AddTrack(_ context.Context, id string, fixes []domain.Fix) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	track := append(slices.Clone(m.state.tracks[id]), fixes...)
	slices.SortStableFunc(track, func(a, b domain.Fix) int { return cmp.Compare(a.Second, b.Second) })
	m.state.tracks[id] = track
	return nil
}

func (m *Repository) Directory(context.Context) (domain.Directory, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.state.directory, nil
}

// Atomic works on a copy of the state and keeps it only on success.
func (m *Repository) Atomic(_ context.Context, fn func(usecase.Tx) error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	draft := m.state
	draft.routes = maps.Clone(m.state.routes)
	draft.tracks = maps.Clone(m.state.tracks)
	if err := fn(&tx{&draft}); err != nil {
		return err
	}
	m.state = draft
	return nil
}

type tx struct{ *state }

// The domain replaces the lists it changes, so sharing them with the stored state is safe.
func (t *tx) DirectoryForUpdate() (domain.Directory, error) { return t.directory, nil }
func (t *tx) SaveDirectory(d domain.Directory) error        { t.directory = d; return nil }

func (t *tx) ForUpdate(id string) (domain.Route, error) { return t.get(id) }
func (t *tx) Insert(r domain.Route) error               { t.routes[r.ID] = clone(r); return nil }
func (t *tx) Save(r domain.Route) error                 { return t.Insert(r) }
func (t *tx) Delete(id string) error {
	delete(t.routes, id)
	delete(t.tracks, id)
	return nil
}
func (t *tx) NewStopID() (int64, error) { t.lastStop++; return t.lastStop, nil }
func (t *tx) Empty() (bool, error)      { return len(t.routes) == 0, nil }

func (t *tx) NewRouteID() (string, error) {
	t.lastID++
	return fmt.Sprintf("r%d", t.lastID), nil
}

func (t *tx) ReserveIDs(routes int, lastStop int64) error {
	t.lastID, t.lastStop = routes, lastStop
	return nil
}
