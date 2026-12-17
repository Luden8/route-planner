package domain

import (
	"fmt"
	"reflect"
	"slices"
	"strings"
	"time"
)

// A route template is a route that is never driven: it makes routes on the days its schedule says.
const (
	Daily    = "daily"
	Weekly   = "weekly"
	Monthly  = "monthly"
	Annually = "annually"

	MaxRecurrenceRules = 10
	MaxExceptions      = 100
	MaxAdvanceDays     = 90
	// DefaultAdvanceDays is how far ahead a new template makes its routes.
	DefaultAdvanceDays = 7
	MaxEvery           = 365
	// PreviewDays is how far ahead the schedule is shown.
	PreviewDays = 60
)

var Frequencies = []string{Daily, Weekly, Monthly, Annually}

// RecurrenceRule repeats the template every Every days, weeks, months or years, counting from From, until To
// (or for ever).
type RecurrenceRule struct {
	From, To  string // YYYY-MM-DD; To is ignored when Forever
	Forever   bool
	Frequency string
	Every     int
	Active    bool
}

// Exception is a day that makes no routes.
type Exception struct {
	Date   string
	Active bool
}

type Recurrence struct {
	Rules      []RecurrenceRule
	Exceptions []Exception
	// AdvanceDays is how many days ahead of today the routes are made.
	AdvanceDays int
	// Generated are the days that already have a route, so that a removed one does not come back.
	Generated []string
}

func NewRecurrence() *Recurrence { return &Recurrence{AdvanceDays: DefaultAdvanceDays} }

func parseDay(s string) (time.Time, bool) {
	t, err := time.Parse(time.DateOnly, s)
	return t, err == nil
}

// Validate refuses what makes no sense, saying why.
func (s Recurrence) Validate() error {
	switch {
	case len(s.Rules) > MaxRecurrenceRules:
		return RuleError(fmt.Sprintf("At most %d rules", MaxRecurrenceRules))
	case len(s.Exceptions) > MaxExceptions:
		return RuleError(fmt.Sprintf("At most %d exceptions", MaxExceptions))
	case s.AdvanceDays < 0 || s.AdvanceDays > MaxAdvanceDays:
		return RuleError(fmt.Sprintf("Routes are made 0 to %d days ahead", MaxAdvanceDays))
	}
	for i, r := range s.Rules {
		from, ok := parseDay(r.From)
		switch {
		case !ok:
			return RuleError(fmt.Sprintf("Rule %d needs a start date", i+1))
		case !slices.Contains(Frequencies, r.Frequency):
			return RuleError(fmt.Sprintf("Rule %d repeats daily, weekly, monthly or annually", i+1))
		case r.Every < 1 || r.Every > MaxEvery:
			return RuleError(fmt.Sprintf("Rule %d repeats every 1 to %d", i+1, MaxEvery))
		}
		if !r.Forever {
			if to, ok := parseDay(r.To); !ok || to.Before(from) {
				return RuleError(fmt.Sprintf("Rule %d must end on or after its start", i+1))
			}
		}
	}
	for _, e := range s.Exceptions {
		if _, ok := parseDay(e.Date); !ok {
			return RuleError("An exception needs a date")
		}
	}
	return nil
}

// runs tells whether a rule makes a route on that day.
func (r RecurrenceRule) runs(day time.Time) bool {
	from, ok := parseDay(r.From)
	if !ok || !r.Active || day.Before(from) {
		return false
	}
	if !r.Forever {
		if to, ok := parseDay(r.To); !ok || day.After(to) {
			return false
		}
	}
	days := int(day.Sub(from).Hours()/24 + 0.5)
	switch r.Frequency {
	case Daily:
		return days%r.Every == 0
	case Weekly:
		return days%(7*r.Every) == 0
	case Monthly:
		months := (day.Year()-from.Year())*12 + int(day.Month()-from.Month())
		return day.Day() == from.Day() && months%r.Every == 0
	case Annually:
		return day.Month() == from.Month() && day.Day() == from.Day() && (day.Year()-from.Year())%r.Every == 0
	}
	return false
}

