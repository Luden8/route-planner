package postgres

import "routeplanner/internal/domain"

type vehicleDoc struct {
	Name    string  `json:"name"`
	Cube    float64 `json:"cube"`
	Pieces  float64 `json:"pieces"`
	Weight  float64 `json:"weight"`
	Revenue float64 `json:"revenue"`
}

type directoryDoc struct {
	Drivers    []string     `json:"drivers,omitempty"`
	Facilities []string     `json:"facilities,omitempty"`
	Contracts  []string     `json:"contracts,omitempty"`
	Customers  []string     `json:"customers,omitempty"`
	Crews      []string     `json:"crews,omitempty"`
	Vehicles   []vehicleDoc `json:"vehicles,omitempty"`
}

func directoryToDoc(d domain.Directory) directoryDoc {
	return directoryDoc{
		Drivers: d.Drivers, Facilities: d.Facilities, Contracts: d.Contracts, Customers: d.Customers, Crews: d.Crews,
		Vehicles: each(d.Vehicles, func(v domain.Vehicle) vehicleDoc { return vehicleDoc(v) }),
	}
}

func (d directoryDoc) toDomain() domain.Directory {
	return domain.Directory{
		Drivers: d.Drivers, Facilities: d.Facilities, Contracts: d.Contracts, Customers: d.Customers, Crews: d.Crews,
		Vehicles: each(d.Vehicles, func(v vehicleDoc) domain.Vehicle { return domain.Vehicle(v) }),
	}
}
