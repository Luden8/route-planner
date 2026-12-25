package domain

import (
	"strings"
	"testing"
	"time"
)

var tenAM = time.Date(2026, 12, 25, 10, 0, 0, 0, time.UTC)

// customers is a route of two stops whose customers can be reached: A by phone and email, B by phone only.
func customers() (Route, []int64) {
	r, ids := stopsOf(2)
	r.Name, r.Date, r.Status = "North", "2026-12-25", Planned
	driver := "Ann"
	r.Driver = &driver
	r.Destinations[1].CustomerName, r.Destinations[1].Phone, r.Destinations[1].Email = "Jo Smith", "+1 555 0100", "jo@example.com"
	r.Destinations[2].CustomerName, r.Destinations[2].Phone = "Bo", "+1 555 0101"
	return r, ids
}

func everything(text string) Notifications {
	var n Notifications
	for _, e := range NotifyEvents {
		n.Templates = append(n.Templates, Template{Event: e, Channel: ChannelSMS, Text: e + ": {{first_name}} at {{alias}}", Enabled: true})
	}
	n.Templates = append(n.Templates, Template{Event: NotifyCompleted, Channel: ChannelEmail, Subject: "Delivered to {{name}}", Text: text, Enabled: true})
	return n
}

func notify(r *Route, before Route, n Notifications, at time.Time) []string {
	known := len(r.Notifications)
	r.Notify(before, n, "", at)
	var out []string
	for _, e := range r.Notifications[known:] {
		out = append(out, e.Event+"/"+e.Channel+"/"+e.Alias+"/"+e.Status)
	}
	return out
}

func TestDispatchTellsEveryStopThatIsStillToCome(t *testing.T) {
	r, _ := customers()
	before := snap(r)
	today := "2026-12-25"
	r.DispatchedAt = &today
	got := strings.Join(notify(&r, before, everything("x"), tenAM), " ")
	if got != "scheduled/sms/A/recorded scheduled/sms/B/recorded" {
		t.Fatal(got)
	}
	if r.Notifications[0].Text != "scheduled: Jo at A" || r.Notifications[0].To != "+1 555 0100" {
		t.Fatalf("%+v", r.Notifications[0])
	}
}

func TestAVisitTellsTheCustomerAndTheNextOne(t *testing.T) {
	r, ids := customers()
	before := snap(r)
	_ = r.SetVisitStatus(ids[0], Report{Status: Done})
	got := strings.Join(notify(&r, before, everything("Thanks {{first_name}}, {{order_no}}"), tenAM), " ")
	want := "completed/sms/A/recorded completed/email/A/recorded next-stop/sms/B/recorded"
	if got != want {
		t.Fatalf("got %s", got)
	}
	email := r.Notifications[1]
	if email.To != "jo@example.com" || email.Subject != "Delivered to Jo Smith" || email.Text != "Thanks Jo, " {
		t.Fatalf("%+v", email)
	}
	// Failing and skipping name their own events; the last stop has no next one.
	for status, event := range map[string]string{Failed: "failed/sms/B/recorded", Skipped: "skipped/sms/B/recorded"} {
		again, _ := customers()
		_ = again.SetVisitStatus(ids[0], Report{Status: Done})
		earlier := snap(again)
		_ = again.SetVisitStatus(ids[1], Report{Status: status})
		if got := strings.Join(notify(&again, earlier, everything("x"), tenAM), " "); got != event {
			t.Errorf("%s: %s", status, got)
		}
	}
}

func TestStartingTheRouteTellsTheFirstStop(t *testing.T) {
	r, _ := customers()
	before := snap(r)
	r.SetStatus(Started)
	if got := strings.Join(notify(&r, before, everything("x"), tenAM), " "); got != "next-stop/sms/A/recorded" {
		t.Fatal(got)
	}
}

func TestCompletingTheRouteInOneGoTellsNobodyAboutVisitsThatDidNotHappen(t *testing.T) {
	r, _ := customers()
	r.SetStatus(Started)
	before := snap(r)
	r.SetStatus(Completed)
	if got := notify(&r, before, everything("x"), tenAM); len(got) != 0 {
		t.Fatal(got)
	}
}

func TestPositionsTellArrivalsAndDeparturesButAHandReportedTimeDoesNot(t *testing.T) {
	r, _ := customers()
	stop := r.Destinations[1]
	track := []Fix{at(32400, stop.Lat), at(32460, stop.Lat), at(32700, 29.9)}
	before := snap(r)
	r.DetectVisits(track, ofTeam(60), "t", "driver")
	got := strings.Join(notify(&r, before, everything("x"), tenAM), " ")
	if got != "geofence-entered/sms/A/recorded geofence-left/sms/A/recorded" {
		t.Fatal(got)
	}
	by, _ := customers()
	before = snap(by)
	nine := 540
	by.Destinations[1].ArrivedAt = &nine
	if got := notify(&by, before, everything("x"), tenAM); len(got) != 0 {
		t.Fatalf("a time written by hand: %v", got)
	}
}

