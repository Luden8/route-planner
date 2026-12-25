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
	Visited        bool     `json:"visited,omitempty"`
	ServiceSeconds int      `json:"serviceSeconds"`
	Priority       int      `json:"priority"`
	Pair           string   `json:"pair,omitempty"`
	Skills         []string `json:"skills,omitempty"`
	TrackingNumber string   `json:"trackingNumber"`
	OrderNo        string   `json:"orderNo"`
	InvoiceNo      string   `json:"invoiceNo"`
	ReferenceNo    string   `json:"referenceNo"`
	Revenue        float64  `json:"revenue"`
	Cost           float64  `json:"cost"`
	Cube           float64  `json:"cube"`
	Pieces         float64  `json:"pieces"`
	Weight         float64  `json:"weight"`

	ServiceType   string     `json:"serviceType,omitempty"`
	ServiceCode   string     `json:"serviceCode,omitempty"`
	CustomerName  string     `json:"customerName,omitempty"`
	Phone         string     `json:"phone,omitempty"`
	Email         string     `json:"email,omitempty"`
	Custom        []fieldDoc `json:"custom,omitempty"`
	ArrivedAt     *int       `json:"arrivedAt,omitempty"`
	OutOfSequence bool       `json:"outOfSequence,omitempty"`
	DepartedAt    *int       `json:"departedAt,omitempty"`
	Proofs        []proofDoc `json:"proofs,omitempty"`
	ContactID     int64      `json:"contactId,omitempty"`
	OrderID       int64      `json:"orderId,omitempty"`
	Rating        *ratingDoc `json:"rating,omitempty"`
}

type ratingDoc struct {
	Score   int    `json:"score"`
	Comment string `json:"comment,omitempty"`
	At      string `json:"at"`
}

type proofDoc struct {
	ID   int64  `json:"id"`
	Kind string `json:"kind"`
	By   string `json:"by,omitempty"`
	Key  string `json:"key"`
	At   string `json:"at"`
}

type fieldDoc struct {
	Name  string `json:"name"`
	Value string `json:"value"`
}

type breakDoc struct {
	Type    string `json:"type"`
	After   int    `json:"after"`
	Minutes int    `json:"minutes"`
	Repeats int    `json:"repeats"`
	// From is how breaks were stored when they had a time of day.
	From int `json:"from,omitempty"`
}

type eventDoc struct {
	At   string `json:"at"`
	Kind string `json:"kind"`
	Text string `json:"text"`
	By   string `json:"by,omitempty"`
}

// each converts a list; what was stored without it reads back as empty, not as missing.
func each[A, B any](list []A, to func(A) B) []B {
	out := make([]B, len(list))
	for i, v := range list {
		out[i] = to(v)
	}
	return out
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
		ServiceSeconds: d.ServiceSeconds, Priority: d.Priority, Pair: d.Pair, Skills: d.Skills,
		TrackingNumber: d.TrackingNumber, OrderNo: d.OrderNo, InvoiceNo: d.InvoiceNo, ReferenceNo: d.ReferenceNo,
		Revenue: d.Revenue, Cost: d.Cost, Cube: d.Cube, Pieces: d.Pieces, Weight: d.Weight,
		ServiceType: d.ServiceType, ServiceCode: d.ServiceCode, CustomerName: d.CustomerName, Phone: d.Phone, Email: d.Email,
		Custom: each(d.Custom, func(f domain.Field) fieldDoc { return fieldDoc(f) }), ArrivedAt: d.ArrivedAt, DepartedAt: d.DepartedAt, OutOfSequence: d.OutOfSequence,
		Proofs: each(d.Proofs, func(p domain.Proof) proofDoc { return proofDoc(p) }), ContactID: d.ContactID, OrderID: d.OrderID, Rating: (*ratingDoc)(d.Rating),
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
		ServiceSeconds: d.ServiceSeconds, Priority: d.Priority, Pair: d.Pair, Skills: d.Skills,
		TrackingNumber: d.TrackingNumber, OrderNo: d.OrderNo, InvoiceNo: d.InvoiceNo, ReferenceNo: d.ReferenceNo,
		Revenue: d.Revenue, Cost: d.Cost, Cube: d.Cube, Pieces: d.Pieces, Weight: d.Weight,
		ServiceType: d.ServiceType, ServiceCode: d.ServiceCode, CustomerName: d.CustomerName, Phone: d.Phone, Email: d.Email,
		Custom: each(d.Custom, func(f fieldDoc) domain.Field { return domain.Field(f) }), ArrivedAt: d.ArrivedAt, DepartedAt: d.DepartedAt, OutOfSequence: d.OutOfSequence,
		Proofs: each(d.Proofs, func(p proofDoc) domain.Proof { return domain.Proof(p) }), ContactID: d.ContactID, OrderID: d.OrderID, Rating: (*domain.Rating)(d.Rating),
	}
}

