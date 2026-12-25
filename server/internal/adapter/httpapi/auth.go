// Logging in, and who may call what. Roles are decided here, by the pattern of the matched
// route: what is not listed is for dispatchers only, so a new endpoint starts out closed.
package httpapi

import (
	"context"
	"net"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

const sessionCookie = "session"

type userKey struct{}

func userOf(ctx context.Context) domain.User {
	user, _ := ctx.Value(userKey{}).(domain.User)
	return user
}

// open is what needs no login.
func open(pattern string) bool {
	return pattern == "/auth/login" || strings.HasPrefix(pattern, "/shared/") || strings.HasPrefix(pattern, "/track/")
}

// allowed tells whether a signed-in account of that role may call the route.
func allowed(role, pattern string) bool {
	switch {
	case strings.HasPrefix(pattern, "/auth/"):
		return true
	case strings.HasPrefix(pattern, "/driver/"):
		return role == domain.DriverRole
	}
	return role == domain.Dispatcher
}

func token(r *http.Request) string {
	cookie, err := r.Cookie(sessionCookie)
	if err != nil {
		return ""
	}
	return cookie.Value
}

// guard runs after the route is matched.
func (h handler) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		pattern := strings.TrimPrefix(chi.RouteContext(r.Context()).RoutePattern(), basePath)
		if open(pattern) {
			next.ServeHTTP(w, r)
			return
		}
		user, err := h.accounts.Who(r.Context(), token(r))
		switch {
		case err != nil:
			writeJSON(w, http.StatusUnauthorized, Error{Error: "Log in first"})
		case !allowed(user.Role, pattern):
			writeJSON(w, http.StatusForbidden, Error{Error: "This account may not do that"})
		default:
			ctx := context.WithValue(r.Context(), userKey{}, user)
			next.ServeHTTP(w, r.WithContext(usecase.By(ctx, user.Login)))
		}
	})
}

func accountOut(u domain.User) Account {
	return Account{Login: u.Login, Role: Role(u.Role), Driver: u.Driver}
}

func (h handler) cookie(r *http.Request, value string, age int) *http.Cookie {
	return &http.Cookie{
		Name: sessionCookie, Value: value, Path: "/api", MaxAge: age,
		HttpOnly: true, SameSite: http.SameSiteStrictMode, Secure: h.behindProxy || r.TLS != nil,
	}
}

// visitor is the address a request comes from, by which wrong passwords are counted.
func (h handler) visitor(r *http.Request) string {
	if forwarded := r.Header.Values("X-Forwarded-For"); h.behindProxy && len(forwarded) > 0 {
		// What is before the last address is only what the visitor claims.
		addresses := strings.Split(forwarded[len(forwarded)-1], ",")
		return strings.TrimSpace(addresses[len(addresses)-1])
	}
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	return host
}

func (h handler) Login(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[LoginJSONBody](w, r)
	if !ok {
		return
	}
	secret, user, err := h.accounts.Login(r.Context(), body.Login, body.Password, h.visitor(r))
	if err != nil {
		fail(w, err)
		return
	}
	http.SetCookie(w, h.cookie(r, secret, 30*24*60*60))
	writeJSON(w, http.StatusOK, accountOut(user))
}

func (h handler) Logout(w http.ResponseWriter, r *http.Request) {
	if err := h.accounts.Logout(r.Context(), token(r)); err != nil {
		fail(w, err)
		return
	}
	http.SetCookie(w, h.cookie(r, "", -1))
	w.WriteHeader(http.StatusNoContent)
}

func (h handler) GetMe(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, accountOut(userOf(r.Context())))
}

func (h handler) ListUsers(w http.ResponseWriter, r *http.Request) {
	users, err := h.accounts.List(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]Account, len(users))
	for i, u := range users {
		out[i] = accountOut(u)
	}
	writeJSON(w, http.StatusOK, out)
}

func (h handler) SaveUser(w http.ResponseWriter, r *http.Request, login string) {
	body, ok := decode[SaveUserJSONBody](w, r)
	if !ok {
		return
	}
	user := domain.User{Login: login, Role: string(body.Role)}
	if body.Driver != nil {
		user.Driver = *body.Driver
	}
	password := ""
	if body.Password != nil {
		password = *body.Password
	}
	if err := h.accounts.Save(r.Context(), user, password); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h handler) RemoveUser(w http.ResponseWriter, r *http.Request, login string) {
	if domain.NormalLogin(login) == userOf(r.Context()).Login {
		fail(w, domain.RuleError("You cannot remove your own account"))
		return
	}
	if err := h.accounts.Remove(r.Context(), login); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
