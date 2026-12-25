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
	// received is when the last positions of a route came in.
	received    map[string]time.Time
	pictures    map[int64]picture
	lastID      int
	lastStop    int64
	lastPicture int64
	contacts    map[int64]domain.Contact
	lastContact int64
	orders      map[int64]domain.Order
	lastOrder   int64
	territories map[int64]domain.Territory
	lastTerr    int64
}

type picture struct {
	route string
	domain.Picture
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
		state: state{routes: map[string]domain.Route{}, tracks: map[string][]domain.Fix{}, received: map[string]time.Time{}, pictures: map[int64]picture{}, contacts: map[int64]domain.Contact{}, orders: map[int64]domain.Order{}, territories: map[int64]domain.Territory{}},
		users: map[string]domain.User{}, sessions: map[string]session{},
	}
}

// clone keeps callers from changing stored stops through a shared slice.
func clone(r domain.Route) domain.Route {
	r.Destinations = slices.Clone(r.Destinations)
	r.Roads = slices.Clone(r.Roads)
	if r.Recurrence != nil {
		again := *r.Recurrence
		again.Rules, again.Exceptions, again.Generated = slices.Clone(again.Rules), slices.Clone(again.Exceptions), slices.Clone(again.Generated)
		r.Recurrence = &again
	}
	return r
}

func (m *Repository) List(context.Context) ([]domain.Route, error) { return m.routes(false), nil }

func (m *Repository) Templates(context.Context) ([]domain.Route, error) { return m.routes(true), nil }

func (m *Repository) routes(templates bool) []domain.Route {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := []domain.Route{}
	for _, r := range m.state.routes {
		if (r.Recurrence != nil) == templates {
			list = append(list, clone(r))
		}
	}
	slices.SortFunc(list, func(a, b domain.Route) int {
		return cmp.Or(cmp.Compare(b.CreatedAt, a.CreatedAt), cmp.Compare(b.ID, a.ID))
	})
	return list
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

func (m *Repository) Tracked(_ context.Context, number string) (domain.Route, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	var found *domain.Route
	for _, r := range m.state.routes {
		if r.Recurrence != nil || r.FindStop(number) < 0 {
			continue
		}
		if found == nil || r.Date > found.Date || (r.Date == found.Date && r.ID > found.ID) {
			found = &r
		}
	}
	if found == nil {
		return domain.Route{}, domain.ErrNoTracked
	}
	return clone(*found), nil
}

func (m *Repository) Track(_ context.Context, id string) ([]domain.Fix, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]domain.Fix{}, m.state.tracks[id]...), nil
}

func (m *Repository) AddTrack(_ context.Context, id string, fixes []domain.Fix, received time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	track := append(slices.Clone(m.state.tracks[id]), fixes...)
	slices.SortStableFunc(track, func(a, b domain.Fix) int { return cmp.Compare(a.Second, b.Second) })
	m.state.tracks[id] = track
	m.state.received[id] = received
	return nil
}

func (m *Repository) OnTheRoad(_ context.Context, since string) ([]domain.Route, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	list := []domain.Route{}
	for _, r := range m.state.routes {
		if (r.Status == domain.Started || r.Status == domain.Paused) && r.Date >= since {
			list = append(list, clone(r))
		}
	}
	return list, nil
}

func (m *Repository) LastPositions(_ context.Context, ids []string) (map[string]domain.Position, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	positions := map[string]domain.Position{}
	for _, id := range ids {
		if track := m.state.tracks[id]; len(track) > 0 {
			positions[id] = domain.Position{Fix: track[len(track)-1], Received: m.state.received[id]}
		}
	}
	return positions, nil
}

func (m *Repository) Directory(context.Context) (domain.Directory, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return m.state.directory, nil
}

func (m *Repository) Picture(_ context.Context, route string, id int64) (domain.Picture, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if p, ok := m.state.pictures[id]; ok && p.route == route {
		return p.Picture, nil
	}
	return domain.Picture{}, domain.ErrNoProof
}

func (m *Repository) Contacts(context.Context) ([]domain.Contact, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.SortedFunc(maps.Values(m.state.contacts), func(a, b domain.Contact) int { return cmp.Compare(a.ID, b.ID) }), nil
}

func (m *Repository) Orders(context.Context) ([]domain.Order, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.SortedFunc(maps.Values(m.state.orders), func(a, b domain.Order) int { return cmp.Compare(a.ID, b.ID) }), nil
}