type settingsDoc struct {
	RoundTrip       bool    `json:"roundTrip"`
	AutoOptimize    bool    `json:"autoOptimize"`
	LockLast        bool    `json:"lockLast"`
	TravelSlowdown  int     `json:"travelSlowdown"`
	ServiceSlowdown int     `json:"serviceSlowdown"`
	TravelMode      string  `json:"travelMode"`
	DistanceUnit    string  `json:"distanceUnit"`
	DirectionsBias  string  `json:"directionsBias"`
	AvoidHighways   bool    `json:"avoidHighways"`
	AvoidTolls      bool    `json:"avoidTolls"`
	UTurns          string  `json:"uTurns"`
	LeftTurns       string  `json:"leftTurns"`
	RightTurns      string  `json:"rightTurns"`
	AvoidZones      []int64 `json:"avoidZones"`

	ServiceOverrideSeconds int `json:"serviceOverrideSeconds"`

	FlexibleStart bool `json:"flexibleStart"`
	StartEarliest int  `json:"startEarliest"`
	StartLatest   int  `json:"startLatest"`

	PreTripMinutes  int `json:"preTripMinutes"`
	PostTripMinutes int `json:"postTripMinutes"`

	BundleBy           string `json:"bundleBy"`
	BundleFirstSeconds int    `json:"bundleFirstSeconds"`
	BundleNextSeconds  int    `json:"bundleNextSeconds"`

	PriorityDistance int `json:"priorityDistance"`
	PriorityTravel   int `json:"priorityTravel"`
	PriorityWait     int `json:"priorityWait"`
}

type routeDoc struct {
	ID               string            `json:"id"`
	Name             string            `json:"name"`
	Date             string            `json:"date"`
	StartMinutes     int               `json:"startMinutes"`
	CreatedAt        string            `json:"createdAt"`
	Driver           *string           `json:"driver"`
	Vehicle          *string           `json:"vehicle"`
	Facility         *string           `json:"facility"`
	Contract         *string           `json:"contract"`
	Status           string            `json:"status"`
	DispatchedAt     *string           `json:"dispatchedAt"`
	Locked           bool              `json:"locked"`
	Settings         settingsDoc       `json:"settings"`
	Destinations     []destinationDoc  `json:"destinations"`
	Roads            []legDoc          `json:"roads,omitempty"`
	Customer         *string           `json:"customer,omitempty"`
	Crew             *string           `json:"crew,omitempty"`
	Equipment        []string          `json:"equipment,omitempty"`
	Custom           []fieldDoc        `json:"custom,omitempty"`
	Breaks           []breakDoc        `json:"breaks,omitempty"`
	Share            string            `json:"share,omitempty"`
	Events           []eventDoc        `json:"events,omitempty"`
	Recurrence       *recurrenceDoc    `json:"recurrence,omitempty"`
	Messages         []messageDoc      `json:"messages,omitempty"`
	Alerts           []alertDoc        `json:"alerts,omitempty"`
	AdherenceAlertAt string            `json:"adherenceAlertAt,omitempty"`
	TemplateID       string            `json:"templateId,omitempty"`
	Notifications    []notificationDoc `json:"notifications,omitempty"`
}

type notificationDoc struct {
	ID      int64  `json:"id"`
	At      string `json:"at"`
	Event   string `json:"event"`
	Channel string `json:"channel"`
	StopID  int64  `json:"stopId"`
	Alias   string `json:"alias"`
	To      string `json:"to"`
	Subject string `json:"subject,omitempty"`
	Text    string `json:"text"`
	Status  string `json:"status"`
}

type alertDoc struct {
	ID   int64  `json:"id"`
	At   string `json:"at"`
	Kind string `json:"kind"`
	Text string `json:"text"`
}

type messageDoc struct {
	ID   int64  `json:"id"`
	At   string `json:"at"`
	Text string `json:"text"`
	By   string `json:"by,omitempty"`
}

type recurrenceRuleDoc struct {
	From      string `json:"from"`
	To        string `json:"to,omitempty"`
	Forever   bool   `json:"forever,omitempty"`
	Frequency string `json:"frequency"`
	Every     int    `json:"every"`
	Active    bool   `json:"active"`
}

type exceptionDoc struct {
	Date   string `json:"date"`
	Active bool   `json:"active"`
}

type recurrenceDoc struct {
	Rules       []recurrenceRuleDoc `json:"rules"`
	Exceptions  []exceptionDoc      `json:"exceptions"`
	AdvanceDays int                 `json:"advanceDays"`
	Generated   []string            `json:"generated,omitempty"`
}

