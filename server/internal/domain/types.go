// Package domain is the innermost layer: the route model, its rules and estimates.
// It imports only the standard library.
package domain

import "reflect"

const (
	Planned   = "planned"
	Started   = "started"
	Paused    = "paused"
	Completed = "completed"
)

type Destination struct {
	ID             int64
	Alias          string
	Address        string
	IsDepot        bool
	Lat            float64
	Lng            float64
	StopType       string
	VisitStatus    string
	TimeWindows    []TimeWindow
	Notes          []Note
	Proofs         []Proof
	ServiceSeconds int
	Priority       int
	// Pair ties a PICKUP to the DELIVERY that takes what was picked up: they share the label,
	// and the pickup comes first. Empty for a stop that is not part of a pair.
	Pair string
	// Skills are what the stop asks of the driver and the vehicle, together.
	Skills         []string
	TrackingNumber string
	OrderNo        string
	InvoiceNo      string
	ReferenceNo    string
	Revenue        float64
	Cost           float64
	Cube           float64
	Pieces         float64
	Weight         float64
	ServiceType    string
	ServiceCode    string
	CustomerName   string
	Phone          string
	Email          string
	Custom         []Field
	// ArrivedAt and DepartedAt are what was reported, minutes from midnight of the route date.
	ArrivedAt  *int
	DepartedAt *int
	// OutOfSequence is set when the driver reported it while an earlier stop was still to be visited.
	OutOfSequence bool
	// ContactID is the address book contact it was made from, 0 for none.
	ContactID int64
	// OrderID is the order it was made from, 0 for none.
	OrderID int64
	// Rating is what the customer said of the delivery; nil until they did.
	Rating *Rating
}

// NewDestination is a stop that has no order data yet.
func NewDestination(id int64, alias, address string, lat, lng float64) Destination {
	return Destination{
		ID: id, Alias: alias, Address: address, Lat: lat, Lng: lng,
		StopType: "DELIVERY", ServiceSeconds: 300, Priority: 1,
		VisitStatus: Pending, TimeWindows: []TimeWindow{}, Notes: []Note{}, Custom: []Field{},
	}
}

type Settings struct {
	RoundTrip       bool
	AutoOptimize    bool
	LockLast        bool
	TravelSlowdown  int
	ServiceSlowdown int
	TravelMode      string
	DistanceUnit    string
	DirectionsBias  string
	AvoidHighways   bool
	AvoidTolls      bool
	UTurns          string
	LeftTurns       string
	RightTurns      string
	// AvoidZones are the avoidance zones (territories with Avoid set) whose stops the route leaves out.
	AvoidZones []int64
	// ServiceOverrideSeconds replaces the service time of every stop in estimates; 0 keeps their own.
	ServiceOverrideSeconds int
	// FlexibleStart lets optimization pick the start time between StartEarliest and StartLatest
	// (minutes from midnight) instead of keeping the route's own.
	FlexibleStart              bool
	StartEarliest, StartLatest int
	// PreTripMinutes is reserved at the start before the route leaves, PostTripMinutes after the last stop.
	PreTripMinutes, PostTripMinutes int
	// BundleBy groups destinations that share an address ("address") or a point ("coordinates") into one
	// bundle: the first of them in route order gets BundleFirstSeconds, the others BundleNextSeconds.
	// "" or "none" is off; a time of 0 keeps the stop's own.
	BundleBy                              string
	BundleFirstSeconds, BundleNextSeconds int
	// PriorityDistance, PriorityTravel and PriorityWait (0–100) set how much optimization cares about the
	// distance, the time on the road and the time spent waiting for a window to open. All 0 means
	// untuned: the directions bias decides, and waiting counts only inside the total duration.
	PriorityDistance, PriorityTravel, PriorityWait int
}

// Same tells whether two sets of settings are alike.
func (s Settings) Same(o Settings) bool {
	if len(s.AvoidZones) == 0 {
		s.AvoidZones = nil
	}
	if len(o.AvoidZones) == 0 {
		o.AvoidZones = nil
	}
	return reflect.DeepEqual(s, o)
}

func DefaultSettings() Settings {
	return Settings{
		RoundTrip: true, AutoOptimize: true, TravelMode: "driving", DistanceUnit: "km",
		DirectionsBias: "time", UTurns: "allow", LeftTurns: "allow", RightTurns: "allow",
	}
}

type Route struct {
	ID           string
	Name         string
	Date         string // YYYY-MM-DD
	StartMinutes int    // from midnight
	CreatedAt    string
	Driver       *string
	Vehicle      *string
	Facility     *string
	Contract     *string
	Status       string
	DispatchedAt *string
	Locked       bool
	Settings     Settings
	Destinations []Destination // the first one is the start depot
	// Roads are the legs of the route that the router knows; the others are estimated.
	Roads     []Leg
	Customer  *string
	Crew      *string
	Equipment []string
	Custom    []Field
	Breaks    []Break // in the order of their time
	// Share is the secret of the public read-only link, empty when there is none.
	Share string
	// Events are what happened to the route, oldest first.
	Events []Event
	// Recurrence is set on a route template, which is never driven; TemplateID names the template a route came from.
	Recurrence *Recurrence
	// Messages are what the office told the driver, oldest first.
	Messages []Message
	// Alerts are what the driver was told about the order of the visits, oldest first; AdherenceAlertAt is
	// when they were last warned about low adherence (RFC 3339).
	Alerts           []Alert
	AdherenceAlertAt string
	TemplateID       string
	// Notifications are the messages written for the customers of the stops, oldest first.
	Notifications []Notification
}

// Leg is the road from one destination to another.
type Leg struct {
	From, To int64 // destination ids
	Km       float64
	Min      float64 // by car, without slowdown
}

type Point struct{ Lat, Lng float64 }
