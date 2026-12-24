package domain

import (
	"strings"
	"testing"
)

// at is a fix on stop n of line(): the stops lie 0.02 degrees apart.
func at(second int, lat float64) Fix { return Fix{Second: second, Lat: lat, Lng: -95.36} }

func ofTeam(minVisit int) func(Destination) Fence {
	g := Geofences{Radius: 100, MinVisitSeconds: minVisit}
	return g.FenceAround
}

func TestVisitIsFoundFromTheStayAndTheDeparture(t *testing.T) {
	r, ids := stopsOf(2)
	stop := r.Destinations[1] // lat 29.78
	track := []Fix{at(32000, 29.77), at(32400, stop.Lat), at(32460, stop.Lat+0.0001), at(32520, stop.Lat), at(32700, 29.79)}
	if !r.DetectVisits(track, ofTeam(60), "t", "driver") {
		t.Fatal("nothing found")
	}
	d := r.Destinations[1]
	if d.ArrivedAt == nil || *d.ArrivedAt != 540 || d.DepartedAt == nil || *d.DepartedAt != 545 {
		t.Fatalf("arrived %v, departed %v", d.ArrivedAt, d.DepartedAt)
	}
	if r.Destinations[2].ArrivedAt != nil {
		t.Fatal("the other stop was not visited")
	}
	if len(r.Events) != 2 || !strings.Contains(r.Events[0].Text, "Arrival at “A” found at 09:00") || r.Events[1].Kind != "geofence" {
		t.Fatalf("events: %v", r.Events)
	}
	// The same positions again change nothing.
	if r.DetectVisits(track, ofTeam(60), "t", "driver") || len(r.Events) != 2 {
		t.Fatalf("found twice: %v", r.Events)
	}
	_ = ids
}

func TestDrivingPastIsNoVisit(t *testing.T) {
	r, _ := stopsOf(1)
	stop := r.Destinations[1]
	track := []Fix{at(32000, 29.77), at(32400, stop.Lat), at(32430, 29.79)}
	if r.DetectVisits(track, ofTeam(60), "t", "") {
		t.Fatalf("30 seconds is a pass, found %v", r.Destinations[1].ArrivedAt)
	}
	// Without a minimum the same pass counts.
	if !r.DetectVisits(track, ofTeam(0), "t", "") || r.Destinations[1].ArrivedAt == nil {
		t.Fatal("a pass counts when there is no minimum")
	}
}

func TestStillThereHasNoDepartureYet(t *testing.T) {
	r, _ := stopsOf(1)
	stop := r.Destinations[1]
	track := []Fix{at(32400, stop.Lat), at(32500, stop.Lat)}
	r.DetectVisits(track, ofTeam(60), "t", "")
	d := r.Destinations[1]
	if d.ArrivedAt == nil || d.DepartedAt != nil {
		t.Fatalf("arrived %v, departed %v", d.ArrivedAt, d.DepartedAt)
	}
	// The drive on is found by the next report.
	track = append(track, at(32800, 29.9))
	if !r.DetectVisits(track, ofTeam(60), "t", "") || r.Destinations[1].DepartedAt == nil || *r.Destinations[1].DepartedAt != 546 {
		t.Fatalf("departed %v", r.Destinations[1].DepartedAt)
	}
}

func TestReportedTimesAreKept(t *testing.T) {
	r, _ := stopsOf(1)
	stop := r.Destinations[1]
	came, left := 700, 710
	r.Destinations[1].ArrivedAt, r.Destinations[1].DepartedAt = &came, &left
	track := []Fix{at(32400, stop.Lat), at(32500, stop.Lat), at(32800, 29.9)}
	if r.DetectVisits(track, ofTeam(0), "t", "") || *r.Destinations[1].ArrivedAt != 700 {
		t.Fatal("a reported visit was changed")
	}
	// A time the driver reported alone is not taken for a visit found.
	r.Destinations[1].DepartedAt = nil
	if r.DetectVisits(track, ofTeam(0), "t", "") || r.Destinations[1].DepartedAt != nil {
		t.Fatal("an arrival that was reported was completed from other positions")
	}
}

