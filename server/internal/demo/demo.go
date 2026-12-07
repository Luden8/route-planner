// Package demo makes invented data around Houston, the same as web/src/entities/route/testing.ts.
package demo

import (
	"fmt"
	"math"
	"slices"
	"strconv"
	"time"

	"routeplanner/internal/domain"
)

const (
	depotLat = 29.7648
	depotLng = -95.3604
)

var (
	drivers    = []string{"Driver 0001", "Driver 0002", "Driver 0003", "Driver 0004"}
	vehicles   = []string{"Vehicle 0001", "Vehicle 0002", "Vehicle 0003", "Vehicle 0004"}
	facilities = []string{"Facility 0001", "Facility 0002"}
	contracts  = []string{"Contract 0001", "Contract 0002"}
	streets    = []string{"Main St", "Westheimer Rd", "Kirby Dr", "Bellaire Blvd", "Airline Dr", "Telephone Rd", "Lockwood Dr", "Fondren Rd", "Antoine Dr", "Wayside Dr"}
	customers  = []string{"Customer 0001", "Customer 0002"}
	crews      = []string{"Crew 0001", "Crew 0002"}
	stopTypes  = []string{"DELIVERY", "DELIVERY", "DELIVERY", "PICKUP", "SERVICE"}
)

// Directory holds the names the demo routes use.
func Directory() domain.Directory {
	return domain.Directory{
		Drivers: drivers, Facilities: facilities, Contracts: contracts, Customers: customers, Crews: crews,
		Vehicles: []domain.Vehicle{
			{Name: vehicles[0], Cube: 400, Pieces: 70, Weight: 5000, Revenue: 2000},
			{Name: vehicles[1], Cube: 150, Pieces: 12, Weight: 1000, Revenue: 1500},
			{Name: vehicles[2], Cube: 250, Pieces: 30, Weight: 2500, Revenue: 1500},
			{Name: vehicles[3], Cube: 100, Pieces: 20, Weight: 800, Revenue: 1000},
		},
	}
}

// Depot is the start of the demo routes.
func Depot() domain.Destination {
	d := domain.NewDestination(0, "Start", "315 N Main St, Houston, TX 77002", depotLat, depotLng)
	d.IsDepot = true
	d.ServiceSeconds = 0
	return d
}

func withOrder(d domain.Destination, id int64) domain.Destination {
	tail := fmt.Sprintf("%04d", id%10000)
	d.ID = id
	d.TrackingNumber = "TRK" + strconv.FormatInt(id, 10)
	d.OrderNo, d.InvoiceNo, d.ReferenceNo = "Order "+tail, "Invoice "+tail, "Ref "+tail
	d.Revenue, d.Cost, d.Cube, d.Pieces, d.Weight = 100, 50, 10, 1, 10
	d.ServiceType = []string{"Residential", "Retail"}[id%2]
	d.ServiceCode, d.CustomerName = "Code "+tail, "Customer "+tail
	d.Phone, d.Email = "+1 713 555 "+tail, "customer"+tail+"@example.com"
	return d
}

func addDays(date string, days int) string {
	t, err := time.Parse(time.DateOnly, date)
	if err != nil {
		panic(err)
	}
	return t.AddDate(0, 0, days).Format(time.DateOnly)
}

// withVisit adds windows, an outcome and a note to some stops, chosen by id.
func withVisit(d *domain.Destination, reported bool, date string) {
	switch {
	case !reported:
	case d.ID%17 == 0:
		d.VisitStatus = domain.Failed
	case d.ID%23 == 0:
		d.VisitStatus = domain.Skipped
	default:
		d.VisitStatus = domain.Done
	}
	switch {
	case d.ID%11 == 0:
		d.TimeWindows = []domain.TimeWindow{{From: 600, To: 1080}}
	case d.ID%13 == 0:
		d.TimeWindows = []domain.TimeWindow{{From: 540, To: 720}}
	case d.ID%29 == 0:
		d.TimeWindows = []domain.TimeWindow{{From: 480, To: 600}, {From: 780, To: 1020}}
	}
	if d.ID%19 == 0 {
		d.Notes = []domain.Note{{ID: 1, Text: "Call the customer before arrival", CreatedAt: addDays(date, -1) + "T12:00:00Z"}}
	}
}

