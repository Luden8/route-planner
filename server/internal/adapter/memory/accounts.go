package memory

import (
	"cmp"
	"context"
	"maps"
	"slices"
	"time"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

var _ usecase.AccountStore = (*Repository)(nil)

func (m *Repository) Users(context.Context) ([]domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	return slices.SortedFunc(maps.Values(m.users), func(a, b domain.User) int { return cmp.Compare(a.Login, b.Login) }), nil
}

func (m *Repository) User(_ context.Context, login string) (domain.User, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	u, ok := m.users[login]
	if !ok {
		return domain.User{}, domain.ErrNoUser
	}
	return u, nil
}

func (m *Repository) SaveUser(_ context.Context, u domain.User) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.users[u.Login] = u
	return nil
}

func (m *Repository) DeleteUser(ctx context.Context, login string) error {
	m.mu.Lock()
	delete(m.users, login)
	m.mu.Unlock()
	return m.EndSessions(ctx, login)
}

func (m *Repository) SaveSession(_ context.Context, hash []byte, login string, until time.Time) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sessions[string(hash)] = session{login, until}
	return nil
}

func (m *Repository) Session(_ context.Context, hash []byte, now time.Time) (string, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[string(hash)]
	if !ok || now.After(s.until) {
		return "", domain.ErrNoUser
	}
	return s.login, nil
}

func (m *Repository) EndSessions(_ context.Context, login string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	maps.DeleteFunc(m.sessions, func(_ string, s session) bool { return s.login == login })
	return nil
}

func (m *Repository) EndSession(_ context.Context, hash []byte) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.sessions, string(hash))
	return nil
}
