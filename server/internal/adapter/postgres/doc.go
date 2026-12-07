// The stored form of a route, kept apart from the domain so that renaming a field there
// does not silently change the database. doc_test.go fails on a domain field that is not stored.
package postgres

import "routeplanner/internal/domain"

type destinationDoc struct {
	ID          int64       `json:"id"`
	Alias       string      `json:"alias"`
	Address     string      `json:"address"`
	IsDepot     bool        `json:"isDepot"`
	Lat         float64     `json:"lat"`
	Lng         float64     `json:"lng"`
	StopType    string      `json:"stopType"`
	VisitStatus string      `json:"visitStatus"`
	TimeWindows []windowDoc `json:"timeWindows"`
	Notes       []noteDoc   `json:"notes"`
	// Visited is how routes were stored before visits had a status.
	Visited        bool    `json:"visited,omitempty"`
	ServiceSeconds int     `json:"serviceSeconds"`
	Priority       int     `json:"priority"`
	TrackingNumber string  `json:"trackingNumber"`
	OrderNo        string  `json:"orderNo"`
	InvoiceNo      string  `json:"invoiceNo"`
	ReferenceNo    string  `json:"referenceNo"`
	Revenue        float64 `json:"revenue"`
	Cost           float64 `json:"cost"`
	Cube           float64 `json:"cube"`
	Pieces         float64 `json:"pieces"`
	Weight         float64 `json:"weight"`
}

type windowDoc struct {
	From int `json:"from"`
	To   int `json:"to"`
}

type noteDoc struct {
	ID        int64  `json:"id"`
	Text      string `json:"text"`
	CreatedAt string `json:"createdAt"`
}

func destinationToDoc(d domain.Destination) destinationDoc {
	windows := make([]windowDoc, len(d.TimeWindows))
	for i, w := range d.TimeWindows {
		windows[i] = windowDoc(w)
	}
	notes := make([]noteDoc, len(d.Notes))
	for i, n := range d.Notes {
		notes[i] = noteDoc(n)
	}
	return destinationDoc{
		ID: d.ID, Alias: d.Alias, Address: d.Address, IsDepot: d.IsDepot, Lat: d.Lat, Lng: d.Lng,
		StopType: d.StopType, VisitStatus: d.VisitStatus, TimeWindows: windows, Notes: notes,
		ServiceSeconds: d.ServiceSeconds, Priority: d.Priority,
		TrackingNumber: d.TrackingNumber, OrderNo: d.OrderNo, InvoiceNo: d.InvoiceNo, ReferenceNo: d.ReferenceNo,
		Revenue: d.Revenue, Cost: d.Cost, Cube: d.Cube, Pieces: d.Pieces, Weight: d.Weight,
	}
}

func (d destinationDoc) toDomain() domain.Destination {
	windows := make([]domain.TimeWindow, len(d.TimeWindows))
	for i, w := range d.TimeWindows {
		windows[i] = domain.TimeWindow(w)
	}
	notes := make([]domain.Note, len(d.Notes))
	for i, n := range d.Notes {
		notes[i] = domain.Note(n)
	}
	status := d.VisitStatus
	switch {
	case status != "":
	case d.Visited:
		status = domain.Done
	default:
		status = domain.Pending
	}
	return domain.Destination{
		ID: d.ID, Alias: d.Alias, Address: d.Address, IsDepot: d.IsDepot, Lat: d.Lat, Lng: d.Lng,
		StopType: d.StopType, VisitStatus: status, TimeWindows: windows, Notes: notes,
		ServiceSeconds: d.ServiceSeconds, Priority: d.Priority,
		TrackingNumber: d.TrackingNumber, OrderNo: d.OrderNo, InvoiceNo: d.InvoiceNo, ReferenceNo: d.ReferenceNo,
		Revenue: d.Revenue, Cost: d.Cost, Cube: d.Cube, Pieces: d.Pieces, Weight: d.Weight,
	}
}

type settingsDoc struct {
	RoundTrip       bool   `json:"roundTrip"`
	AutoOptimize    bool   `json:"autoOptimize"`
	LockLast        bool   `json:"lockLast"`
	TravelSlowdown  int    `json:"travelSlowdown"`
	ServiceSlowdown int    `json:"serviceSlowdown"`
	TravelMode      string `json:"travelMode"`
	DistanceUnit    string `json:"distanceUnit"`
	DirectionsBias  string `json:"directionsBias"`
	AvoidHighways   bool   `json:"avoidHighways"`
	AvoidTolls      bool   `json:"avoidTolls"`
	UTurns          string `json:"uTurns"`
	LeftTurns       string `json:"leftTurns"`
	RightTurns      string `json:"rightTurns"`

	ServiceOverrideSeconds int `json:"serviceOverrideSeconds"`
}

type routeDoc struct {
	ID           string           `json:"id"`
	Name         string           `json:"name"`
	Date         string           `json:"date"`
	StartMinutes int              `json:"startMinutes"`
	CreatedAt    string           `json:"createdAt"`
	Driver       *string          `json:"driver"`
	Vehicle      *string          `json:"vehicle"`
	Facility     *string          `json:"facility"`
	Contract     *string          `json:"contract"`
	Status       string           `json:"status"`
	DispatchedAt *string          `json:"dispatchedAt"`
	Locked       bool             `json:"locked"`
	Settings     settingsDoc      `json:"settings"`
	Destinations []destinationDoc `json:"destinations"`
}

func toDoc(r domain.Route) routeDoc {
	stops := make([]destinationDoc, len(r.Destinations))
	for i, d := range r.Destinations {
		stops[i] = destinationToDoc(d)
	}
	return routeDoc{
		ID: r.ID, Name: r.Name, Date: r.Date, StartMinutes: r.StartMinutes, CreatedAt: r.CreatedAt,
		Driver: r.Driver, Vehicle: r.Vehicle, Facility: r.Facility, Contract: r.Contract,
		Status: r.Status, DispatchedAt: r.DispatchedAt, Locked: r.Locked,
		Settings: settingsDoc(r.Settings), Destinations: stops,
	}
}

func (r routeDoc) toDomain() domain.Route {
	stops := make([]domain.Destination, len(r.Destinations))
	for i, d := range r.Destinations {
		stops[i] = d.toDomain()
	}
	return domain.Route{
		ID: r.ID, Name: r.Name, Date: r.Date, StartMinutes: r.StartMinutes, CreatedAt: r.CreatedAt,
		Driver: r.Driver, Vehicle: r.Vehicle, Facility: r.Facility, Contract: r.Contract,
		Status: r.Status, DispatchedAt: r.DispatchedAt, Locked: r.Locked,
		Settings: domain.Settings(r.Settings), Destinations: stops,
	}
}