// withTimes records when the driver came and left, a few minutes off the plan.
func withTimes(r *domain.Route) {
	plan := domain.BuildSchedule(*r)
	clamp := func(v int) *int {
		v = min(max(v, 0), 24*60-1)
		return &v
	}
	for i := range r.Destinations {
		d := &r.Destinations[i]
		if d.IsDepot || (d.VisitStatus != domain.Done && d.VisitStatus != domain.Failed) {
			continue
		}
		d.ArrivedAt = clamp(plan.Arrivals[i] + int(d.ID%7) - 3)
		d.DepartedAt = clamp(*d.ArrivedAt + max(1, int(math.Round(plan.Service[i]))+int(d.ID%5)-2))
	}
}

// Seed returns total demo routes around today, newest first.
func Seed(today string, total int) []domain.Route {
	state := uint64(42)
	next := func() float64 {
		state = (state*1664525 + 1013904223) % 4294967296
		return float64(state) / 4294967296
	}
	type day struct{ offset, count int }
	var days []day
	for offset, left := 3, total; left > 0; offset-- {
		perDay := max(4, (total+39)/40)
		if total <= 25 {
			perDay = 3
			if offset == 0 {
				perDay = 4
			}
		}
		days = append(days, day{offset, min(perDay, left)})
		left -= perDay
	}
	slices.Reverse(days)

	var routes []domain.Route
	number := 0
	stopID := int64(1000)
	newID := func() int64 { stopID++; return stopID - 1 }
	for _, d := range days {
		for i := range d.count {
			number++
			date := addDays(today, d.offset)
			status := domain.Planned
			switch {
			case d.offset < 0:
				status = domain.Completed
			case d.offset == 0 && i < 2:
				status = domain.Started
			case d.offset == 0 && i == 2:
				status = domain.Paused
			}
			stops := 9 + int(next()*7)
			destinations := []domain.Destination{withOrder(Depot(), newID())}
			for k := 1; k <= stops; k++ {
				// float64() stops the compiler from fusing the multiply-add, which JavaScript never does.
				lat := depotLat + float64((next()-0.5)*0.26)
				lng := depotLng + float64((next()-0.5)*0.34)
				number := 100 + int(next()*9800)
				address := fmt.Sprintf("%d %s, Houston, TX", number, streets[int(next()*float64(len(streets)))])
				stop := withOrder(domain.NewDestination(0, fmt.Sprintf("Destination %d", k), address, lat, lng), newID())
				stop.StopType = stopTypes[int(next()*float64(len(stopTypes)))]
				destinations = append(destinations, stop)
			}
			ordered := slices.Clone(domain.Optimize(destinations, true, false))
			visitedUpTo := 0
			switch status {
			case domain.Completed:
				visitedUpTo = len(ordered)
			case domain.Started, domain.Paused:
				visitedUpTo = 3 + int(next()*4)
			}
			for k := range ordered {
				if !ordered[k].IsDepot {
					ordered[k].Alias = fmt.Sprintf("Destination %d", k)
					withVisit(&ordered[k], k < visitedUpTo, date)
				}
			}
			route := domain.Route{
				ID:           fmt.Sprintf("r%d", number),
				Name:         fmt.Sprintf("Last Mile Optimized Route %04d", number),
				Date:         date,
				StartMinutes: 9*60 + i*15,
				CreatedAt:    fmt.Sprintf("%sT%02d:%02d", addDays(date, -2), i/60, i%60),
				Facility:     &facilities[number%len(facilities)],
				Contract:     &contracts[number%len(contracts)],
				Status:       status,
				// Someone locks routes once they are over; dispatching does not.
				Locked:       status == domain.Completed,
				Settings:     domain.DefaultSettings(),
				Destinations: ordered,
				Customer:     &customers[number%len(customers)],
				Equipment:    []string{},
				Custom:       []domain.Field{},
				Breaks:       []domain.Break{},
			}
			if number%3 == 0 {
				route.Equipment = []string{"Liftgate"}
			}
			if number%5 == 0 {
				route.Breaks = []domain.Break{{Type: domain.AfterElapsed, After: 180, Minutes: 30, Repeats: 1}}
			}
			if status != domain.Planned || i == 0 {
				route.Driver = &drivers[(number+i)%len(drivers)]
				route.Vehicle = &vehicles[(number+i)%len(vehicles)]
				route.Crew = &crews[number%len(crews)]
			}
			if status != domain.Planned {
				sent := addDays(date, -1)
				route.DispatchedAt = &sent
			}
			withTimes(&route)
			routes = append(routes, route)
		}
	}
	slices.Reverse(routes)
	return routes
}
