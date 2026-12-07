// Who may use the application, and what a driver may see and do.
package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	Dispatcher = "dispatcher" // everything
	DriverRole = "driver"     // their own dispatched routes
)

type User struct {
	Login string
	Role  string
	// Driver is the name in the directory this account drives as; empty for a dispatcher.
	Driver string
	// Salt and Hash keep the password.
	Salt, Hash []byte
}

const (
	minPassword  = 8
	ErrNoUser    = NotFoundError("There is no such account")
	ErrNotDriven = RuleError("Report every destination before finishing the route")
)

// NormalLogin is how a login is stored and compared.
func NormalLogin(login string) string { return strings.ToLower(strings.TrimSpace(login)) }

// CheckPassword is what a new password has to satisfy.
func CheckPassword(password string) error {
	if n := utf8.RuneCountInString(password); n < minPassword || n > 200 {
		return RuleError("A password has from 8 to 200 characters")
	}
	return nil
}

// Check is what an account has to satisfy.
func (u User) Check(directory Directory) error {
	switch {
	case u.Login == "" || utf8.RuneCountInString(u.Login) > 100 || strings.ContainsAny(u.Login, " /"):
		return RuleError("A login is one word of up to 100 characters")
	case u.Role == Dispatcher && u.Driver == "":
		return nil
	case u.Role != DriverRole:
		return RuleError("An account is of a dispatcher or of a driver")
	case !slices.Contains(directory.Drivers, u.Driver):
		return RuleError("Choose a driver from the team")
	}
	return nil
}

// DrivenBy tells whether the route is in that driver's hands: assigned to them and sent.
func (r Route) DrivenBy(driver string) bool {
	return driver != "" && r.Driver != nil && *r.Driver == driver && r.DispatchedAt != nil
}

// ForDriver is what the driver needs on the road: who to see and what to bring, not what it
// is worth or how the office files it.
func (r Route) ForDriver() Route {
	out := r
	out.Contract, out.Facility, out.Share, out.Events = nil, nil, "", nil
	out.Custom = []Field{}
	out.Destinations = slices.Clone(r.Destinations)
	for i := range out.Destinations {
		d := &out.Destinations[i]
		d.Revenue, d.Cost, d.InvoiceNo = 0, 0, ""
	}
	return out
}

// DriverStatus is what a driver may set. Finishing needs every destination reported, so
// that nothing counts as done only because the day is over.
func (r *Route) DriverStatus(status string) error {
	switch status {
	case Started, Paused:
	case Completed:
		if slices.ContainsFunc(r.Destinations, func(d Destination) bool { return !d.IsDepot && !d.Reported() }) {
			return ErrNotDriven
		}
	default:
		return RuleError("A driver starts, pauses and finishes a route")
	}
	r.Status = status
	return nil
}
