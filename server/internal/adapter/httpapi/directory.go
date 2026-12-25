// The lists of drivers, vehicles and the rest, and planning a day for several of them.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

// text is what an optional text holds; empty for none.
func text(v *string) string {
	if v == nil {
		return ""
	}
	return *v
}

func number(v *float64) float64 {
	if v == nil {
		return 0
	}
	return *v
}

func vehicleIn(v Vehicle) domain.Vehicle {
	return domain.Vehicle{Name: v.Name, Cube: number(v.Cube), Pieces: number(v.Pieces), Weight: number(v.Weight), Revenue: number(v.Revenue)}
}

func directoryOut(d domain.Directory) Directory {
	names := func(list []string) []string { return append([]string{}, list...) }
	vehicles := make([]Vehicle, len(d.Vehicles))
	for i, v := range d.Vehicles {
		attributes := append([]string{}, v.Attributes...)
		vehicles[i] = Vehicle{Name: v.Name, Cube: &v.Cube, Pieces: &v.Pieces, Weight: &v.Weight, Revenue: &v.Revenue, Attributes: &attributes}
	}
	profiles := make([]Profile, len(d.Profiles))
	for i, p := range d.Profiles {
		profiles[i] = profileOut(p)
	}
	serviceRules := make([]ServiceRule, len(d.ServiceRules))
	for i, s := range d.ServiceRules {
		serviceRules[i] = serviceRuleOut(s)
	}
	driverSkills := map[string]Skills{}
	for name, skills := range d.Skills {
		driverSkills[name] = append([]string{}, skills...)
	}
	return Directory{
		Depot:   (*Depot)(d.Depot),
		Drivers: names(d.Drivers), Facilities: names(d.Facilities), Contracts: names(d.Contracts),
		Customers: names(d.Customers), Crews: names(d.Crews), Vehicles: vehicles, DriverSkills: driverSkills, Profiles: profiles, DefaultProfile: d.DefaultProfile, ServiceRules: serviceRules,
		Alerts:        DriverAlerts{Voice: d.Alerts.Voice, Adherence: d.Alerts.Threshold()},
		Geofences:     GeofenceSettings{Enabled: d.Geofences.Auto, Radius: d.Geofences.Meters(), MinVisitSeconds: d.Geofences.MinVisitSeconds},
		Notifications: notificationSettingsOut(d.Notifications),
		TrackingPage:  trackingPageOut(d.TrackingPage),
		Survey:        surveySettingsOut(d.Survey),
	}
}

func notificationSettingsOut(n domain.Notifications) NotificationSettings {
	from, to := n.Hours()
	templates := make([]NotificationTemplate, len(n.Templates))
	for i, t := range n.Templates {
		templates[i] = NotificationTemplate{Event: NotificationTemplateEvent(t.Event), Channel: NotificationTemplateChannel(t.Channel), Subject: t.Subject, Text: t.Text, Enabled: t.Enabled}
	}
	return NotificationSettings{From: from, To: to, Templates: templates}
}

