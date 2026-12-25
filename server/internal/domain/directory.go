// Who and what routes are assigned to.
package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// Vehicle can carry this much; 0 means there is no limit.
type Vehicle struct {
	Name                 string
	Cube, Pieces, Weight float64
	Revenue              float64 // what one run should bring in, not a limit
	// Attributes are what the vehicle has, for the destinations that ask for it.
	Attributes []string
}

// Directory holds what a team sets once: the names that routes are assigned to and where
// they start.
type Directory struct {
	Drivers, Facilities, Contracts, Customers, Crews []string
	Vehicles                                         []Vehicle
	// Skills of the drivers by name; a driver with none has no entry.
	Skills map[string][]string
	// Profiles are the sets of route settings to start routes from; DefaultProfile is the one the forms
	// offer first, empty while there are none.
	Profiles       []Profile
	DefaultProfile string
	// ServiceRules work out the service time of a stop from what it is.
	ServiceRules []ServiceRule
	// Depot is where new routes start; nil until one is chosen.
	Depot *Depot
	// Alerts say what drivers are told about the order of their visits.
	Alerts DriverAlerts
	// Geofences say how a driver's positions tell that they are at a stop.
	Geofences Geofences
	// Notifications say what the customers of the stops are told.
	Notifications Notifications
	// TrackingPage is how the order tracking page looks.
	TrackingPage TrackingPage
	// Survey is how the page where customers rate a delivery looks.
	Survey Survey
}

type Depot struct {
	Address  string
	Lat, Lng float64
}

func (d *Directory) SetDepot(depot Depot) error {
	depot.Address = strings.TrimSpace(depot.Address)
	if depot.Address == "" {
		return RuleError("An address is needed")
	}
	d.Depot = &depot
	return nil
}

const (
	maxEntries   = 500
	ErrNoEntry   = NotFoundError("There is no such entry")
	errDuplicate = RuleError("There is already one with that name")
)

// The lists of a directory by the names the API calls them.
const (
	Drivers    = "drivers"
	Vehicles   = "vehicles"
	Facilities = "facilities"
	Contracts  = "contracts"
	Customers  = "customers"
	Crews      = "crews"
)

func (d *Directory) list(kind string) *[]string {
	switch kind {
	case Drivers:
		return &d.Drivers
	case Facilities:
		return &d.Facilities
	case Contracts:
		return &d.Contracts
	case Customers:
		return &d.Customers
	case Crews:
		return &d.Crews
	}
	return nil
}

func (d *Directory) vehicle(name string) int {
	return slices.IndexFunc(d.Vehicles, func(v Vehicle) bool { return v.Name == name })
}

// Add puts a new name on a list. The vehicle is used by that list only.
func (d *Directory) Add(kind string, entry Vehicle) error {
	entry.Name = strings.TrimSpace(entry.Name)
	switch {
	case entry.Name == "":
		return RuleError("A name is needed")
	case utf8.RuneCountInString(entry.Name) > 100:
		return RuleError("The name is too long")
	}
	if kind == Vehicles {
		if d.vehicle(entry.Name) >= 0 {
			return errDuplicate
		}
		if len(d.Vehicles) >= maxEntries {
			return RuleError("The list is full")
		}
		d.Vehicles = append(slices.Clone(d.Vehicles), entry)
		return nil
	}
	list := d.list(kind)
	switch {
	case list == nil:
		return ErrNoEntry
	case slices.Contains(*list, entry.Name):
		return errDuplicate
	case len(*list) >= maxEntries:
		return RuleError("The list is full")
	}
	*list = append(slices.Clone(*list), entry.Name)
	return nil
}

// SetCapacity changes what a vehicle can carry.
func (d *Directory) SetCapacity(entry Vehicle) error {
	i := d.vehicle(entry.Name)
	if i < 0 {
		return ErrNoEntry
	}
	d.Vehicles = slices.Clone(d.Vehicles)
	// What a vehicle has is set on its own, not with its capacity.
	entry.Attributes = d.Vehicles[i].Attributes
	d.Vehicles[i] = entry
	return nil
}

func (d *Directory) Remove(kind, name string) error {
	if kind == Vehicles {
		i := d.vehicle(name)
		if i < 0 {
			return ErrNoEntry
		}
		d.Vehicles = slices.Delete(slices.Clone(d.Vehicles), i, i+1)
		return nil
	}
	list := d.list(kind)
	if list == nil || !slices.Contains(*list, name) {
		return ErrNoEntry
	}
	if kind == Drivers && d.Skills[name] != nil {
		next := map[string][]string{}
		for k, v := range d.Skills {
			if k != name {
				next[k] = v
			}
		}
		d.Skills = next
	}
	*list = slices.DeleteFunc(slices.Clone(*list), func(n string) bool { return n == name })
	return nil
}

// Uses tells whether the route is assigned to that name of that list.
func (r Route) Uses(kind, name string) bool {
	field := map[string]*string{
		Drivers: r.Driver, Vehicles: r.Vehicle, Facilities: r.Facility,
		Contracts: r.Contract, Customers: r.Customer, Crews: r.Crew,
	}[kind]
	return field != nil && *field == name
}
