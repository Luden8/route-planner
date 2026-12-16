// Sharing destinations between several vehicles: what the solver is asked and why a
// destination may be left over. The solving itself is outside.
package domain

import (
	"slices"
	"strings"
)

// Load is what a destination takes up, or a vehicle can carry.
type Load struct{ Pieces, Weight, Cube float64 }

// Job is a destination as the solver sees it.
type Job struct {
	ServiceSeconds int
	Windows        []TimeWindow
	Load           Load
	Priority       int // 0 is the highest
	// Skills are what the cart must have, together between its driver and its vehicle.
	Skills []string
}

// Pair is a pickup and the drop-off that takes what it picked up: one cart does both, the pickup first.
// Both are jobs of the problem; Load is what is carried between them.
type Pair struct {
	Pickup, Delivery int
	Load             Load
}

// Cart is a vehicle as the solver sees it.
type Cart struct {
	Capacity Load // 0 means no limit
	MaxJobs  int
	Skills   []string // of the driver and the vehicle together
	Depot    int      // where it starts, and ends if the trip is round: a position among the depots
}

// Problem is a day to be planned. Locations are the depots followed by the jobs.
type Problem struct {
	Km, Min          [][]float64
	Jobs             []Job
	Pairs            []Pair
	Carts            []Cart
	Depots           int // how many there are; none given means one
	StartMin, EndMin int // working hours, minutes from midnight
	RoundTrip        bool
}

// DepotCount is how many locations come before the jobs.
func (p Problem) DepotCount() int { return max(1, p.Depots) }

// Solution lists, for every cart, its jobs in driving order. Jobs on no cart are left over.
type Solution struct{ Routes [][]int }

// Leftover tells which jobs no cart got.
func (s Solution) Leftover(jobs int) []int {
	taken := make([]bool, jobs)
	for _, route := range s.Routes {
		for _, job := range route {
			taken[job] = true
		}
	}
	out := []int{}
	for i, ok := range taken {
		if !ok {
			out = append(out, i)
		}
	}
	return out
}

func (c Cart) holds(l Load) bool {
	fits := func(limit, need float64) bool { return limit == 0 || need <= limit }
	return fits(c.Capacity.Pieces, l.Pieces) && fits(c.Capacity.Weight, l.Weight) && fits(c.Capacity.Cube, l.Cube)
}

// WhyLeft is the most likely reason a job was left over.
func (p Problem) WhyLeft(job int) string {
	j := p.Jobs[job]
	need := j.Load
	for _, pair := range p.Pairs {
		if job == pair.Pickup || job == pair.Delivery {
			need = pair.Load
		}
	}
	asked := j.Skills
	for _, pair := range p.Pairs {
		if job == pair.Pickup {
			asked = append(slices.Clone(asked), p.Jobs[pair.Delivery].Skills...)
		} else if job == pair.Delivery {
			asked = append(slices.Clone(asked), p.Jobs[pair.Pickup].Skills...)
		}
	}
	switch {
	case !slices.ContainsFunc(p.Carts, func(c Cart) bool { return len(Missing(c.Skills, asked)) == 0 }):
		return "No driver and vehicle together have: " + strings.Join(asked, ", ")
	case !slices.ContainsFunc(p.Carts, func(c Cart) bool { return c.holds(need) }):
		return "Too big for every vehicle"
	case len(j.Windows) > 0 && !slices.ContainsFunc(j.Windows, func(w TimeWindow) bool { return w.To >= p.StartMin && w.From <= p.EndMin }):
		return "Its time window is outside the working hours"
	}
	return "No vehicle has the room or the time left"
}

// Matrix is how far and how long it is between every two of the route's destinations.
func (r Route) Matrix() (km, min [][]float64) {
	s := newSearch(r)
	return s.km, s.min
}
