// Accounts, logging in and sessions.
package usecase

import (
	"context"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"errors"
	"slices"
	"sync"
	"time"

	"routeplanner/internal/domain"
)

// AccountStore is the storage port of accounts. Sessions are kept by the hash of their
// token, so that a copy of the database opens nothing.
type AccountStore interface {
	Users(ctx context.Context) ([]domain.User, error)
	// User returns domain.ErrNoUser for an unknown login.
	User(ctx context.Context, login string) (domain.User, error)
	SaveUser(ctx context.Context, user domain.User) error
	// DeleteUser also ends the sessions of that account.
	DeleteUser(ctx context.Context, login string) error
	SaveSession(ctx context.Context, hash []byte, login string, until time.Time) error
	// Session returns domain.ErrNoUser if there is none that is still valid.
	Session(ctx context.Context, hash []byte, now time.Time) (login string, err error)
	EndSessions(ctx context.Context, login string) error
	EndSession(ctx context.Context, hash []byte) error
}

const (
	// What OWASP asks of PBKDF2 with SHA-256.
	iterations = 600_000
	sessionFor = 30 * 24 * time.Hour
	// After this many wrong passwords from one place, a login waits.
	tries   = 5
	waiting = 5 * time.Minute

	ErrWrongPassword = domain.RuleError("Wrong login or password")
	ErrTooManyTries  = domain.RuleError("Too many wrong passwords: try again in a few minutes")
)

type Accounts struct {
	store     AccountStore
	directory func(context.Context) (domain.Directory, error)
	now       func() time.Time

	mu     sync.Mutex
	misses map[string]miss
}

type miss struct {
	count int
	last  time.Time
}

func NewAccounts(store AccountStore, directory func(context.Context) (domain.Directory, error), now func() time.Time) *Accounts {
	return &Accounts{store: store, directory: directory, now: now, misses: map[string]miss{}}
}

func hashPassword(password string, salt []byte) []byte {
	hash, err := pbkdf2.Key(sha256.New, password, salt, iterations, 32)
	if err != nil {
		panic(err) // only for impossible parameters
	}
	return hash
}

func tokenHash(token string) []byte {
	sum := sha256.Sum256([]byte(token))
	return sum[:]
}

// Login gives a session token. from tells where the attempt comes from.
func (a *Accounts) Login(ctx context.Context, login, password, from string) (token string, user domain.User, err error) {
	login = domain.NormalLogin(login)
	key := login + "\x00" + from
	a.mu.Lock()
	m := a.misses[key]
	a.mu.Unlock()
	if m.count >= tries && a.now().Sub(m.last) < waiting {
		return "", user, ErrTooManyTries
	}

	user, err = a.store.User(ctx, login)
	unknown := errors.Is(err, domain.ErrNoUser)
	if err != nil && !unknown {
		return "", user, err
	}
	// An unknown login costs the same work, so that the time taken does not tell which exist.
	right := subtle.ConstantTimeCompare(hashPassword(password, user.Salt), user.Hash) == 1
	a.mu.Lock()
	defer a.mu.Unlock()
	if unknown || !right {
		if a.now().Sub(m.last) >= waiting {
			m.count = 0
		}
		a.misses[key] = miss{m.count + 1, a.now()}
		return "", domain.User{}, ErrWrongPassword
	}
	delete(a.misses, key)
	token = rand.Text() + rand.Text()
	return token, user, a.store.SaveSession(ctx, tokenHash(token), user.Login, a.now().Add(sessionFor))
}

// Who is the account of a session token.
func (a *Accounts) Who(ctx context.Context, token string) (domain.User, error) {
	if token == "" {
		return domain.User{}, domain.ErrNoUser
	}
	login, err := a.store.Session(ctx, tokenHash(token), a.now())
	if err != nil {
		return domain.User{}, err
	}
	return a.store.User(ctx, login)
}

func (a *Accounts) Logout(ctx context.Context, token string) error {
	return a.store.EndSession(ctx, tokenHash(token))
}

func (a *Accounts) List(ctx context.Context) ([]domain.User, error) { return a.store.Users(ctx) }

// Save makes or changes an account. A new password ends the sessions it had; an empty one
// keeps the old, which a new account does not have.
func (a *Accounts) Save(ctx context.Context, user domain.User, password string) error {
	user.Login = domain.NormalLogin(user.Login)
	directory, err := a.directory(ctx)
	if err != nil {
		return err
	}
	if err := user.Check(directory); err != nil {
		return err
	}
	old, err := a.store.User(ctx, user.Login)
	switch {
	case errors.Is(err, domain.ErrNoUser):
		if password == "" {
			return domain.CheckPassword(password)
		}
	case err != nil:
		return err
	default:
		user.Salt, user.Hash = old.Salt, old.Hash
		if old.Role == domain.Dispatcher && user.Role != domain.Dispatcher {
			if err := a.keepADispatcher(ctx, old.Login); err != nil {
				return err
			}
		}
	}
	if password != "" {
		if err := domain.CheckPassword(password); err != nil {
			return err
		}
		user.Salt = []byte(rand.Text())
		user.Hash = hashPassword(password, user.Salt)
	}
	if err := a.store.SaveUser(ctx, user); err != nil {
		return err
	}
	if password != "" {
		return a.store.EndSessions(ctx, user.Login)
	}
	return nil
}

func (a *Accounts) keepADispatcher(ctx context.Context, leaving string) error {
	users, err := a.store.Users(ctx)
	if err != nil {
		return err
	}
	if !slices.ContainsFunc(users, func(u domain.User) bool { return u.Role == domain.Dispatcher && u.Login != leaving }) {
		return domain.RuleError("There has to be a dispatcher left")
	}
	return nil
}

func (a *Accounts) Remove(ctx context.Context, login string) error {
	user, err := a.store.User(ctx, domain.NormalLogin(login))
	if err != nil {
		return err
	}
	if user.Role == domain.Dispatcher {
		if err := a.keepADispatcher(ctx, user.Login); err != nil {
			return err
		}
	}
	return a.store.DeleteUser(ctx, user.Login)
}

// FirstDispatcher makes the account "admin" in a storage that has none, with the given
// password or one made up. It returns the password, or nothing if there were accounts.
func (a *Accounts) FirstDispatcher(ctx context.Context, password string) (string, error) {
	users, err := a.store.Users(ctx)
	if err != nil || len(users) > 0 {
		return "", err
	}
	if password == "" {
		password = rand.Text()[:14]
	}
	return password, a.Save(ctx, domain.User{Login: "admin", Role: domain.Dispatcher}, password)
}
