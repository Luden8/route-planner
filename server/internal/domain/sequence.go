// The order a driver visits the stops in, against the order the route plans. A stop reported while
// an earlier one is still to be visited is out of sequence; too many of those lower the adherence.
package domain

import (
	"fmt"
	"slices"
	"time"
)

const (
	// DefaultAdherence is the percentage below which the driver is told they fall behind the order.
	DefaultAdherence = 80
	// maxAlerts are kept on a route; the oldest are forgotten.
	maxAlerts = 20
	// adherenceEvery is how seldom a route is warned about low adherence.
	adherenceEvery = time.Hour
)

// DriverAlerts are what the team chose once: whether drivers are told about it, and from which
// percentage of adherence down. A nil Adherence is the default, 0 turns the low-adherence alert off.
type DriverAlerts struct {
	Voice     bool
	Adherence *int
}

// Threshold is the percentage of adherence under which a route is warned about.
func (a DriverAlerts) Threshold() int {
	if a.Adherence == nil {
		return DefaultAdherence
	}
	return *a.Adherence
}

func (d *Directory) SetAlerts(voice bool, adherence int) error {
	if adherence < 0 || adherence > 100 {
		return RuleError("The adherence is a percentage from 0 to 100")
	}
	d.Alerts = DriverAlerts{Voice: voice, Adherence: &adherence}
	return nil
}

// Alert is what a driver is told on the phone. It is shown and read aloud once.
type Alert struct {
	ID   int64
	At   string // RFC 3339
	Kind string // "sequence" or "adherence"
	Text string
}

// Adherence is the share of the visited stops that were visited in their place, in whole percent;
// false while nothing has been visited.
func (r Route) Adherence() (int, bool) {
	visited, out := 0, 0
	for _, d := range r.Destinations {
		if d.IsDepot || !d.Reported() {
			continue
		}
		visited++
		if d.OutOfSequence {
			out++
		}
	}
	if visited == 0 {
		return 0, false
	}
	return (visited - out) * 100 / visited, true
}

// CheckSequence is for a visit the driver has just reported: before is the route as it was. A stop that
// was pending and is reported while an earlier one is still pending is out of sequence; that is written
// to the history, and, if the team asked for it, told to the driver, with a warning when the adherence
// has fallen under the threshold (at most once an hour). A stop taken back to pending is in sequence again.
func (r *Route) CheckSequence(stopID int64, before Route, alerts DriverAlerts, at time.Time, by string) {
	i := r.indexOfStop(stopID)
	if i < 0 || r.Destinations[i].IsDepot {
		return
	}
	d := &r.Destinations[i]
	was := before.indexOfStop(stopID)
	if !d.Reported() {
		d.OutOfSequence = false
		return
	}
	if was < 0 || before.Destinations[was].Reported() {
		return // a phone that sends the same report twice, or changes done to failed, says nothing new
	}
	first := slices.IndexFunc(r.Destinations[:i], func(e Destination) bool { return !e.IsDepot && !e.Reported() })
	if first < 0 {
		return
	}
	d.OutOfSequence = true
	stamp := at.UTC().Format(time.RFC3339)
	r.Events = append(slices.Clone(r.Events), Event{At: stamp, Kind: "sequence", By: by,
		Text: fmt.Sprintf("Out of sequence: %s was visited before %s", d.Alias, r.Destinations[first].Alias)})
	if !alerts.Voice {
		return
	}
	r.tell("sequence", fmt.Sprintf("You visited '%s' out of sequence on route '%s'", d.Alias, r.Name), stamp)
	adherence, _ := r.Adherence()
	threshold := alerts.Threshold()
	if threshold == 0 || adherence >= threshold {
		return
	}
	if last, err := time.Parse(time.RFC3339, r.AdherenceAlertAt); err == nil && at.Sub(last) < adherenceEvery {
		return
	}
	r.AdherenceAlertAt = stamp
	r.Events = append(r.Events, Event{At: stamp, Kind: "sequence", By: by, Text: fmt.Sprintf("Low sequence adherence: %d%%", adherence)})
	r.tell("adherence", fmt.Sprintf("Your sequence adherence on route '%s' dropped to %d%% - you are falling behind the planned stop order", r.Name, adherence), stamp)
}

func (r *Route) tell(kind, text, at string) {
	var id int64 = 1
	for _, a := range r.Alerts {
		id = max(id, a.ID+1)
	}
	list := append(slices.Clone(r.Alerts), Alert{ID: id, At: at, Kind: kind, Text: text})
	r.Alerts = list[max(0, len(list)-maxAlerts):]
}
