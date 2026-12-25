package domain

import (
	"strings"
	"testing"
)

func TestOnlyADeliveredStopCanBeRatedAndTheLastWordStays(t *testing.T) {
	r := parcels()
	if err := r.Rate(1, 5, "Great", "t1"); err != ErrNotDelivered {
		t.Fatalf("not delivered yet: %v", err)
	}
	r.Destinations[2].VisitStatus = Failed
	if err := r.Rate(2, 5, "", "t1"); err != ErrNotDelivered {
		t.Fatalf("failed: %v", err)
	}
	r.Destinations[1].VisitStatus = Done
	for _, score := range []int{0, 6, -1} {
		if r.Rate(1, score, "", "t1") != ErrBadScore {
			t.Errorf("score %d was taken", score)
		}
	}
	if r.Rate(1, 3, strings.Repeat("x", MaxComment+1), "t1") == nil {
		t.Error("a long comment was taken")
	}
	if r.Destinations[1].Rating != nil {
		t.Fatal("nothing was said yet")
	}
	_ = r.Rate(1, 2, "  Late  ", "t1")
	_ = r.Rate(1, 4, "Better", "t2")
	if got := r.Destinations[1].Rating; got == nil || *got != (Rating{4, "Better", "t2"}) {
		t.Fatalf("%+v", got)
	}
}

func TestACopyOfARouteIsNotRated(t *testing.T) {
	r := parcels()
	r.Destinations[1].VisitStatus = Done
	_ = r.Rate(1, 5, "", "t")
	if again := r.Copy("c1", "Copy"); again.Destinations[1].Rating != nil {
		t.Fatal("the copy keeps what customers said")
	}
	if r.Destinations[1].Rating == nil {
		t.Fatal("the copy took the rating from the original")
	}
}

func TestTheSettingsOfTheSurveyAreChecked(t *testing.T) {
	var d Directory
	for name, s := range map[string]Survey{
		"long question": {Question: strings.Repeat("q", 201)},
		"logo":          {LogoURL: "ftp://x.test/a.png"},
		"color":         {Color: "blue"},
		"short color":   {Color: "#fff"},
	} {
		if d.SetSurvey(s) == nil {
			t.Errorf("%s was taken", name)
		}
	}
	if err := d.SetSurvey(Survey{Question: " Did we do well? ", LogoURL: "https://x.test/a.png", Color: "#A0b1C2"}); err != nil || d.Survey.Ask() != "Did we do well?" {
		t.Fatalf("%v %+v", err, d.Survey)
	}
	_ = d.SetSurvey(Survey{})
	if d.Survey.Ask() != DefaultQuestion {
		t.Fatal("the usual question")
	}
}

func TestTheAddressForLinksAndTheLinksOfAMessage(t *testing.T) {
	var d Directory
	if d.SetTrackingPage(TrackingPage{BaseURL: "track.example.com"}) == nil {
		t.Fatal("an address without a scheme was taken")
	}
	if err := d.SetTrackingPage(TrackingPage{BaseURL: " https://track.example.com/ "}); err != nil || d.TrackingPage.BaseURL != "https://track.example.com" {
		t.Fatalf("%v %q", err, d.TrackingPage.BaseURL)
	}
	r := parcels()
	r.Destinations[1].TrackingNumber = "A B/1"
	v := r.values(1, 600, tenAM, "https://track.example.com")
	if v["tracking_link"] != "https://track.example.com/#/track/A%20B%2F1" || v["driver_rating_short_link"] != "https://track.example.com/#/rate/A%20B%2F1" {
		t.Fatalf("%v", v)
	}
	// Without an address the link is the path; without a number there is none.
	if got := r.values(1, 600, tenAM, "")["tracking_link"]; got != "/#/track/A%20B%2F1" {
		t.Fatal(got)
	}
	r.Destinations[1].TrackingNumber = ""
	if got := r.values(1, 600, tenAM, "x")["tracking_link"]; got != "" {
		t.Fatal(got)
	}
	var n Notifications
	n.Templates = []Template{{Event: NotifyCompleted, Channel: ChannelSMS, Text: "Rate us: {{driver_rating_short_link}} {{tracking_link}}", Enabled: true}}
	if err := d.SetNotifications(n); err != nil {
		t.Fatal(err)
	}
}