func (m *Repository) Territories(context.Context) ([]domain.Territory, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.SortedFunc(maps.Values(m.state.territories), func(a, b domain.Territory) int { return cmp.Compare(a.ID, b.ID) }), nil
}

// Atomic works on a copy of the state and keeps it only on success.
func (m *Repository) Atomic(_ context.Context, fn func(usecase.Tx) error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	draft := m.state
	draft.routes = maps.Clone(m.state.routes)
	draft.tracks = maps.Clone(m.state.tracks)
	draft.received = maps.Clone(m.state.received)
	draft.pictures = maps.Clone(m.state.pictures)
	draft.contacts = maps.Clone(m.state.contacts)
	draft.orders = maps.Clone(m.state.orders)
	draft.territories = maps.Clone(m.state.territories)
	if err := fn(&tx{&draft}); err != nil {
		return err
	}
	m.state = draft
	return nil
}

type tx struct{ *state }

// The domain replaces the lists it changes, so sharing them with the stored state is safe.
func (t *tx) Directory() (domain.Directory, error)          { return t.directory, nil }
func (t *tx) DirectoryForUpdate() (domain.Directory, error) { return t.directory, nil }
func (t *tx) SaveDirectory(d domain.Directory) error        { t.directory = d; return nil }

func (t *tx) ForUpdate(id string) (domain.Route, error) { return t.get(id) }
func (t *tx) MadeFrom(templateID string) (out []domain.Route, _ error) {
	for _, r := range t.routes {
		if r.TemplateID == templateID {
			out = append(out, clone(r))
		}
	}
	slices.SortFunc(out, func(a, b domain.Route) int { return cmp.Compare(a.ID, b.ID) })
	return out, nil
}

func (t *tx) Insert(r domain.Route) error { t.routes[r.ID] = clone(r); return nil }
func (t *tx) Save(r domain.Route) error   { return t.Insert(r) }
func (t *tx) Delete(id string) error {
	delete(t.routes, id)
	delete(t.tracks, id)
	delete(t.received, id)
	maps.DeleteFunc(t.pictures, func(_ int64, p picture) bool { return p.route == id })
	return nil
}
func (t *tx) NewPictureID() (int64, error) { t.lastPicture++; return t.lastPicture, nil }
func (t *tx) SavePicture(route string, id int64, p domain.Picture) error {
	t.pictures[id] = picture{route, p}
	return nil
}
func (t *tx) DeletePicture(id int64) error { delete(t.pictures, id); return nil }
func (t *tx) NewContactID() (int64, error) { t.lastContact++; return t.lastContact, nil }
func (t *tx) AddContact(c domain.Contact) error {
	t.contacts[c.ID] = c
	return nil
}
func (t *tx) UpdateContact(c domain.Contact) error {
	if _, ok := t.contacts[c.ID]; !ok {
		return domain.ErrNoContact
	}
	return t.AddContact(c)
}
func (t *tx) RemoveContacts(ids []int64) error {
	for _, id := range ids {
		delete(t.contacts, id)
	}
	return nil
}
func (t *tx) NewOrderID() (int64, error) { t.lastOrder++; return t.lastOrder, nil }
func (t *tx) AddOrder(o domain.Order) error {
	t.orders[o.ID] = o
	return nil
}
func (t *tx) OrderForUpdate(id int64) (domain.Order, error) {
	o, ok := t.orders[id]
	if !ok {
		return o, domain.ErrNoTracked
	}
	return o, nil
}
func (t *tx) UpdateOrder(o domain.Order) error {
	if _, ok := t.orders[o.ID]; !ok {
		return domain.ErrNoTracked
	}
	return t.AddOrder(o)
}
func (t *tx) RemoveOrders(ids []int64) error {
	for _, id := range ids {
		delete(t.orders, id)
	}
	return nil
}
func (t *tx) Territories() ([]domain.Territory, error) {
	return slices.SortedFunc(maps.Values(t.territories), func(a, b domain.Territory) int { return cmp.Compare(a.ID, b.ID) }), nil
}
func (t *tx) NewTerritoryID() (int64, error) { t.lastTerr++; return t.lastTerr, nil }
func (t *tx) AddTerritory(v domain.Territory) error {
	t.territories[v.ID] = v
	return nil
}
func (t *tx) UpdateTerritory(v domain.Territory) error {
	if _, ok := t.territories[v.ID]; !ok {
		return domain.ErrNoTerritory
	}
	return t.AddTerritory(v)
}
func (t *tx) RemoveTerritories(ids []int64) error {
	for _, id := range ids {
		delete(t.territories, id)
	}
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
