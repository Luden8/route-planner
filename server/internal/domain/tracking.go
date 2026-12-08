package domain

import "time"

// Fix is where the driver was at a moment, as a device reported it.
type Fix struct {
	Second   int // from midnight of the route date
	Lat, Lng float64
	SpeedKmh float64
}

// Position is where a driver was last reported, and when that report came in: zero if the
// storage does not know.
type Position struct {
	Fix
	Received time.Time
}
