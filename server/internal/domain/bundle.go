package domain

import (
	"fmt"
	"strings"
)

// BundleOptions are the ways destinations are grouped into bundles; "" and "none" mean no bundling.
var BundleOptions = []string{"none", "address", "coordinates"}

// bundleKey says which bundle a destination belongs to; "" for one that never does (the depot, or a stop
// without the thing it is grouped by).
func bundleKey(by string, d Destination) string {
	if d.IsDepot {
		return ""
	}
	switch by {
	case "address":
		return strings.ToLower(strings.Join(strings.Fields(d.Address), " "))
	case "coordinates":
		return fmt.Sprintf("%.5f,%.5f", d.Lat, d.Lng)
	}
	return ""
}

// BundleGroups numbers the bundles of a list of destinations: two or more of them with the same key.
// A stop outside every bundle gets -1. The second result is how many bundles there are.
func (s Settings) BundleGroups(stops []Destination) (group []int, count int) {
	group = make([]int, len(stops))
	size := map[string]int{}
	for _, d := range stops {
		if k := bundleKey(s.BundleBy, d); k != "" {
			size[k]++
		}
	}
	ids := map[string]int{}
	for i, d := range stops {
		group[i] = -1
		if k := bundleKey(s.BundleBy, d); k != "" && size[k] > 1 {
			id, ok := ids[k]
			if !ok {
				id = len(ids)
				ids[k] = id
			}
			group[i] = id
		}
	}
	return group, len(ids)
}

// bundleRoles tells, in route order, the first destination of every bundle from the ones that follow it.
func (s Settings) bundleRoles(stops []Destination) []bundleRole {
	roles := make([]bundleRole, len(stops))
	if s.BundleBy == "" || s.BundleBy == "none" {
		return roles
	}
	group, count := s.BundleGroups(stops)
	seen := make([]bool, count)
	for i, g := range group {
		switch {
		case g < 0:
		case seen[g]:
			roles[i] = bundleNext
		default:
			seen[g] = true
			roles[i] = bundleFirst
		}
	}
	return roles
}
