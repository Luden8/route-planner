package domain

// Fix is where the driver was at a moment, as a device reported it.
type Fix struct {
	Second   int // from midnight of the route date
	Lat, Lng float64
	SpeedKmh float64
}
