// Destinations that come in bulk, from a file.
package domain

import (
	"fmt"
	"slices"
)

// Place is a point an address search found.
type Place struct {
	Label    string
	Lat, Lng float64
	// Exact is false when only something near the address was found, such as the street.
	Exact bool
}

// UnavailableError is a service the application relies on that does not answer.
type UnavailableError string

func (e UnavailableError) Error() string { return string(e) }

// MaxImport is how many destinations a route takes from a file: optimization stays quick.
const MaxImport = 200

// Arrival is a new destination with whatever else the file knew about it.
type Arrival struct {
	Stop    Destination
	Details StopEdit
	Note    string
}

// AddStops adds all the destinations in the order given, or none if one is refused.
func (r *Route) AddStops(list []Arrival, notedAt string) error {
	if r.Locked {
		return ErrLocked
	}
	if len(r.Destinations)+len(list) > MaxImport+1 {
		return RuleError(fmt.Sprintf("A route takes at most %d destinations", MaxImport))
	}
	next := *r
	next.Destinations = slices.Clone(r.Destinations)
	for i, a := range list {
		next.Destinations = slices.Insert(next.Destinations, movableEnd(next.Destinations, next.Settings.LockLast), a.Stop)
		// The point comes with the stop; editing it here would count as relocating.
		details := a.Details
		details.Alias, details.Address, details.Lat, details.Lng = nil, nil, nil, nil
		err := next.EditStop(a.Stop.ID, details)
		if err == nil && a.Note != "" {
			err = next.AddNote(a.Stop.ID, a.Note, notedAt)
		}
		if err != nil {
			return RuleError(fmt.Sprintf("Destination %d, %s: %s", i+1, a.Stop.Alias, err))
		}
	}
	if len(list) > 0 {
		next.reopen()
	}
	*r = next
	return nil
}
