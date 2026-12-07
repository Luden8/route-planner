// What a demo route would have left behind: its history and where the driver was.
package demo

import (
	"fmt"
	"math"
	"time"

	"routeplanner/internal/domain"
)

// stamp is a moment of a day, minutes from midnight of the date, in the local time zone.
func stamp(date string, minutes int) string {
	t, err := time.ParseInLocation(time.DateOnly, date, time.Local)
	if err != nil {
		panic(err)
	}
	return t.Add(time.Duration(minutes) * time.Minute).UTC().Format(time.RFC3339)
}

var words = map[string]string{domain.Done: "Done", domain.Failed: "Failed", domain.Skipped: "Skipped"}

// AddHistory writes the events the demo routes would have had.
func AddHistory(routes []domain.Route) {
	for i := range routes {
		r := &routes[i]
		add := func(date string, minutes int, kind, text string) {
			r.Events = append(r.Events, domain.Event{At: stamp(date, minutes), Kind: kind, Text: text})
		}
		add(addDays(r.Date, -2), 600, "route", "Route created")
		if r.DispatchedAt != nil {
			add(*r.DispatchedAt, 1020, "dispatch", "Route dispatched")
		}
		plan := domain.BuildSchedule(*r)
		started := false
		for k, d := range r.Destinations {
			if d.IsDepot || !d.Reported() {
				continue
			}
			at := plan.Departures[k]
			if d.DepartedAt != nil {
				at = *d.DepartedAt
			}
			if !started {
				started = true
				add(r.Date, r.StartMinutes, "status", "Status changed to Started")
			}
			add(r.Date, at, "visit", fmt.Sprintf("“%s” marked %s", d.Alias, words[d.VisitStatus]))
		}
		if r.Status == domain.Completed {
			add(r.Date, int(float64(r.StartMinutes)+plan.DurationMin), "status", "Status changed to Completed")
		}
	}
}

func km(a, b domain.Point) float64 {
	x := (b.Lng - a.Lng) * math.Cos(a.Lat*math.Pi/180)
	return 111 * math.Hypot(x, b.Lat-a.Lat)
}

// along is the point that far down the line.
func along(line []domain.Point, distance float64) domain.Point {
	for i := 1; i < len(line); i++ {
		step := km(line[i-1], line[i])
		if distance <= step && step > 0 {
			f := distance / step
			return domain.Point{Lat: line[i-1].Lat + f*(line[i].Lat-line[i-1].Lat), Lng: line[i-1].Lng + f*(line[i].Lng-line[i-1].Lng)}
		}
		distance -= step
	}
	return line[len(line)-1]
}

// Track is what a device on the route would have reported on the way to the stops with an
// outcome, a position a minute. line is the path of the route on the map.
func Track(r domain.Route, line []domain.Point) []domain.Fix {
	if len(line) < 2 {
		return nil
	}
	plan := domain.BuildSchedule(r)
	last := 0
	for i, d := range r.Destinations {
		if d.Reported() {
			last = i
		}
	}
	var fixes []domain.Fix
	from := 0 // the point of the line where the previous stop is
	for i := 1; i <= last; i++ {
		stop := r.Destinations[i]
		// The stop is where the line, followed on from the previous stop, comes closest to it.
		to, best := from, math.Inf(1)
		for k := from; k < len(line); k++ {
			if d := km(line[k], domain.Point{Lat: stop.Lat, Lng: stop.Lng}); d < best {
				to, best = k, d
			}
		}
		leg := line[from : to+1]
		length := 0.0
		for k := 1; k < len(leg); k++ {
			length += km(leg[k-1], leg[k])
		}
		left, arrive := plan.Departures[i-1], plan.Arrivals[i]
		if previous := r.Destinations[i-1]; previous.DepartedAt != nil {
			left = *previous.DepartedAt
		}
		if stop.ArrivedAt != nil {
			arrive = *stop.ArrivedAt
		}
		minutes := max(1, arrive-left)
		for m := 0; m <= minutes; m++ {
			p := along(leg, length*float64(m)/float64(minutes))
			speed := math.Round(length / float64(minutes) * 60)
			if m == minutes {
				speed = 0
			}
			fixes = append(fixes, domain.Fix{Second: (left + m) * 60, Lat: p.Lat, Lng: p.Lng, SpeedKmh: speed})
		}
		from = to
	}
	return fixes
}
