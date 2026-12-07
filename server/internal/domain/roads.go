// Which legs of the road network a route needs.
package domain

// Path is the destinations in the order they are driven to, back to the start on a round trip.
func (r Route) Path() []Destination {
	if r.Settings.RoundTrip && len(r.Destinations) > 1 {
		return append(r.Destinations[:len(r.Destinations):len(r.Destinations)], r.Destinations[0])
	}
	return r.Destinations
}

// NeedsRoads tells whether a leg of the route is not known.
func (r Route) NeedsRoads() bool { return len(r.ownLegs()) < len(r.Path())-1 }

// ownLegs are the known legs the route drives, in driving order.
func (r Route) ownLegs() []Leg {
	known := make(map[[2]int64]Leg, len(r.Roads))
	for _, leg := range r.Roads {
		known[[2]int64{leg.From, leg.To}] = leg
	}
	var out []Leg
	path := r.Path()
	for i := 1; i < len(path); i++ {
		if leg, ok := known[[2]int64{path[i-1].ID, path[i].ID}]; ok {
			out = append(out, leg)
		}
	}
	return out
}

// TrimRoads forgets the legs the route does not drive.
func (r *Route) TrimRoads() { r.Roads = r.ownLegs() }
