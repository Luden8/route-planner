// Pickups and drop-offs: what is picked up at one stop is taken to another, so the pickup
// comes first. The two share a label (Destination.Pair).
package domain

import "slices"

const (
	pickupType  = "PICKUP"
	dropoffType = "DELIVERY"
)

func (d Destination) pickup() bool  { return d.Pair != "" && d.StopType == pickupType }
func (d Destination) dropoff() bool { return d.Pair != "" && d.StopType == dropoffType }

// hasPairs tells whether any stop has to wait for another.
func hasPairs(stops []Destination) bool {
	return slices.ContainsFunc(stops, Destination.dropoff) && slices.ContainsFunc(stops, Destination.pickup)
}

// pickupsBefore lists, for the drop-off at every position, the positions of the pickups it must follow.
// Only what is in the list is looked at: a pickup outside it is already done or cannot be moved.
func pickupsBefore(stops []Destination) [][]int {
	out := make([][]int, len(stops))
	for i, d := range stops {
		if !d.dropoff() {
			continue
		}
		for k, other := range stops {
			if other.pickup() && other.Pair == d.Pair {
				out[i] = append(out[i], k)
			}
		}
	}
	return out
}

// inOrder tells whether every drop-off in the path comes after all the pickups of its pair.
func inOrder(path []Destination) bool {
	left := map[string]int{}
	for _, d := range path {
		if d.pickup() {
			left[d.Pair]++
		}
	}
	for _, d := range path {
		switch {
		case d.pickup():
			left[d.Pair]--
		case d.dropoff() && left[d.Pair] > 0:
			return false
		}
	}
	return true
}

// pairPriorities gives every stop of a pair the number of the more important of the two, so
// that priority never puts a drop-off ahead of its pickup.
func pairPriorities(stops []Destination) map[int64]int {
	best := map[string]int{}
	for _, d := range stops {
		if d.pickup() || d.dropoff() {
			if old, ok := best[d.Pair]; !ok || d.Priority < old {
				best[d.Pair] = d.Priority
			}
		}
	}
	out := make(map[int64]int, len(stops))
	for _, d := range stops {
		out[d.ID] = d.Priority
		if d.pickup() || d.dropoff() {
			out[d.ID] = best[d.Pair]
		}
	}
	return out
}

// ordered tells whether the order, positions in the route, keeps every drop-off after its
// pickups. at is scratch space of the route's size.
func ordered(order []int, before [][]int, at []int) bool {
	for k, i := range order {
		at[i] = k
	}
	for _, i := range order {
		for _, p := range before[i] {
			if at[p] > at[i] {
				return false
			}
		}
	}
	return true
}

// repair moves drop-offs that come too early to just after their last pickup.
func repair(order []int, before [][]int, low, high int) []int {
	order = slices.Clone(order)
	for k := low; k < high; k++ {
		for {
			latest := -1
			for _, p := range before[order[k]] {
				latest = max(latest, slices.Index(order[:high], p))
			}
			if latest <= k {
				break
			}
			moved := order[k]
			copy(order[k:latest], order[k+1:latest+1])
			order[latest] = moved
		}
	}
	return order
}
