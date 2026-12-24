// The history of a route, told from the difference between two states of it. One place,
// so that no action can change a route without leaving a trace.
package domain

import (
	"fmt"
	"slices"
	"strings"
)

type Event struct {
	At   string // RFC 3339
	Kind string
	Text string
	By   string // who did it, if known
}

const maxEvents = 100

var visitWords = map[string]string{Pending: "Pending", Done: "Done", Failed: "Failed", Skipped: "Skipped"}

var statusWords = map[string]string{Planned: "Planned", Started: "Started", Paused: "Paused", Completed: "Completed"}

// Record adds what changed since before, done by that person. The oldest events are forgotten.
func (r *Route) Record(before Route, at, by string) {
	events := slices.Clone(r.Events)
	for _, e := range changes(before, *r) {
		e.At, e.By = at, by
		events = append(events, e)
	}
	r.Events = events[max(0, len(events)-maxEvents):]
}

func value(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

func minutesOf(v *int) int {
	if v == nil {
		return -1
	}
	return *v
}

func changes(a, b Route) (out []Event) {
	add := func(kind, format string, args ...any) {
		out = append(out, Event{Kind: kind, Text: fmt.Sprintf(format, args...)})
	}
	if a.Name != b.Name {
		add("route", "Renamed to “%s”", b.Name)
	}
	if a.Date != b.Date || a.StartMinutes != b.StartMinutes {
		add("schedule", "Start moved to %s %02d:%02d", b.Date, b.StartMinutes/60, b.StartMinutes%60)
	}
	for _, f := range []struct {
		label    string
		old, new *string
	}{
		{"User", a.Driver, b.Driver}, {"Vehicle", a.Vehicle, b.Vehicle}, {"Facility", a.Facility, b.Facility},
		{"Contract", a.Contract, b.Contract}, {"Customer", a.Customer, b.Customer}, {"Crew", a.Crew, b.Crew},
	} {
		switch {
		case value(f.old) == value(f.new):
		case f.new == nil:
			add("assignment", "%s unassigned", f.label)
		default:
			add("assignment", "%s assigned: %s", f.label, *f.new)
		}
	}
	switch {
	case a.DispatchedAt == nil && b.DispatchedAt != nil:
		add("dispatch", "Route dispatched")
	case a.DispatchedAt != nil && b.DispatchedAt == nil:
		add("dispatch", "Dispatch cancelled")
	case a.Locked != b.Locked && b.Locked:
		add("lock", "Route locked")
	case a.Locked != b.Locked:
		add("lock", "Route unlocked")
	}
	if a.Status != b.Status {
		add("status", "Status changed to %s", statusWords[b.Status])
	}
	if !a.Settings.Same(b.Settings) {
		add("settings", "Settings changed")
	}
	if !slices.Equal(a.Breaks, b.Breaks) {
		add("settings", "Breaks changed")
	}
	if (a.Share == "") != (b.Share == "") {
		if b.Share == "" {
			add("share", "Public link removed")
		} else {
			add("share", "Public link created")
		}
	}

	old := map[int64]Destination{}
	for _, d := range a.Destinations {
		old[d.ID] = d
	}
	var kept []int64
	for _, d := range b.Destinations {
		was, ok := old[d.ID]
		if !ok {
			add("stops", "Destination added: %s", d.Alias)
			continue
		}
		kept = append(kept, d.ID)
		delete(old, d.ID)
		if was.Lat != d.Lat || was.Lng != d.Lng {
			add("stops", "Destination relocated: %s", d.Alias)
		}
		if was.VisitStatus != d.VisitStatus {
			add("visit", "“%s” marked %s", d.Alias, visitWords[d.VisitStatus])
		}
		if minutesOf(was.ArrivedAt) != minutesOf(d.ArrivedAt) && d.ArrivedAt != nil {
			if _, late := timing(float64(*d.ArrivedAt), d.TimeWindows); late {
				add("late", "Late arrival at “%s”", d.Alias)
			}
		}
		if len(d.Notes) > len(was.Notes) {
			add("note", "Note added to “%s”", d.Alias)
		}
		if len(d.Notes) < len(was.Notes) {
			add("note", "Note removed from “%s”", d.Alias)
		}
		had := map[int64]bool{}
		for _, p := range was.Proofs {
			had[p.ID] = true
		}
		for _, p := range d.Proofs {
			switch {
			case had[p.ID]:
			case p.Kind == Signature:
				add("proof", "“%s” signed by %s", d.Alias, p.By)
			default:
				add("proof", "Photo added to “%s”", d.Alias)
			}
			delete(had, p.ID)
		}
		// A signature that gave way to a new one is not news of its own.
		if len(had) > 0 && len(d.Proofs) < len(was.Proofs) {
			add("proof", "Proof removed from “%s”", d.Alias)
		}
	}
	for _, d := range a.Destinations {
		if _, gone := old[d.ID]; gone {
			add("stops", "Destination removed: %s", d.Alias)
		}
	}
	var before []int64
	for _, d := range a.Destinations {
		if slices.Contains(kept, d.ID) {
			before = append(before, d.ID)
		}
	}
	if !slices.Equal(before, kept) {
		add("stops", "Order of destinations changed")
	}
	return out
}

// Priority is how much an event matters to someone watching all the routes: late arrivals, visits out of
// sequence, failed visits and paused routes are high; stops taken away or moved, skipped visits and cancelled
// dispatches are medium; the rest is low.
func (e Event) Priority() string {
	switch {
	case e.Kind == "late", e.Kind == "sequence", e.Kind == "visit" && strings.HasSuffix(e.Text, "marked Failed"):
		return "high"
	case e.Kind == "status" && strings.HasSuffix(e.Text, statusWords[Paused]):
		return "high"
	case e.Kind == "stops" && (strings.HasPrefix(e.Text, "Destination removed") || strings.HasPrefix(e.Text, "Destination relocated")),
		e.Kind == "visit" && strings.HasSuffix(e.Text, "marked Skipped"),
		e.Text == "Dispatch cancelled":
		return "medium"
	}
	return "low"
}
