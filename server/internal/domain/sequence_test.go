package domain

import (
	"strings"
	"testing"
	"time"
)

// visit reports a stop done as the driver does, and checks the order.
func visit(r *Route, id int64, alerts DriverAlerts, at time.Time) {
	before := snap(*r)
	_ = r.SetVisitStatus(id, Report{Status: Done})
	r.CheckSequence(id, before, alerts, at, "driver")
}

func snap(r Route) Route {
	r.Destinations = append([]Destination(nil), r.Destinations...)
	return r
}

func stopsOf(n int) (Route, []int64) {
	r := line(n)
	var ids []int64
	for _, d := range r.Destinations {
		if !d.IsDepot {
			ids = append(ids, d.ID)
		}
	}
	return r, ids
}

var noon = time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)

func TestInSequenceVisitsSayNothing(t *testing.T) {
	r, ids := stopsOf(3)
	for _, id := range ids {
		visit(&r, id, DriverAlerts{Voice: true}, noon)
	}
	if len(r.Events) != 0 || len(r.Alerts) != 0 {
		t.Errorf("events %v, alerts %v", r.Events, r.Alerts)
	}
	if a, ok := r.Adherence(); !ok || a != 100 {
		t.Errorf("adherence %d %v", a, ok)
	}
}

func TestOutOfSequenceIsWrittenAlwaysAndToldWhenAsked(t *testing.T) {
	quiet, ids := stopsOf(3)
	visit(&quiet, ids[1], DriverAlerts{}, noon)
	if !quiet.Destinations[2].OutOfSequence {
		t.Fatal("not marked")
	}
	if len(quiet.Events) != 1 || quiet.Events[0].Kind != "sequence" || !strings.Contains(quiet.Events[0].Text, "was visited before") || quiet.Events[0].By != "driver" {
		t.Errorf("events %+v", quiet.Events)
	}
	if len(quiet.Alerts) != 0 {
		t.Errorf("the driver was told without being asked: %+v", quiet.Alerts)
	}

	loud, ids := stopsOf(3)
	visit(&loud, ids[1], DriverAlerts{Voice: true}, noon)
	if len(loud.Alerts) == 0 || loud.Alerts[0].Kind != "sequence" || !strings.HasPrefix(loud.Alerts[0].Text, "You visited '") || !strings.Contains(loud.Alerts[0].Text, "out of sequence on route '") {
		t.Errorf("alerts %+v", loud.Alerts)
	}
}

func TestVisitedByTheOfficeOrTwiceIsNotOutOfSequence(t *testing.T) {
	r, ids := stopsOf(3)
	_ = r.SetVisitStatus(ids[2], Report{Status: Done})
	// The office marks it: CheckSequence is not called, so nothing is said.
	if len(r.Events) != 0 || r.Destinations[3].OutOfSequence {
		t.Error("the office is not the driver")
	}
	r.CheckSequence(ids[2], snap(r), DriverAlerts{Voice: true}, noon, "driver") // the same report again
	if len(r.Events) != 0 {
		t.Errorf("a repeated report said something: %+v", r.Events)
	}
}

func TestAdherenceFallsAndWarnsOncePerHour(t *testing.T) {
	r, ids := stopsOf(6)
	alerts := DriverAlerts{Voice: true}
	visit(&r, ids[5], alerts, noon) // 0 percent: the only visit is out of sequence
	if a, _ := r.Adherence(); a != 0 {
		t.Fatalf("adherence %d", a)
	}
	count := func(kind string) (n int) {
		for _, a := range r.Alerts {
			if a.Kind == kind {
				n++
			}
		}
		return
	}
	if count("adherence") != 1 || !strings.Contains(r.Alerts[len(r.Alerts)-1].Text, "dropped to 0%") {
		t.Fatalf("alerts %+v", r.Alerts)
	}
	visit(&r, ids[4], alerts, noon.Add(10*time.Minute))
	if count("adherence") != 1 {
		t.Error("warned again within the hour")
	}
	visit(&r, ids[3], alerts, noon.Add(70*time.Minute))
	if count("adherence") != 2 {
		t.Error("not warned an hour later")
	}
	events := 0
	for _, e := range r.Events {
		if strings.HasPrefix(e.Text, "Low sequence adherence") {
			events++
		}
	}
	if events != 2 {
		t.Errorf("history says it %d times", events)
	}
}

func TestAdherenceThresholds(t *testing.T) {
	zero, eighty := 0, 80
	if (DriverAlerts{}).Threshold() != 80 || (DriverAlerts{Adherence: &zero}).Threshold() != 0 || (DriverAlerts{Adherence: &eighty}).Threshold() != 80 {
		t.Error("threshold")
	}
	r, ids := stopsOf(4)
	visit(&r, ids[3], DriverAlerts{Voice: true, Adherence: &zero}, noon)
	for _, a := range r.Alerts {
		if a.Kind == "adherence" {
			t.Error("0 turns the warning off")
		}
	}
	var d Directory
	for _, bad := range []int{-1, 101} {
		if _, ok := d.SetAlerts(true, bad).(RuleError); !ok {
			t.Errorf("%d accepted", bad)
		}
	}
	if err := d.SetAlerts(true, 50); err != nil || d.Alerts.Threshold() != 50 || !d.Alerts.Voice {
		t.Errorf("%+v %v", d.Alerts, err)
	}
}

func TestTakingAVisitBackPutsTheStopInSequenceAgain(t *testing.T) {
	r, ids := stopsOf(3)
	visit(&r, ids[2], DriverAlerts{}, noon)
	before := snap(r)
	_ = r.SetVisitStatus(ids[2], Report{Status: Pending})
	r.CheckSequence(ids[2], before, DriverAlerts{}, noon, "driver")
	if _, ok := r.Adherence(); ok {
		t.Error("nothing is visited any more")
	}
	visit(&r, ids[2], DriverAlerts{}, noon.Add(time.Minute))
	if len(r.Events) != 2 {
		t.Errorf("marking again says it again: %+v", r.Events)
	}
}

func TestAlertsAreKeptInPartAndNotCopied(t *testing.T) {
	r, ids := stopsOf(2)
	for i := range 30 {
		r.tell("sequence", "x", noon.Add(time.Duration(i)*time.Minute).Format(time.RFC3339))
	}
	if len(r.Alerts) != maxAlerts || r.Alerts[len(r.Alerts)-1].ID != 30 {
		t.Errorf("%d kept, last %d", len(r.Alerts), r.Alerts[len(r.Alerts)-1].ID)
	}
	visit(&r, ids[1], DriverAlerts{Voice: true}, noon)
	if c := r.Copy("c", ""); len(c.Alerts) != 0 || c.AdherenceAlertAt != "" || c.Destinations[2].OutOfSequence {
		t.Errorf("a copy takes nothing of it: %+v", c.Alerts)
	}
}
