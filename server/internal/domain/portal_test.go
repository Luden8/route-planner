package domain

import (
	"strings"
	"testing"
	"time"
)

// parcels is a route of three stops with tracking numbers, being driven today.
func parcels() Route {
	r, _ := stopsOf(3)
	r.Name, r.Date, r.Status = "North", "2026-12-25", Started
	driver := "Ann"
	r.Driver = &driver
	for i, number := range []string{"TRK1", "TRK2", "TRK3"} {
		d := &r.Destinations[i+1]
		d.TrackingNumber, d.OrderNo, d.CustomerName, d.Weight, d.Address = number, "O-"+number, "Jo", 2.5, "1 Main St"
		d.Notes = []Note{{ID: 1, Text: "Gate code 1234"}}
		d.Proofs = []Proof{{ID: 11, Kind: Photo}, {ID: 12, Kind: Photo}, {ID: 13, Kind: Signature}}
	}
	return r
}

func TestAStopIsFoundByItsNumberAndNoOtherWay(t *testing.T) {
	r := parcels()
	if r.FindStop(" trk2 ") != 2 || r.FindStop("TRK9") != -1 || r.FindStop("") != -1 || r.FindStop("  ") != -1 {
		t.Fatal("the number is told apart from others, upper or lower case alike")
	}
	r.Destinations[0].TrackingNumber = "DEPOT"
	if r.FindStop("DEPOT") != -1 {
		t.Fatal("the start is not an order")
	}
}

func TestTheStatusFollowsTheRouteAndTheVisit(t *testing.T) {
	r := parcels()
	r.Status = Planned
	if r.TrackStatus(1) != TrackPreparing {
		t.Fatal("not started yet")
	}
	r.Status = Started
	if r.TrackStatus(1) != TrackOnItsWay {
		t.Fatal("started")
	}
	r.Destinations[1].VisitStatus = Done
	r.Destinations[2].VisitStatus = Failed
	if r.TrackStatus(1) != TrackDone || r.TrackStatus(2) != TrackNotDelivered || r.TrackStatus(3) != TrackOnItsWay {
		t.Fatal("each stop has its own outcome")
	}
	r.Status = Completed
	if r.TrackStatus(3) != TrackNotDelivered {
		t.Fatal("a stop left when the route ended was not delivered")
	}
}

func TestThePageShowsOnlyWhatTheTeamChose(t *testing.T) {
	r := parcels()
	got := r.Portal(1, TrackingPage{}, tenAM, nil)
	if got.Driver != "Ann" || got.Address == "" || got.Lat == nil || len(got.Info) != 0 || len(got.Photos) != 0 || len(got.Notes) != 0 || got.Phone != "" {
		t.Fatalf("by default: %+v", got)
	}
	page := TrackingPage{
		HideDriverName: true, HideAddress: true, Phone: "555 0000", OrderTitle: "Your parcel", Gallery: GalleryAll, ShowNotes: true,
		OrderFields: []string{"weight", "order_no", "invoice_no", "custom_fields.Floor"},
	}
	r.Destinations[1].Custom = []Field{{"Floor", "3"}}
	got = r.Portal(1, page, tenAM, nil)
	if got.Driver != "" || got.Address != "" || got.Lat != nil || got.Phone != "555 0000" || got.Title != "Your parcel" {
		t.Fatalf("chosen: %+v", got)
	}
	var info []string
	for _, f := range got.Info {
		info = append(info, f.Name+"="+f.Value)
	}
	if strings.Join(info, ",") != "Weight=2.5,Order No=O-TRK1,Floor=3" {
		t.Fatalf("fields, in the order chosen and without the empty ones: %v", info)
	}
	if len(got.Photos) != 2 || got.Photos[0] != 11 || len(got.Notes) != 1 {
		t.Fatalf("photos %v notes %v: the signature is not a photo", got.Photos, got.Notes)
	}
	page.Gallery = GalleryFirst
	if got = r.Portal(1, page, tenAM, nil); len(got.Photos) != 1 || got.Photos[0] != 11 {
		t.Fatalf("first: %v", got.Photos)
	}
	page.Gallery = GalleryLast
	if got = r.Portal(1, page, tenAM, nil); len(got.Photos) != 1 || got.Photos[0] != 12 {
		t.Fatalf("last: %v", got.Photos)
	}
}

func TestTheArrivalIsPlannedOrMovedByTheDelay(t *testing.T) {
	r := parcels()
	planned := BuildSchedule(r).Arrivals
	got := r.Portal(2, TrackingPage{ETAPadding: 30}, tenAM, nil)
	if *got.From != planned[2] || *got.To != planned[2]+30 {
		t.Fatalf("planned %d: %d to %d", planned[2], *got.From, *got.To)
	}
	// The driver came to the first stop 20 minutes late: the next is expected 20 minutes late too, if planned says otherwise.
	late := planned[1] + 20
	r.Destinations[1].ArrivedAt, r.Destinations[1].VisitStatus = &late, Done
	if got = r.Portal(2, TrackingPage{}, tenAM, nil); *got.From != planned[2] {
		t.Fatal("planned does not move")
	}
	if got = r.Portal(2, TrackingPage{ETASource: ETAPredicted}, tenAM, nil); *got.From != max(planned[2]+20, 10*60) {
		t.Fatalf("predicted %d", *got.From)
	}
	// Nobody arrives in the past: the arrival is not before now.
	r.Date = "2026-12-25"
	evening := time.Date(2026, 12, 25, 23, 0, 0, 0, time.UTC)
	if got = r.Portal(2, TrackingPage{ETASource: ETAPredicted}, evening, nil); *got.From != 23*60 {
		t.Fatalf("not in the past: %d", *got.From)
	}
	if got = r.Portal(1, TrackingPage{}, tenAM, nil); got.From != nil || got.To != nil || got.VisitedAt == nil || *got.VisitedAt != late {
		t.Fatalf("a visited stop has no arrival to wait for: %+v", got)
	}
}