func TestTheStartHasNoVisit(t *testing.T) {
	r, _ := stopsOf(1)
	track := []Fix{at(32400, r.Destinations[0].Lat), at(32500, r.Destinations[0].Lat)}
	if r.DetectVisits(track, ofTeam(0), "t", "") {
		t.Fatal("the start is not visited")
	}
}

func TestFixesComeInAnyOrder(t *testing.T) {
	r, _ := stopsOf(1)
	stop := r.Destinations[1]
	track := []Fix{at(32800, 29.9), at(32500, stop.Lat), at(32400, stop.Lat)}
	r.DetectVisits(track, ofTeam(60), "t", "")
	if d := r.Destinations[1]; d.ArrivedAt == nil || *d.ArrivedAt != 540 || d.DepartedAt == nil {
		t.Fatalf("arrived %v, departed %v", d.ArrivedAt, d.DepartedAt)
	}
}

func TestAClientsOwnAreaIsUsed(t *testing.T) {
	r, _ := stopsOf(1)
	stop := r.Destinations[1]
	// A rectangle on the stop's side of the street, 300 m away from the stop itself.
	own := Fence{Shape: Shape{Kind: Rectangle, Points: []Point{{Lat: stop.Lat + 0.002, Lng: -95.36}, {Lat: stop.Lat + 0.004, Lng: -95.35}}}}
	fenceOf := func(Destination) Fence { return own }
	track := []Fix{at(32400, stop.Lat), at(32500, stop.Lat)}
	if r.DetectVisits(track, fenceOf, "t", "") {
		t.Fatal("the stop itself is outside the area of the client")
	}
	track = []Fix{at(32400, stop.Lat+0.003), at(32500, stop.Lat+0.003)}
	if !r.DetectVisits(track, fenceOf, "t", "") {
		t.Fatal("inside the area of the client")
	}
}

func TestGeofenceIsChecked(t *testing.T) {
	good := Geofence{Name: " Gate ", Shape: Shape{Kind: Circle, Points: []Point{{Lat: 29, Lng: -95}}, Radius: 50}, MinVisitSeconds: 30}
	if g, err := good.Checked(); err != nil || g.Name != "Gate" {
		t.Fatalf("%v %v", g, err)
	}
	for name, mutate := range map[string]func(*Geofence){
		"no name":       func(g *Geofence) { g.Name = " " },
		"long name":     func(g *Geofence) { g.Name = strings.Repeat("a", 101) },
		"minimum":       func(g *Geofence) { g.MinVisitSeconds = 3601 },
		"minus":         func(g *Geofence) { g.MinVisitSeconds = -1 },
		"no radius":     func(g *Geofence) { g.Shape.Radius = 0 },
		"off the Earth": func(g *Geofence) { g.Shape.Points[0].Lat = 91 },
		"no shape":      func(g *Geofence) { g.Shape.Kind = "star" },
	} {
		g := good
		g.Shape.Points = append([]Point{}, good.Shape.Points...)
		mutate(&g)
		if _, err := g.Checked(); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}

func TestGeofenceSettingsAreChecked(t *testing.T) {
	var d Directory
	if (Geofences{}).Meters() != DefaultGeofenceRadius {
		t.Fatal("the default radius")
	}
	for _, g := range []Geofences{{Radius: 9}, {Radius: 5001}, {Radius: 100, MinVisitSeconds: -1}, {Radius: 100, MinVisitSeconds: 3601}} {
		if d.SetGeofences(g) == nil {
			t.Errorf("%+v was accepted", g)
		}
	}
	if err := d.SetGeofences(Geofences{Auto: true, Radius: 200, MinVisitSeconds: 60}); err != nil || d.Geofences.Meters() != 200 {
		t.Fatalf("%v %+v", err, d.Geofences)
	}
}
