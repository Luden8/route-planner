// Package domain is the innermost layer: the route model, its rules and estimates.
// It imports only the standard library.
package domain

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
	ServiceSeconds int
	Priority       int
	TrackingNumber string
	OrderNo        string
	InvoiceNo      string
	ReferenceNo    string
	Revenue        float64
	Cost           float64
	Cube           float64
	Pieces         float64
	Weight         float64
}

// NewDestination is a stop that has no order data yet.
func NewDestination(id int64, alias, address string, lat, lng float64) Destination {
	return Destination{
		ID: id, Alias: alias, Address: address, Lat: lat, Lng: lng,
		StopType: "DELIVERY", ServiceSeconds: 300, Priority: 1,
		VisitStatus: Pending, TimeWindows: []TimeWindow{}, Notes: []Note{},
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
	// ServiceOverrideSeconds replaces the service time of every stop in estimates; 0 keeps their own.
	ServiceOverrideSeconds int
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
}