func TestTheDriverIsOnTheMapOnlyWhileOnTheWayAndNear(t *testing.T) {
	r := parcels()
	here := &Position{Fix: Fix{Lat: 29.8, Lng: -95.4}}
	planned := BuildSchedule(r).Arrivals[1]
	ten := 10 * 60
	cases := []struct {
		name   string
		page   TrackingPage
		status string
		now    int
		shown  bool
	}{
		{"always", TrackingPage{}, Started, 0, true},
		{"far away", TrackingPage{DriverWithin: 15, ETASource: ETAPlanned}, Started, planned - 16, false},
		{"near", TrackingPage{DriverWithin: 15}, Started, planned - 15, true},
		{"not started", TrackingPage{}, Planned, ten, false},
	}
	for _, c := range cases {
		r.Status = c.status
		now := time.Date(2026, 12, 25, c.now/60, c.now%60, 0, 0, time.UTC)
		if got := r.Portal(1, c.page, now, here); (got.Position != nil) != c.shown {
			t.Errorf("%s: shown %v", c.name, got.Position != nil)
		}
	}
	r.Status = Started
	r.Destinations[1].VisitStatus = Done
	if got := r.Portal(1, TrackingPage{}, tenAM, here); got.Position != nil {
		t.Error("after the visit the driver is not shown")
	}
}

func TestDetailsAreHiddenSomeHoursAfterTheVisit(t *testing.T) {
	r := parcels()
	arrived := 9 * 60
	r.Destinations[1].ArrivedAt, r.Destinations[1].VisitStatus = &arrived, Done
	page := TrackingPage{HideAddressHours: 2, ExpireHours: 5, OrderFields: []string{"order_no"}, Gallery: GalleryAll}
	at := func(h, m int) time.Time { return time.Date(2026, 12, 25, h, m, 0, 0, time.UTC) }

	if got := r.Portal(1, page, at(10, 59), nil); got.Address == "" || got.Lat == nil || len(got.Info) != 1 {
		t.Fatalf("one minute short of two hours: %+v", got)
	}
	got := r.Portal(1, page, at(11, 0), nil)
	if got.Address != "" || got.Lat != nil || got.Lng != nil || len(got.Info) != 1 || len(got.Photos) != 2 || got.Expired {
		t.Fatalf("two hours: only the address goes: %+v", got)
	}
	got = r.Portal(1, page, at(14, 0), nil)
	if !got.Expired || got.Status != TrackDone || got.Number != "TRK1" || got.Address != "" || got.Driver != "" || len(got.Info) != 0 || len(got.Photos) != 0 || len(got.Notes) != 0 {
		t.Fatalf("five hours: nothing but the outcome is left: %+v", got)
	}
	// Without a time of the visit there is nothing to count from; zero hours is never.
	r.Destinations[1].ArrivedAt = nil
	if got = r.Portal(1, page, at(23, 0), nil); got.Expired || got.Address == "" {
		t.Fatalf("no time known: %+v", got)
	}
	r.Destinations[1].ArrivedAt = &arrived
	if got = r.Portal(1, TrackingPage{}, at(23, 0), nil); got.Expired || got.Address == "" {
		t.Fatalf("never: %+v", got)
	}
}

func TestTheSettingsOfThePageAreChecked(t *testing.T) {
	var d Directory
	bad := map[string]TrackingPage{
		"logo not a web address": {LogoURL: "javascript:alert(1)"},
		"logo without a host":    {LogoURL: "https://"},
		"padding":                {ETAPadding: 721},
		"negative hours":         {ExpireHours: -1},
		"too many hours":         {HideAddressHours: 8761},
		"within":                 {DriverWithin: 1441},
		"source":                 {ETASource: "guess"},
		"gallery":                {Gallery: "some"},
		"unknown field":          {OrderFields: []string{"revenue"}},
		"empty own field":        {OrderFields: []string{"custom_fields."}},
		"field twice":            {OrderFields: []string{"order_no", "order_no"}},
		"long phone":             {Phone: strings.Repeat("1", 41)},
		"long title":             {OrderTitle: strings.Repeat("t", 101)},
	}
	for name, page := range bad {
		if err := d.SetTrackingPage(page); err == nil {
			t.Errorf("%s was taken", name)
		}
	}
	good := TrackingPage{LogoURL: " https://example.com/logo.png ", Phone: " 555 ", ETASource: ETAPredicted, Gallery: GalleryLast, OrderFields: []string{"order_no", "custom_fields.Floor"}}
	if err := d.SetTrackingPage(good); err != nil || d.TrackingPage.LogoURL != "https://example.com/logo.png" || d.TrackingPage.Phone != "555" {
		t.Fatalf("%v %+v", err, d.TrackingPage)
	}
	if err := d.SetTrackingPage(TrackingPage{}); err != nil || d.TrackingPage.GalleryMode() != GalleryOff || d.TrackingPage.Source() != ETAPlanned {
		t.Fatalf("empty settings are the defaults: %v %+v", err, d.TrackingPage)
	}
}