// Runs tells whether the schedule makes a route on that day: some rule says so and no exception forbids it.
func (s Recurrence) Runs(date string) bool {
	day, ok := parseDay(date)
	if !ok {
		return false
	}
	for _, e := range s.Exceptions {
		if e.Active && e.Date == date {
			return false
		}
	}
	return slices.ContainsFunc(s.Rules, func(r RecurrenceRule) bool { return r.runs(day) })
}

// Upcoming are the days from today on, as many as asked, on which the schedule makes a route.
func (s Recurrence) Upcoming(today string, days int) []string {
	start, ok := parseDay(today)
	if !ok {
		return nil
	}
	out := []string{}
	for i := range days {
		if date := start.AddDate(0, 0, i).Format(time.DateOnly); s.Runs(date) {
			out = append(out, date)
		}
	}
	return out
}

// Due are the days within the advance that run and have no route yet.
func (s Recurrence) Due(today string) []string {
	return slices.DeleteFunc(s.Upcoming(today, s.AdvanceDays+1), func(date string) bool { return slices.Contains(s.Generated, date) })
}

// Made notes that the days have their routes, and forgets the old ones.
func (s *Recurrence) Made(today string, dates ...string) {
	s.Generated = append(s.Generated, dates...)
	s.Generated = slices.DeleteFunc(s.Generated, func(d string) bool { return d < today && !slices.Contains(dates, d) && d < shiftDay(today, -30) })
	slices.Sort(s.Generated)
	s.Generated = slices.Compact(s.Generated)
}

func shiftDay(date string, days int) string {
	day, ok := parseDay(date)
	if !ok {
		return date
	}
	return day.AddDate(0, 0, days).Format(time.DateOnly)
}

// Summary is the schedule in a few words, like "every 2 weeks".
func (s Recurrence) Summary() string {
	var parts []string
	for _, r := range s.Rules {
		unit := map[string]string{Daily: "day", Weekly: "week", Monthly: "month", Annually: "year"}[r.Frequency]
		if r.Every == 1 {
			parts = append(parts, "every "+unit)
		} else {
			parts = append(parts, fmt.Sprintf("every %d %ss", r.Every, unit))
		}
	}
	return strings.Join(parts, ", ")
}

// Follows tells whether a route made from a template still takes its changes: it is dated today or later and
// nothing was done to it yet.
func (r Route) Follows(today string) bool {
	return r.TemplateID != "" && r.Date >= today && r.Status == Planned && !r.Locked && r.DispatchedAt == nil &&
		!slices.ContainsFunc(r.Destinations, func(d Destination) bool { return d.Reported() })
}

// TakeFrom makes the route what its template is, with new ids for the stops; the name, day and history stay.
func (r *Route) TakeFrom(t Route, stopIDs []int64) {
	r.StartMinutes, r.Settings = t.StartMinutes, t.Settings
	r.Driver, r.Vehicle, r.Facility, r.Contract, r.Customer, r.Crew = t.Driver, t.Vehicle, t.Facility, t.Contract, t.Customer, t.Crew
	r.Equipment, r.Custom, r.Breaks = slices.Clone(t.Equipment), slices.Clone(t.Custom), slices.Clone(t.Breaks)
	r.Roads = nil
	r.Destinations = slices.Clone(t.Destinations)
	for i := range r.Destinations {
		r.Destinations[i].ID = stopIDs[i]
		r.Destinations[i].Notes, r.Destinations[i].Proofs = []Note{}, []Proof{}
	}
}

// SameWork tells whether two versions of a route have the same stops, settings and assignments:
// what a route made from it would copy.
func (r Route) SameWork(o Route) bool {
	r.Recurrence, o.Recurrence, r.Events, o.Events, r.Roads, o.Roads = nil, nil, nil, nil, nil, nil
	return reflect.DeepEqual(r, o)
}
