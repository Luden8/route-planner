// Telling the customers of a route what is happening to their stop: the team writes messages once, and
// the route writes down each one that its changes call for. Nothing is handed to a provider of
// SMS or email yet; the history says what would have been sent.
package domain

import (
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// What can make a message go out.
const (
	NotifyScheduled = "scheduled" // the route is dispatched
	NotifyNextStop  = "next-stop" // the stop is the next one to visit
	NotifyEntered   = "geofence-entered"
	NotifyLeft      = "geofence-left"
	NotifyCompleted = "completed"
	NotifySkipped   = "skipped"
	NotifyFailed    = "failed"
)

var NotifyEvents = []string{NotifyScheduled, NotifyNextStop, NotifyEntered, NotifyLeft, NotifyCompleted, NotifySkipped, NotifyFailed}

const (
	ChannelSMS   = "sms"
	ChannelEmail = "email"
)

// What became of a message.
const (
	NotifyRecorded     = "recorded"      // written in full, with nobody to hand it to yet
	NotifyNoRecipient  = "no-recipient"  // the stop has no phone or email for the channel
	NotifyOutsideHours = "outside-hours" // not at this hour
)

const (
	maxTemplates     = 40
	MaxNotifyText    = 1000
	maxNotifySubject = 200
	maxNotifications = 200
	// DefaultFrom and DefaultTo are the hours of sending, minutes from midnight, until the team says otherwise.
	DefaultFrom = 8 * 60
	DefaultTo   = 20 * 60
)

// Template is a message for one event and one channel. An email has a subject too.
type Template struct {
	Event, Channel string
	Subject, Text  string
	Enabled        bool
}

// Notifications are what the team set once: the messages, and the hours in which they go out.
// A zero To is the default hours.
type Notifications struct {
	Templates []Template
	From, To  int
}

func (n Notifications) Hours() (from, to int) {
	if n.To == 0 {
		return DefaultFrom, DefaultTo
	}
	return n.From, n.To
}

// Notification is a message written for a stop of a route.
type Notification struct {
	ID      int64
	At      string // RFC 3339
	Event   string
	Channel string
	StopID  int64
	Alias   string
	To      string
	Subject string
	Text    string
	Status  string
}

var placeholder = regexp.MustCompile(`\{\{\s*([A-Za-z0-9_.]+)\s*\}\}`)

// Placeholders are what a message can say about the stop; custom_fields.<name> is a field of the stop.
var Placeholders = []string{
	"name", "first_name", "last_name", "email", "phone", "address", "alias",
	"order_no", "tracking_number", "invoice_no", "reference_no", "sequence_no",
	"weight", "cost", "cube", "pieces", "revenue",
	"arrival_time_formatted", "arrival_date_formatted", "projected_eta_time_formatted", "time_window_start", "time_window_end",
	"now_date", "now_time_formatted", "driver_name", "route_name", "tracking_link", "driver_rating_short_link",
}

const customPrefix = "custom_fields."

func knownPlaceholder(name string) bool {
	return slices.Contains(Placeholders, name) || (strings.HasPrefix(name, customPrefix) && len(name) > len(customPrefix))
}

// SetNotifications replaces the messages and the hours.
func (d *Directory) SetNotifications(n Notifications) error {
	if len(n.Templates) > maxTemplates {
		return RuleError(fmt.Sprintf("At most %d messages", maxTemplates))
	}
	seen := map[string]bool{}
	for i, t := range n.Templates {
		t.Subject, t.Text = strings.TrimSpace(t.Subject), strings.TrimSpace(t.Text)
		switch {
		case !slices.Contains(NotifyEvents, t.Event):
			return RuleError("Unknown event: " + t.Event)
		case t.Channel != ChannelSMS && t.Channel != ChannelEmail:
			return RuleError("The channel is sms or email")
		case seen[t.Event+"/"+t.Channel]:
			return RuleError("There is already a message for that event and channel")
		case t.Text == "":
			return RuleError("A message needs a text")
		case utf8.RuneCountInString(t.Text) > MaxNotifyText:
			return RuleError(fmt.Sprintf("The text is at most %d characters", MaxNotifyText))
		case utf8.RuneCountInString(t.Subject) > maxNotifySubject:
			return RuleError(fmt.Sprintf("The subject is at most %d characters", maxNotifySubject))
		case t.Channel == ChannelSMS && t.Subject != "":
			return RuleError("A text message has no subject")
		}
		for _, m := range placeholder.FindAllStringSubmatch(t.Subject+" "+t.Text, -1) {
			if !knownPlaceholder(m[1]) {
				return RuleError("Unknown variable: " + m[1])
			}
		}
		seen[t.Event+"/"+t.Channel] = true
		n.Templates[i] = t
	}
	from, to := n.Hours()
	if from < 0 || to > 24*60-1 || from >= to {
		return RuleError("The first hour must be before the last, within one day")
	}
	if n.To == 0 {
		n.From = 0
	}
	d.Notifications = n
	return nil
}

// trigger is a change of a route that calls for a message about one stop.
type trigger struct {
	event string
	stop  int // index in Destinations
}

func nextStop(r Route) int {
	return slices.IndexFunc(r.Destinations, func(d Destination) bool { return !d.IsDepot && !d.Reported() })
}

// triggers are the messages that what changed from before to r calls for. The events that r has
// beyond those of before tell an arrival the positions found from one the driver reported.
func (r Route) triggers(before Route) (out []trigger) {
	if r.Recurrence != nil {
		return nil
	}
	if before.DispatchedAt == nil && r.DispatchedAt != nil {
		for i, d := range r.Destinations {
			if !d.IsDepot && !d.Reported() {
				out = append(out, trigger{NotifyScheduled, i})
			}
		}
	}
	// A route completed in one go marks the stops that were left as done: nobody has been there.
	if r.Status == Completed && before.Status != Completed {
		return out
	}
	var fresh []Event
	if len(r.Events) > len(before.Events) {
		fresh = r.Events[len(before.Events):]
	}
	found := func(prefix, alias string) bool {
		return slices.ContainsFunc(fresh, func(e Event) bool {
			return e.Kind == "geofence" && strings.HasPrefix(e.Text, prefix+" “"+alias+"”")
		})
	}
	started := r.Status == Started && before.Status == Planned
	moved := started
	for i, d := range r.Destinations {
		if d.IsDepot {
			continue
		}
		was := before.indexOfStop(d.ID)
		if was < 0 {
			continue
		}
		b := before.Destinations[was]
		if b.ArrivedAt == nil && d.ArrivedAt != nil && found("Arrival at", d.Alias) {
			out = append(out, trigger{NotifyEntered, i})
		}
		if b.DepartedAt == nil && d.DepartedAt != nil && found("Departure from", d.Alias) {
			out = append(out, trigger{NotifyLeft, i})
		}
		if !b.Reported() && d.Reported() {
			moved = true
			switch d.VisitStatus {
			case Done:
				out = append(out, trigger{NotifyCompleted, i})
			case Skipped:
				out = append(out, trigger{NotifySkipped, i})
			case Failed:
				out = append(out, trigger{NotifyFailed, i})
			}
		}
	}
	if next := nextStop(r); moved && next >= 0 {
		if was := nextStop(before); started || was < 0 || before.Destinations[was].ID != r.Destinations[next].ID {
			out = append(out, trigger{NotifyNextStop, next})
		}
	}
	return out
}

// HasNotifications tells whether the change from before calls for any message, so that nobody has to
// look at the team's messages for the many changes that do not.
func (r Route) HasNotifications(before Route) bool { return len(r.triggers(before)) > 0 }

// Notify writes the messages that the change from before calls for, in the hours of sending.
// base is the address of the pages for customers, for the links in a message.
func (r *Route) Notify(before Route, n Notifications, base string, at time.Time) {
	calls := r.triggers(before)
	if len(calls) == 0 {
		return
	}
	var arrivals []int
	from, to := n.Hours()
	minute := at.Hour()*60 + at.Minute()
	stamp := at.UTC().Format(time.RFC3339)
	list := slices.Clone(r.Notifications)
	var id int64 = 1
	for _, e := range list {
		id = max(id, e.ID+1)
	}
	for _, c := range calls {
		for _, t := range n.Templates {
			if !t.Enabled || t.Event != c.event {
				continue
			}
			if arrivals == nil {
				arrivals = BuildSchedule(*r).Arrivals
			}
			d := r.Destinations[c.stop]
			e := Notification{ID: id, At: stamp, Event: t.Event, Channel: t.Channel, StopID: d.ID, Alias: d.Alias, Status: NotifyRecorded}
			id++
			e.To = d.Phone
			if t.Channel == ChannelEmail {
				e.To = d.Email
			}
			values := r.values(c.stop, arrivals[c.stop], at, base)
			e.Subject, e.Text = fill(t.Subject, values), fill(t.Text, values)
			switch {
			case e.To == "":
				e.Status = NotifyNoRecipient
			case minute < from || minute > to:
				e.Status = NotifyOutsideHours
			}
			list = append(list, e)
		}
	}
	r.Notifications = list[max(0, len(list)-maxNotifications):]
}

func fill(text string, values map[string]string) string {
	return placeholder.ReplaceAllStringFunc(text, func(m string) string { return values[placeholder.FindStringSubmatch(m)[1]] })
}

func clock12(minutes int) string {
	h := (minutes / 60) % 24
	return fmt.Sprintf("%d:%02d %s", h%12+12*btoi(h%12 == 0), minutes%60, [2]string{"AM", "PM"}[btoi(h >= 12)])
}

func btoi(b bool) int {
	if b {
		return 1
	}
	return 0
}

func number(v float64) string { return strconv.FormatFloat(v, 'f', -1, 64) }

// values are what a message can say about the stop with this index; planned is when the route plans to get there.
func (r Route) values(stop, planned int, at time.Time, base string) map[string]string {
	d := r.Destinations[stop]
	first, last, _ := strings.Cut(strings.TrimSpace(d.CustomerName), " ")
	arrival := planned
	if d.ArrivedAt != nil {
		arrival = *d.ArrivedAt
	}
	date := r.Date
	if t, err := time.Parse(time.DateOnly, r.Date); err == nil {
		date = t.Format("Jan 2, 2006")
	}
	v := map[string]string{
		"name": d.CustomerName, "first_name": first, "last_name": strings.TrimSpace(last), "email": d.Email, "phone": d.Phone,
		"address": d.Address, "alias": d.Alias, "order_no": d.OrderNo, "tracking_number": d.TrackingNumber, "invoice_no": d.InvoiceNo,
		"reference_no": d.ReferenceNo, "weight": number(d.Weight), "cost": number(d.Cost), "cube": number(d.Cube), "pieces": number(d.Pieces),
		"revenue": number(d.Revenue), "arrival_time_formatted": clock12(arrival), "arrival_date_formatted": date,
		"projected_eta_time_formatted": clock12(planned), "now_date": at.Format("Jan 2, 2006"), "now_time_formatted": clock12(at.Hour()*60 + at.Minute()),
		"route_name": r.Name, "tracking_link": link(base, "track", d.TrackingNumber), "driver_rating_short_link": link(base, "rate", d.TrackingNumber),
	}
	if r.Driver != nil {
		v["driver_name"] = *r.Driver
	}
	if len(d.TimeWindows) > 0 {
		v["time_window_start"], v["time_window_end"] = clock12(d.TimeWindows[0].From), clock12(d.TimeWindows[0].To)
	}
	n := 0
	for _, e := range r.Destinations[:stop+1] {
		if !e.IsDepot {
			n++
		}
	}
	v["sequence_no"] = strconv.Itoa(n)
	for _, f := range d.Custom {
		v[customPrefix+f.Name] = f.Value
	}
	return v
}
