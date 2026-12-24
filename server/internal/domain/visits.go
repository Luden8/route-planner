// What happens at a destination: when it may be visited, what was reported and what was noted.
// Reports and notes are written while a route is being driven, so a lock does not forbid them.
package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	Pending = "pending"
	Done    = "done"
	Failed  = "failed"
	Skipped = "skipped"
)

const (
	maxWindows = 2
	// MaxNoteLength is counted in characters.
	MaxNoteLength = 2000
)

const ErrNoNote = NotFoundError("Note not found")

// TimeWindow is when a destination accepts the visit, in minutes from midnight of the route date.
// A window may lie on a later day: 1440 and more is the next day (Day 1), and so on.
type TimeWindow struct{ From, To int }

// MaxWindowDays is how many days from the route date a window may reach: Day 0 to Day 6.
const MaxWindowDays = 7

type Note struct {
	ID        int64
	Text      string
	CreatedAt string
}

// Reported tells whether the visit has an outcome. Such a stop keeps its place on the route.
func (d Destination) Reported() bool { return d.VisitStatus != Pending && d.VisitStatus != "" }

// Clock is an optional change of a reported time: Set is false to keep it, a nil Value clears it.
type Clock struct {
	Set   bool
	Value *int
}

// Report is the outcome of a visit and, if known, when the driver came and left.
type Report struct {
	Status            string
	Arrived, Departed Clock
}

// SetVisitStatus records the outcome of a visit. The first report starts a planned route,
// and a completed route with a pending stop is started again. A pending visit has no times.
func (r *Route) SetVisitStatus(stopID int64, report Report) error {
	status := report.Status
	i := r.indexOfStop(stopID)
	switch {
	case i < 0:
		return ErrNoStop
	case r.Destinations[i].IsDepot:
		return RuleError("The start has no visit status")
	}
	d := r.Destinations[i]
	if report.Arrived.Set {
		d.ArrivedAt = report.Arrived.Value
	}
	if report.Departed.Set {
		d.DepartedAt = report.Departed.Value
	}
	if status == Pending {
		d.ArrivedAt, d.DepartedAt, d.OutOfSequence = nil, nil, false
	}
	if d.ArrivedAt != nil && d.DepartedAt != nil && *d.DepartedAt < *d.ArrivedAt {
		return RuleError("The driver cannot leave before arriving")
	}
	d.VisitStatus = status
	r.Destinations[i] = d
	switch {
	case status != Pending && r.Status == Planned:
		r.Status = Started
	case status == Pending:
		r.reopen()
	}
	return nil
}

// reopen is for a route that gets something left to do.
func (r *Route) reopen() {
	if r.Status == Completed {
		r.Status = Started
	}
}

// checkWindows allows up to two windows that follow each other within the first MaxWindowDays days.
func checkWindows(windows []TimeWindow) error {
	if len(windows) > maxWindows {
		return RuleError("At most two time windows")
	}
	end := -1
	for _, w := range windows {
		switch {
		case w.From < 0 || w.To > MaxWindowDays*24*60-1:
			return RuleError("A time window lies within 7 days from the route date")
		case w.To <= w.From:
			return RuleError("A time window must end after it starts")
		case w.From <= end:
			return RuleError("Time windows must follow each other without overlapping")
		}
		end = w.To
	}
	return nil
}

func (r *Route) AddNote(stopID int64, text, createdAt string) error {
	i := r.indexOfStop(stopID)
	text = strings.TrimSpace(text)
	switch {
	case i < 0:
		return ErrNoStop
	case text == "":
		return RuleError("A note needs text")
	case utf8.RuneCountInString(text) > MaxNoteLength:
		return RuleError("The note is too long")
	}
	d := &r.Destinations[i]
	var last int64
	for _, n := range d.Notes {
		last = max(last, n.ID)
	}
	d.Notes = append(slices.Clone(d.Notes), Note{ID: last + 1, Text: text, CreatedAt: createdAt})
	return nil
}

func (r *Route) RemoveNote(stopID, noteID int64) error {
	i := r.indexOfStop(stopID)
	if i < 0 {
		return ErrNoStop
	}
	d := &r.Destinations[i]
	at := slices.IndexFunc(d.Notes, func(n Note) bool { return n.ID == noteID })
	if at < 0 {
		return ErrNoNote
	}
	d.Notes = slices.Delete(slices.Clone(d.Notes), at, at+1)
	return nil
}