func (h handler) SetNotifications(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[NotificationSettings](w, r); ok {
		n := domain.Notifications{From: body.From, To: body.To, Templates: make([]domain.Template, len(body.Templates))}
		for i, t := range body.Templates {
			n.Templates[i] = domain.Template{Event: string(t.Event), Channel: string(t.Channel), Subject: t.Subject, Text: t.Text, Enabled: t.Enabled}
		}
		d, err := h.routes.SetNotifications(r.Context(), n)
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) SetDepot(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[Depot](w, r); ok {
		d, err := h.routes.SetDepot(r.Context(), domain.Depot{Address: body.Address, Lat: body.Lat, Lng: body.Lng})
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) SetAlerts(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[DriverAlerts](w, r); ok {
		d, err := h.routes.SetAlerts(r.Context(), body.Voice, body.Adherence)
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) SetGeofences(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[GeofenceSettings](w, r); ok {
		d, err := h.routes.SetGeofences(r.Context(), domain.Geofences{Auto: body.Enabled, Radius: body.Radius, MinVisitSeconds: body.MinVisitSeconds})
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) ClearDepot(w http.ResponseWriter, r *http.Request) {
	d, err := h.routes.ClearDepot(r.Context())
	respondDirectory(w, http.StatusOK, d, err)
}

func respondDirectory(w http.ResponseWriter, status int, d domain.Directory, err error) {
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, status, directoryOut(d))
}

func (h handler) GetDirectory(w http.ResponseWriter, r *http.Request) {
	d, err := h.routes.Directory(r.Context())
	respondDirectory(w, http.StatusOK, d, err)
}

func (h handler) AddEntry(w http.ResponseWriter, r *http.Request, kind Kind) {
	if body, ok := decode[Vehicle](w, r); ok {
		d, err := h.routes.AddEntry(r.Context(), string(kind), vehicleIn(body))
		respondDirectory(w, http.StatusCreated, d, err)
	}
}

func (h handler) SetCapacity(w http.ResponseWriter, r *http.Request, kind Kind, name string) {
	body, ok := decode[Vehicle](w, r)
	if !ok {
		return
	}
	if string(kind) != domain.Vehicles {
		fail(w, domain.RuleError("Only vehicles have a capacity"))
		return
	}
	body.Name = name
	d, err := h.routes.SetCapacity(r.Context(), vehicleIn(body))
	respondDirectory(w, http.StatusOK, d, err)
}

func (h handler) SetSkills(w http.ResponseWriter, r *http.Request, kind Kind, name string) {
	body, ok := decode[struct {
		Skills Skills `json:"skills"`
	}](w, r)
	if !ok {
		return
	}
	d, err := h.routes.SetSkills(r.Context(), string(kind), name, body.Skills)
	respondDirectory(w, http.StatusOK, d, err)
}

func profileIn(p Profile) domain.Profile {
	nameOrNil := func(s string) *string {
		if s == "" {
			return nil
		}
		return &s
	}
	return domain.Profile{
		Name: p.Name, RoutePrefix: p.RoutePrefix, StartMinutes: p.StartMinutes,
		Facility: nameOrNil(p.Facility), Driver: nameOrNil(p.Driver), Vehicle: nameOrNil(p.Vehicle), Settings: settingsIn(p.Settings),
	}
}

func profileOut(p domain.Profile) Profile {
	return Profile{
		Name: p.Name, RoutePrefix: p.RoutePrefix, StartMinutes: p.StartMinutes,
		Facility: text(p.Facility), Driver: text(p.Driver), Vehicle: text(p.Vehicle), Settings: settingsOut(p.Settings),
	}
}

func serviceRuleIn(s ServiceRule) domain.ServiceRule {
	ranges := make([]domain.QuantityRange, len(s.Ranges))
	for i, q := range s.Ranges {
		ranges[i] = domain.QuantityRange{Min: q.Min, Max: q.Max, Method: string(q.Method), Impact: q.Impact}
	}
	return domain.ServiceRule{
		Name: s.Name, ServiceType: s.ServiceType, Customer: s.Customer, BaseSeconds: s.BaseSeconds,
		Relative: s.ImpactType == Relative, Priority: s.Priority, Ranges: ranges,
	}
}

func serviceRuleOut(s domain.ServiceRule) ServiceRule {
	ranges := make([]QuantityRange, len(s.Ranges))
	for i, q := range s.Ranges {
		ranges[i] = QuantityRange{Min: q.Min, Max: q.Max, Method: QuantityRangeMethod(q.Method), Impact: q.Impact}
	}
	kind := Absolute
	if s.Relative {
		kind = Relative
	}
	return ServiceRule{
		Name: s.Name, ServiceType: s.ServiceType, Customer: s.Customer, BaseSeconds: s.BaseSeconds,
		ImpactType: kind, Priority: s.Priority, Ranges: ranges,
	}
}

func (h handler) AddServiceRule(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[ServiceRule](w, r); ok {
		d, err := h.routes.AddServiceRule(r.Context(), serviceRuleIn(body))
		respondDirectory(w, http.StatusCreated, d, err)
	}
}

func (h handler) SaveServiceRule(w http.ResponseWriter, r *http.Request, name string) {
	if body, ok := decode[ServiceRule](w, r); ok {
		d, err := h.routes.SaveServiceRule(r.Context(), name, serviceRuleIn(body))
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) RemoveServiceRule(w http.ResponseWriter, r *http.Request, name string) {
	d, err := h.routes.RemoveServiceRule(r.Context(), name)
	respondDirectory(w, http.StatusOK, d, err)
}

func (h handler) AddProfile(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[Profile](w, r); ok {
		d, err := h.routes.AddProfile(r.Context(), profileIn(body))
		respondDirectory(w, http.StatusCreated, d, err)
	}
}

func (h handler) SaveProfile(w http.ResponseWriter, r *http.Request, name string) {
	if body, ok := decode[Profile](w, r); ok {
		d, err := h.routes.SaveProfile(r.Context(), name, profileIn(body))
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) SetDefaultProfile(w http.ResponseWriter, r *http.Request, name string) {
	d, err := h.routes.SetDefaultProfile(r.Context(), name)
	respondDirectory(w, http.StatusOK, d, err)
}

func (h handler) RemoveProfile(w http.ResponseWriter, r *http.Request, name string) {
	d, err := h.routes.RemoveProfile(r.Context(), name)
	respondDirectory(w, http.StatusOK, d, err)
}

func (h handler) RemoveEntry(w http.ResponseWriter, r *http.Request, kind Kind, name string) {
	d, err := h.routes.RemoveEntry(r.Context(), string(kind), name)
	respondDirectory(w, http.StatusOK, d, err)
}

func (h handler) PlanRoutes(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[PlanRequest](w, r)
	if !ok {
		return
	}
	yes := func(v *bool) bool { return v != nil && *v }
	in := usecase.PlanRequest{
		Name: body.Name, Date: body.Date, StartMin: body.StartMinutes, EndMin: body.EndMinutes,
		Stops: arrivalsIn(&body.Stops), Balance: yes(body.Balance), Profile: text(body.Profile), RoundTrip: yes(body.RoundTrip), DryRun: yes(body.DryRun),
	}
	for _, v := range body.Vehicles {
		in.Crewings = append(in.Crewings, usecase.Crewing{Vehicle: v.Vehicle, Driver: assignment(v.Driver).Value, Depot: v.Depot})
	}
	if body.Depots != nil {
		for _, d := range *body.Depots {
			in.Depots = append(in.Depots, domain.Depot{Address: d.Address, Lat: d.Lat, Lng: d.Lng})
		}
	}
	plan, err := h.routes.Plan(r.Context(), in)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, planOut(plan, in.DryRun))
}

type plannedOut struct {
	RouteID     *string `json:"routeId"`
	Name        string  `json:"name"`
	Vehicle     string  `json:"vehicle"`
	Driver      *string `json:"driver"`
	Start       string  `json:"start"`
	Stops       []int   `json:"stops"`
	DistanceKm  float64 `json:"distanceKm"`
	DurationMin float64 `json:"durationMin"`
	Late        int     `json:"late"`
	Pieces      float64 `json:"pieces"`
	Weight      float64 `json:"weight"`
	Cube        float64 `json:"cube"`
}

type leftOut struct {
	Stop   int    `json:"stop"`
	Reason string `json:"reason"`
}

func planOut(plan usecase.Plan, dryRun bool) any {
	routes := make([]plannedOut, len(plan.Routes))
	created := []Route{}
	for i, p := range plan.Routes {
		late := 0
		for _, l := range p.Schedule.Late {
			if l {
				late++
			}
		}
		routes[i] = plannedOut{
			Name: p.Route.Name, Vehicle: p.Crewing.Vehicle, Driver: p.Crewing.Driver, Start: p.Start, Stops: p.Stops,
			DistanceKm: p.Schedule.DistanceKm, DurationMin: p.Schedule.DurationMin, Late: late,
			Pieces: p.Load.Pieces, Weight: p.Load.Weight, Cube: p.Load.Cube,
		}
		if !dryRun {
			routes[i].RouteID = &plan.Routes[i].Route.ID
			created = append(created, routeOut(p.Route))
		}
	}
	left := make([]leftOut, len(plan.Left))
	for i, l := range plan.Left {
		left[i] = leftOut(l)
	}
	return map[string]any{"routes": routes, "left": left, "created": created}
}
