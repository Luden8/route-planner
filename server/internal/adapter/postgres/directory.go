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

type quantityRangeDoc struct {
	Min    int    `json:"min"`
	Max    int    `json:"max"`
	Method string `json:"method"`
	Impact int    `json:"impact"`
}

type serviceRuleDoc struct {
	Name        string             `json:"name"`
	ServiceType string             `json:"serviceType"`
	Customer    string             `json:"customer,omitempty"`
	BaseSeconds int                `json:"baseSeconds"`
	Relative    bool               `json:"relative,omitempty"`
	Priority    int                `json:"priority,omitempty"`
	Ranges      []quantityRangeDoc `json:"ranges,omitempty"`
}

type directoryDoc struct {
	ServiceRules   []serviceRuleDoc    `json:"serviceRules,omitempty"`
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
	Alerts         alertsDoc           `json:"alerts,omitempty"`
	Geofences      geofencesDoc        `json:"geofences,omitempty"`
	Notifications  notificationsDoc    `json:"notifications,omitempty"`
	TrackingPage   trackingPageDoc     `json:"trackingPage,omitempty"`
	Survey         surveyDoc           `json:"survey,omitempty"`
}

type surveyDoc struct {
	Question string `json:"question,omitempty"`
	LogoURL  string `json:"logoUrl,omitempty"`
	Color    string `json:"color,omitempty"`
}

type trackingPageDoc struct {
	LogoURL          string   `json:"logoUrl,omitempty"`
	BaseURL          string   `json:"baseUrl,omitempty"`
	HideDriverName   bool     `json:"hideDriverName,omitempty"`
	Phone            string   `json:"phone,omitempty"`
	HideAddress      bool     `json:"hideAddress,omitempty"`
	ETAPadding       int      `json:"etaPadding,omitempty"`
	ExpireHours      int      `json:"expireHours,omitempty"`
	HideAddressHours int      `json:"hideAddressHours,omitempty"`
	DriverWithin     int      `json:"driverWithin,omitempty"`
	ETASource        string   `json:"etaSource,omitempty"`
	OrderTitle       string   `json:"orderTitle,omitempty"`
	OrderFields      []string `json:"orderFields,omitempty"`
	Gallery          string   `json:"gallery,omitempty"`
	ShowNotes        bool     `json:"showNotes,omitempty"`
}

type templateDoc struct {
	Event   string `json:"event"`
	Channel string `json:"channel"`
	Subject string `json:"subject,omitempty"`
	Text    string `json:"text"`
	Enabled bool   `json:"enabled,omitempty"`
}

type notificationsDoc struct {
	Templates []templateDoc `json:"templates,omitempty"`
	From      int           `json:"from,omitempty"`
	To        int           `json:"to,omitempty"`
}

type geofencesDoc struct {
	Auto            bool `json:"auto,omitempty"`
	Radius          int  `json:"radius,omitempty"`
	MinVisitSeconds int  `json:"minVisitSeconds,omitempty"`
}

type alertsDoc struct {
	Voice     bool `json:"voice,omitempty"`
	Adherence *int `json:"adherence,omitempty"`
}

type depotDoc struct {
	Address string  `json:"address"`
	Lat     float64 `json:"lat"`
	Lng     float64 `json:"lng"`
}

func directoryToDoc(d domain.Directory) directoryDoc {
	return directoryDoc{
		Depot: (*depotDoc)(d.Depot), Skills: d.Skills, DefaultProfile: d.DefaultProfile, Alerts: alertsDoc(d.Alerts), Geofences: geofencesDoc(d.Geofences), TrackingPage: trackingPageDoc(d.TrackingPage), Survey: surveyDoc(d.Survey),
		Notifications: notificationsDoc{Templates: each(d.Notifications.Templates, func(t domain.Template) templateDoc { return templateDoc(t) }), From: d.Notifications.From, To: d.Notifications.To},
		ServiceRules: each(d.ServiceRules, func(v domain.ServiceRule) serviceRuleDoc {
			return serviceRuleDoc{v.Name, v.ServiceType, v.Customer, v.BaseSeconds, v.Relative, v.Priority,
				each(v.Ranges, func(q domain.QuantityRange) quantityRangeDoc { return quantityRangeDoc(q) })}
		}),
		Profiles: each(d.Profiles, func(v domain.Profile) profileDoc {
			return profileDoc{v.Name, v.RoutePrefix, v.StartMinutes, v.Facility, v.Driver, v.Vehicle, settingsDoc(v.Settings)}
		}),
		Drivers: d.Drivers, Facilities: d.Facilities, Contracts: d.Contracts, Customers: d.Customers, Crews: d.Crews,
		Vehicles: each(d.Vehicles, func(v domain.Vehicle) vehicleDoc { return vehicleDoc(v) }),
	}
}

func (d directoryDoc) toDomain() domain.Directory {
	return domain.Directory{
		Depot: (*domain.Depot)(d.Depot), Skills: d.Skills, DefaultProfile: d.DefaultProfile, Alerts: domain.DriverAlerts(d.Alerts), Geofences: domain.Geofences(d.Geofences), TrackingPage: domain.TrackingPage(d.TrackingPage), Survey: domain.Survey(d.Survey),
		Notifications: domain.Notifications{Templates: each(d.Notifications.Templates, func(t templateDoc) domain.Template { return domain.Template(t) }), From: d.Notifications.From, To: d.Notifications.To},
		ServiceRules: each(d.ServiceRules, func(v serviceRuleDoc) domain.ServiceRule {
			return domain.ServiceRule{Name: v.Name, ServiceType: v.ServiceType, Customer: v.Customer, BaseSeconds: v.BaseSeconds, Relative: v.Relative, Priority: v.Priority,
				Ranges: each(v.Ranges, func(q quantityRangeDoc) domain.QuantityRange { return domain.QuantityRange(q) })}
		}),
		Profiles: each(d.Profiles, func(v profileDoc) domain.Profile {
			return domain.Profile{Name: v.Name, RoutePrefix: v.RoutePrefix, StartMinutes: v.StartMinutes, Facility: v.Facility, Driver: v.Driver, Vehicle: v.Vehicle, Settings: domain.Settings(v.Settings)}
		}),
		Drivers: d.Drivers, Facilities: d.Facilities, Contracts: d.Contracts, Customers: d.Customers, Crews: d.Crews,
		Vehicles: each(d.Vehicles, func(v vehicleDoc) domain.Vehicle { return domain.Vehicle(v) }),
	}
}