func TestAMessageIsWrittenEvenWhenItCannotGoOut(t *testing.T) {
	r, ids := customers()
	before := snap(r)
	_ = r.SetVisitStatus(ids[1], Report{Status: Done})
	// Stop B has a phone but no email; the email template is for completed. The visit started the route,
	// and A is still the next stop.
	if got := strings.Join(notify(&r, before, everything("x"), tenAM), " "); got != "completed/sms/B/recorded completed/email/B/no-recipient next-stop/sms/A/recorded" {
		t.Fatal(got)
	}
	late, _ := customers()
	before = snap(late)
	_ = late.SetVisitStatus(ids[0], Report{Status: Done})
	night := time.Date(2026, 12, 25, 21, 0, 0, 0, time.UTC)
	got := strings.Join(notify(&late, before, everything("x"), night), " ")
	if !strings.Contains(got, "completed/sms/A/outside-hours") || strings.Contains(got, "recorded") {
		t.Fatal(got)
	}
}

func TestOnlyEnabledMessagesOfTheEventAreWritten(t *testing.T) {
	r, ids := customers()
	before := snap(r)
	_ = r.SetVisitStatus(ids[0], Report{Status: Done})
	n := everything("x")
	for i := range n.Templates {
		n.Templates[i].Enabled = n.Templates[i].Event == NotifyNextStop
	}
	if got := strings.Join(notify(&r, before, n, tenAM), " "); got != "next-stop/sms/B/recorded" {
		t.Fatal(got)
	}
}

func TestVariablesAreFilled(t *testing.T) {
	r, ids := customers()
	r.Destinations[1].TimeWindows = []TimeWindow{{From: 600, To: 660}}
	r.Destinations[1].Custom = []Field{{Name: "gate", Value: "7"}}
	r.Destinations[1].OrderNo = "O-9"
	before := snap(r)
	_ = r.SetVisitStatus(ids[0], Report{Status: Done})
	text := "{{name}}|{{last_name}}|{{ order_no }}|{{sequence_no}}|{{time_window_start}}-{{time_window_end}}|{{driver_name}}|{{route_name}}|{{arrival_date_formatted}}|{{now_time_formatted}}|{{custom_fields.gate}}|{{custom_fields.none}}|{{nope}}"
	r.Notify(before, Notifications{Templates: []Template{{Event: NotifyCompleted, Channel: ChannelSMS, Text: text, Enabled: true}}}, "", tenAM)
	want := "Jo Smith|Smith|O-9|1|10:00 AM-11:00 AM|Ann|North|Dec 25, 2026|10:00 AM|7||"
	// A variable that has no value says nothing.
	if got := r.Notifications[0].Text; got != want {
		t.Fatalf("%q", got)
	}
}

func TestMessagesAreCheckedWhenTheTeamSavesThem(t *testing.T) {
	var d Directory
	ok := Template{Event: NotifyCompleted, Channel: ChannelSMS, Text: "Hi {{first_name}} {{custom_fields.gate}}", Enabled: true}
	cases := map[string]Notifications{
		"Unknown event":          {Templates: []Template{{Event: "arrived", Channel: ChannelSMS, Text: "x"}}},
		"sms or email":           {Templates: []Template{{Event: NotifyFailed, Channel: "voice", Text: "x"}}},
		"already a message":      {Templates: []Template{ok, ok}},
		"needs a text":           {Templates: []Template{{Event: NotifyFailed, Channel: ChannelSMS, Text: "  "}}},
		"at most 1000":           {Templates: []Template{{Event: NotifyFailed, Channel: ChannelSMS, Text: strings.Repeat("a", 1001)}}},
		"has no subject":         {Templates: []Template{{Event: NotifyFailed, Channel: ChannelSMS, Subject: "s", Text: "x"}}},
		"Unknown variable: nope": {Templates: []Template{{Event: NotifyFailed, Channel: ChannelEmail, Subject: "{{nope}}", Text: "x"}}},
		"first hour":             {From: 600, To: 600, Templates: []Template{ok}},
	}
	for want, n := range cases {
		if err := d.SetNotifications(n); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%q: %v", want, err)
		}
	}
	if err := d.SetNotifications(Notifications{Templates: []Template{ok}}); err != nil {
		t.Fatal(err)
	}
	if from, to := d.Notifications.Hours(); from != DefaultFrom || to != DefaultTo {
		t.Fatalf("hours %d-%d", from, to)
	}
	if err := d.SetNotifications(Notifications{From: 540, To: 1020}); err != nil {
		t.Fatal(err)
	}
	if from, to := d.Notifications.Hours(); from != 540 || to != 1020 || len(d.Notifications.Templates) != 0 {
		t.Fatalf("hours %d-%d, %v", from, to, d.Notifications)
	}
}
