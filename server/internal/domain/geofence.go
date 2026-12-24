// Geofences: the area around a stop in which a driver counts as being there. The positions a phone
// reports tell when the driver came to a stop and when they left it, without a tap.
package domain

import (
	"cmp"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	// DefaultGeofenceRadius is the circle, in metres, around a stop that has no geofence of its own.
	DefaultGeofenceRadius = 150
	minGeofenceRadius     = 10
	maxGeofenceRadius     = 5000
	// MaxVisitSeconds is the longest a driver may be asked to stay for a visit to count.
	MaxVisitSeconds = 3600
	maxGeofenceName = 100
)

// Geofence is the area of a client, instead of the circle of the team. A visit counts when the
// driver stays inside for MinVisitSeconds.
type Geofence struct {
	Name            string
	Shape           Shape
	MinVisitSeconds int
}

// Checked gives the geofence as it is kept, or what is wrong with it.
func (g Geofence) Checked() (Geofence, error) {
	g.Name = strings.TrimSpace(g.Name)
	switch {
	case g.Name == "":
		return g, RuleError("A geofence needs a name")
	case utf8.RuneCountInString(g.Name) > maxGeofenceName:
		return g, RuleError("A geofence name is at most 100 characters")
	case g.MinVisitSeconds < 0 || g.MinVisitSeconds > MaxVisitSeconds:
		return g, RuleError("The minimum visit duration is from 0 to 3600 seconds")
	}
	shape, err := checkedShape(g.Shape, "geofence")
	g.Shape = shape
	return g, err
}

// Geofences is what the team chose once: whether arrivals are found from the positions of the
// drivers, and the circle around a stop that has no geofence of its own.
type Geofences struct {
	Auto bool
	// Radius is in metres; 0 is the default.
	Radius          int
	MinVisitSeconds int
}

// Meters is the radius of the circle around a stop.
func (g Geofences) Meters() int { return cmp.Or(g.Radius, DefaultGeofenceRadius) }

func (d *Directory) SetGeofences(g Geofences) error {
	switch {
	case g.Radius < minGeofenceRadius || g.Radius > maxGeofenceRadius:
		return RuleError("The radius is from 10 to 5000 metres")
	case g.MinVisitSeconds < 0 || g.MinVisitSeconds > MaxVisitSeconds:
		return RuleError("The minimum visit duration is from 0 to 3600 seconds")
	}
	d.Geofences = g
	return nil
}

// Fence is the area in which a driver counts as being at one stop.
type Fence struct {
	Shape           Shape
	MinVisitSeconds int
}

// FenceAround is the circle of the team around a stop.
func (g Geofences) FenceAround(d Destination) Fence {
	return Fence{Shape: Shape{Kind: Circle, Points: []Point{{Lat: d.Lat, Lng: d.Lng}}, Radius: float64(g.Meters())}, MinVisitSeconds: g.MinVisitSeconds}
}

// stay is when a driver came to a fence and, if they have left it, when they did.
type stay struct {
	arrived, departed int // seconds from midnight of the route date
	left              bool
}

// firstVisit finds the first time the driver stayed in the fence for long enough. The fixes are
// in time order.
func firstVisit(fixes []Fix, f Fence) (v stay, found bool) {
	inside, start := false, 0
	for _, fix := range fixes {
		if f.Shape.Contains(Point{Lat: fix.Lat, Lng: fix.Lng}) {
			if !inside {
				inside, start = true, fix.Second
			}
			if !found && fix.Second-start >= f.MinVisitSeconds {
				v, found = stay{arrived: start}, true
			}
			continue
		}
		if found {
			v.departed, v.left = fix.Second, true
			return v, true
		}
		inside = false
	}
	return v, found
}

// DetectVisits writes down, from where the driver was, when they came to the stops and left
// them. Times that were reported are not changed. It tells whether anything was written.
func (r *Route) DetectVisits(track []Fix, fenceOf func(Destination) Fence, at, by string) bool {
	fixes := slices.SortedStableFunc(slices.Values(track), func(a, b Fix) int { return cmp.Compare(a.Second, b.Second) })
	changed := false
	destinations := slices.Clone(r.Destinations)
	for i, d := range destinations {
		if d.IsDepot || d.DepartedAt != nil {
			continue
		}
		v, found := firstVisit(fixes, fenceOf(d))
		if !found {
			continue
		}
		came := v.arrived / 60
		switch {
		case d.ArrivedAt == nil:
			d.ArrivedAt = &came
			r.Events = append(slices.Clone(r.Events), Event{At: at, Kind: "geofence", By: by,
				Text: fmt.Sprintf("Arrival at “%s” found at %02d:%02d from the positions", d.Alias, came/60, came%60)})
		case *d.ArrivedAt != came || !v.left:
			continue
		}
		if v.left {
			left := v.departed / 60
			d.DepartedAt = &left
			r.Events = append(slices.Clone(r.Events), Event{At: at, Kind: "geofence", By: by,
				Text: fmt.Sprintf("Departure from “%s” found at %02d:%02d from the positions", d.Alias, left/60, left%60)})
		}
		destinations[i], changed = d, true
	}
	r.Destinations = destinations
	return changed
}