func recurrenceToDoc(r *domain.Recurrence) *recurrenceDoc {
	if r == nil {
		return nil
	}
	return &recurrenceDoc{
		Rules:       each(r.Rules, func(v domain.RecurrenceRule) recurrenceRuleDoc { return recurrenceRuleDoc(v) }),
		Exceptions:  each(r.Exceptions, func(v domain.Exception) exceptionDoc { return exceptionDoc(v) }),
		AdvanceDays: r.AdvanceDays, Generated: r.Generated,
	}
}

func (r *recurrenceDoc) toDomain() *domain.Recurrence {
	if r == nil {
		return nil
	}
	return &domain.Recurrence{
		Rules:       each(r.Rules, func(v recurrenceRuleDoc) domain.RecurrenceRule { return domain.RecurrenceRule(v) }),
		Exceptions:  each(r.Exceptions, func(v exceptionDoc) domain.Exception { return domain.Exception(v) }),
		AdvanceDays: r.AdvanceDays, Generated: r.Generated,
	}
}

type legDoc struct {
	From int64   `json:"from"`
	To   int64   `json:"to"`
	Km   float64 `json:"km"`
	Min  float64 `json:"min"`
}

func toDoc(r domain.Route) routeDoc {
	stops := make([]destinationDoc, len(r.Destinations))
	for i, d := range r.Destinations {
		stops[i] = destinationToDoc(d)
	}
	var roads []legDoc
	for _, leg := range r.Roads {
		roads = append(roads, legDoc(leg))
	}
	var events []eventDoc
	for _, e := range r.Events {
		events = append(events, eventDoc(e))
	}
	return routeDoc{
		Customer: r.Customer, Crew: r.Crew, Equipment: r.Equipment, Share: r.Share, Events: events,
		Recurrence: recurrenceToDoc(r.Recurrence), TemplateID: r.TemplateID,
		Messages: each(r.Messages, func(m domain.Message) messageDoc { return messageDoc(m) }),
		Alerts:   each(r.Alerts, func(a domain.Alert) alertDoc { return alertDoc(a) }), AdherenceAlertAt: r.AdherenceAlertAt,
		Notifications: each(r.Notifications, func(n domain.Notification) notificationDoc { return notificationDoc(n) }),
		Custom:        each(r.Custom, func(f domain.Field) fieldDoc { return fieldDoc(f) }),
		Breaks: each(r.Breaks, func(b domain.Break) breakDoc {
			return breakDoc{Type: b.Type, After: b.After, Minutes: b.Minutes, Repeats: b.Repeats}
		}),
		Roads: roads,
		ID:    r.ID, Name: r.Name, Date: r.Date, StartMinutes: r.StartMinutes, CreatedAt: r.CreatedAt,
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
	var roads []domain.Leg
	for _, leg := range r.Roads {
		roads = append(roads, domain.Leg(leg))
	}
	var events []domain.Event
	for _, e := range r.Events {
		events = append(events, domain.Event(e))
	}
	equipment := r.Equipment
	if equipment == nil {
		equipment = []string{}
	}
	return domain.Route{
		Customer: r.Customer, Crew: r.Crew, Equipment: equipment, Share: r.Share, Events: events,
		Recurrence: r.Recurrence.toDomain(), TemplateID: r.TemplateID,
		Messages: each(r.Messages, func(m messageDoc) domain.Message { return domain.Message(m) }),
		Alerts:   each(r.Alerts, func(a alertDoc) domain.Alert { return domain.Alert(a) }), AdherenceAlertAt: r.AdherenceAlertAt,
		Notifications: each(r.Notifications, func(n notificationDoc) domain.Notification { return domain.Notification(n) }),
		Custom:        each(r.Custom, func(f fieldDoc) domain.Field { return domain.Field(f) }),
		Breaks: each(r.Breaks, func(b breakDoc) domain.Break {
			if b.Type == "" {
				return domain.Break{Type: domain.AfterElapsed, After: max(1, b.From-r.StartMinutes), Minutes: b.Minutes, Repeats: 1}
			}
			return domain.Break{Type: b.Type, After: b.After, Minutes: b.Minutes, Repeats: b.Repeats}
		}),
		Roads: roads,
		ID:    r.ID, Name: r.Name, Date: r.Date, StartMinutes: r.StartMinutes, CreatedAt: r.CreatedAt,
		Driver: r.Driver, Vehicle: r.Vehicle, Facility: r.Facility, Contract: r.Contract,
		Status: r.Status, DispatchedAt: r.DispatchedAt, Locked: r.Locked,
		Settings: domain.Settings(r.Settings), Destinations: stops,
	}
}
