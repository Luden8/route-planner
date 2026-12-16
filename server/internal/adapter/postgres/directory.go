package postgres

import "routeplanner/internal/domain"

type vehicleDoc struct {
	Name       string   `json:"name"`
	Cube       float64  `json:"cube"`
	Pieces     float64  `json:"pieces"`
	Weight     float64  `json:"weight"`
	Revenue    float64  `json:"revenue"`
	Attributes []string `json:"attributes,omitempty"`
}

type profileDoc struct {
	Name         string      `json:"name"`
	RoutePrefix  string      `json:"routePrefix,omitempty"`
	StartMinutes int         `json:"startMinutes"`
	Facility     *string     `json:"facility,omitempty"`
	Driver       *string     `json:"driver,omitempty"`
	Vehicle      *string     `json:"vehicle,omitempty"`
	Settings     settingsDoc `json:"settings"`
}

type directoryDoc struct {
	Profiles       []profileDoc        `json:"profiles,omitempty"`
	DefaultProfile string              `json:"defaultProfile,omitempty"`
	Drivers        []string            `json:"drivers,omitempty"`
	Facilities     []string            `json:"facilities,omitempty"`
	Contracts      []string            `json:"contracts,omitempty"`
	Customers      []string            `json:"customers,omitempty"`
	Crews          []string            `json:"crews,omitempty"`
	Vehicles       []vehicleDoc        `json:"vehicles,omitempty"`
	Skills         map[string][]string `json:"skills,omitempty"`
	Depot          *depotDoc           `json:"depot,omitempty"`
}

type depotDoc struct {
	Address string  `json:"address"`
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
}

func directoryToDoc(d domain.Directory) directoryDoc {
	return directoryDoc{
		Depot: (*depotDoc)(d.Depot), Skills: d.Skills, DefaultProfile: d.DefaultProfile,
		Profiles: each(d.Profiles, func(v domain.Profile) profileDoc {
			return profileDoc{v.Name, v.RoutePrefix, v.StartMinutes, v.Facility, v.Driver, v.Vehicle, settingsDoc(v.Settings)}
		}),
		Drivers: d.Drivers, Facilities: d.Facilities, Contracts: d.Contracts, Customers: d.Customers, Crews: d.Crews,
		Vehicles: each(d.Vehicles, func(v domain.Vehicle) vehicleDoc { return vehicleDoc(v) }),
	}
}

func (d directoryDoc) toDomain() domain.Directory {
	return domain.Directory{
		Depot: (*domain.Depot)(d.Depot), Skills: d.Skills, DefaultProfile: d.DefaultProfile,
		Profiles: each(d.Profiles, func(v profileDoc) domain.Profile {
			return domain.Profile{Name: v.Name, RoutePrefix: v.RoutePrefix, StartMinutes: v.StartMinutes, Facility: v.Facility, Driver: v.Driver, Vehicle: v.Vehicle, Settings: domain.Settings(v.Settings)}
		}),
		Drivers: d.Drivers, Facilities: d.Facilities, Contracts: d.Contracts, Customers: d.Customers, Crews: d.Crews,
		Vehicles: each(d.Vehicles, func(v vehicleDoc) domain.Vehicle { return domain.Vehicle(v) }),
	}
}
