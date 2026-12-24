// Translation between the wire types generated from api/openapi.yaml and the domain.
package httpapi

import (
	"github.com/oapi-codegen/nullable"
	"slices"
	"time"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func nullableOf(v *string) nullable.Nullable[string] {
	if v == nil {
		return nullable.NewNullNullable[string]()
	}
	return nullable.NewNullableWithValue(*v)
}

func assignment(n nullable.Nullable[string]) domain.Assignment {
	if !n.IsSpecified() {
		return domain.Assignment{}
	}
	if n.IsNull() {
		return domain.Assignment{Set: true}
	}
	v := n.MustGet()
	return domain.Assignment{Set: true, Value: &v}
}

func clockOut(v *int) nullable.Nullable[int] {
	if v == nil {
		return nullable.NewNullNullable[int]()
	}
	return nullable.NewNullableWithValue(*v)
}

func clockIn(n nullable.Nullable[int]) domain.Clock {
	if !n.IsSpecified() {
		return domain.Clock{}
	}
	if n.IsNull() {
		return domain.Clock{Set: true}
	}
	v := n.MustGet()
	return domain.Clock{Set: true, Value: &v}
}

func fieldsOut(fields []domain.Field) []Field {
	out := make([]Field, len(fields))
	for i, f := range fields {
		out[i] = Field(f)
	}
	return out
}

func fieldsIn(fields *[]Field) (out []domain.Field) {
	if fields != nil {
		for _, f := range *fields {
			out = append(out, domain.Field(f))
		}
	}
	return out
}

func destinationOut(d domain.Destination) Destination {
	windows := make([]TimeWindow, len(d.TimeWindows))
	for i, w := range d.TimeWindows {
		windows[i] = TimeWindow(w)
	}
	notes := make([]Note, len(d.Notes))
	for i, n := range d.Notes {
		notes[i] = Note{Id: n.ID, Text: n.Text, CreatedAt: n.CreatedAt}
	}
	var contact, order *int64
	if d.ContactID != 0 {
		contact = &d.ContactID
	}
	if d.OrderID != 0 {
		order = &d.OrderID
	}
	return Destination{
		ContactId: contact, OrderId: order,
		VisitStatus: VisitStatus(d.VisitStatus), TimeWindows: windows, Notes: notes, Proofs: proofsOut(d.Proofs),
		Id: d.ID, Alias: d.Alias, Address: d.Address, IsDepot: d.IsDepot, Lat: d.Lat, Lng: d.Lng,
		StopType: StopType(d.StopType), ServiceSeconds: d.ServiceSeconds, Priority: d.Priority, Pair: d.Pair, Skills: append([]string{}, d.Skills...),
		TrackingNumber: d.TrackingNumber, OrderNo: d.OrderNo, InvoiceNo: d.InvoiceNo, ReferenceNo: d.ReferenceNo,
		Revenue: d.Revenue, Cost: d.Cost, Cube: d.Cube, Pieces: d.Pieces, Weight: d.Weight,
		ServiceType: d.ServiceType, ServiceCode: d.ServiceCode, CustomerName: d.CustomerName, Phone: d.Phone, Email: d.Email,
		Custom: fieldsOut(d.Custom), ArrivedAt: clockOut(d.ArrivedAt), DepartedAt: clockOut(d.DepartedAt), OutOfSequence: flag(d.OutOfSequence),
	}
}

func settingsOut(s domain.Settings) Settings {
	return Settings{
		RoundTrip: s.RoundTrip, AutoOptimize: s.AutoOptimize, LockLast: s.LockLast,
		TravelSlowdown: s.TravelSlowdown, ServiceSlowdown: s.ServiceSlowdown,
		TravelMode: SettingsTravelMode(s.TravelMode), DistanceUnit: SettingsDistanceUnit(s.DistanceUnit),
		DirectionsBias: SettingsDirectionsBias(s.DirectionsBias), AvoidHighways: s.AvoidHighways, AvoidTolls: s.AvoidTolls,
		AvoidZones: append([]int64{}, s.AvoidZones...),
		UTurns:     SettingsUTurns(s.UTurns), LeftTurns: SettingsLeftTurns(s.LeftTurns), RightTurns: SettingsRightTurns(s.RightTurns),
		ServiceOverrideSeconds: s.ServiceOverrideSeconds,
		FlexibleStart:          s.FlexibleStart, StartEarliest: s.StartEarliest, StartLatest: s.StartLatest,
		PreTripMinutes: s.PreTripMinutes, PostTripMinutes: s.PostTripMinutes,
		BundleBy: bundleByOut(s.BundleBy), BundleFirstSeconds: s.BundleFirstSeconds, BundleNextSeconds: s.BundleNextSeconds,
		PriorityDistance: s.PriorityDistance, PriorityTravel: s.PriorityTravel, PriorityWait: s.PriorityWait,
	}
}

func bundleByOut(by string) SettingsBundleBy {
	if by == "" {
		return "none"
	}
	return SettingsBundleBy(by)
}

func bundleByIn(by SettingsBundleBy) string {
	if by == "none" {
		return ""
	}
	return string(by)
}

func settingsIn(s Settings) domain.Settings {
	return domain.Settings{
		RoundTrip: s.RoundTrip, AutoOptimize: s.AutoOptimize, LockLast: s.LockLast,
		TravelSlowdown: s.TravelSlowdown, ServiceSlowdown: s.ServiceSlowdown,
		TravelMode: string(s.TravelMode), DistanceUnit: string(s.DistanceUnit),
		DirectionsBias: string(s.DirectionsBias), AvoidHighways: s.AvoidHighways, AvoidTolls: s.AvoidTolls,
		AvoidZones: slices.Clone(s.AvoidZones),
		UTurns:     string(s.UTurns), LeftTurns: string(s.LeftTurns), RightTurns: string(s.RightTurns),
		ServiceOverrideSeconds: s.ServiceOverrideSeconds,
		FlexibleStart:          s.FlexibleStart, StartEarliest: s.StartEarliest, StartLatest: s.StartLatest,
		PreTripMinutes: s.PreTripMinutes, PostTripMinutes: s.PostTripMinutes,
		BundleBy: bundleByIn(s.BundleBy), BundleFirstSeconds: s.BundleFirstSeconds, BundleNextSeconds: s.BundleNextSeconds,
		PriorityDistance: s.PriorityDistance, PriorityTravel: s.PriorityTravel, PriorityWait: s.PriorityWait,
	}
}

func geometryOut(points []domain.Point) (out Geometry) {
	for _, p := range points {
		out.Points = append(out.Points, struct {
			Lat float64 `json:"lat"`
			Lng float64 `json:"lng"`
		}{p.Lat, p.Lng})
	}
	return out
}

func routeOut(r domain.Route) Route {
	stops := make([]Destination, len(r.Destinations))
	for i, d := range r.Destinations {
		stops[i] = destinationOut(d)
	}
	roads := make([]Leg, len(r.Roads))
	for i, leg := range r.Roads {
		roads[i] = Leg{From: leg.From, To: leg.To, Km: leg.Km, Min: leg.Min}
	}
	breaks := make([]Break, len(r.Breaks))
	for i, b := range r.Breaks {
		breaks[i] = Break{Type: BreakType(b.Type), After: b.After, Minutes: b.Minutes, Repeats: b.Repeats}
	}
	var share *string
	if r.Share != "" {
		share = &r.Share
	}
	return Route{
		Customer: nullableOf(r.Customer), Crew: nullableOf(r.Crew), Equipment: append([]string{}, r.Equipment...),
		Custom: fieldsOut(r.Custom), Breaks: breaks, Share: nullableOf(share),
		Roads: roads,
		Id:    r.ID, Name: r.Name, Date: r.Date, StartMinutes: r.StartMinutes, CreatedAt: r.CreatedAt,
		Driver: nullableOf(r.Driver), Vehicle: nullableOf(r.Vehicle),
		Facility: nullableOf(r.Facility), Contract: nullableOf(r.Contract),
		Status: RouteStatus(r.Status), DispatchedAt: nullableOf(r.DispatchedAt), Locked: r.Locked,
		Settings: settingsOut(r.Settings), Destinations: stops,
		Recurrence: recurrenceOut(r.Recurrence, time.Now().Format(time.DateOnly)), TemplateId: templateIDOut(r.TemplateID), Messages: messagesOut(r.Messages), Alerts: alertsOut(r.Alerts), SequenceAdherence: adherenceOut(r),
	}
}

// flag is only said when it is so.
func flag(v bool) *bool {
	if !v {
		return nil
	}
	return &v
}

func alertsOut(list []domain.Alert) *[]Alert {
	if len(list) == 0 {
		return nil
	}
	out := make([]Alert, len(list))
	for i, a := range list {
		out[i] = Alert{Id: a.ID, At: a.At, Kind: AlertKind(a.Kind), Text: a.Text}
	}
	return &out
}

func adherenceOut(r domain.Route) *int {
	if percent, ok := r.Adherence(); ok {
		return &percent
	}
	return nil
}

func messagesOut(list []domain.Message) *[]Message {
	if len(list) == 0 {
		return nil
	}
	out := make([]Message, len(list))
	for i, m := range list {
		out[i] = Message{Id: m.ID, At: m.At, Text: m.Text, By: m.By}
	}
	return &out
}

func templateIDOut(id string) *string {
	if id == "" {
		return nil
	}
	return &id
}

func recurrenceOut(r *domain.Recurrence, today string) *Recurrence {
	if r == nil {
		return nil
	}
	rules := make([]RecurrenceRule, len(r.Rules))
	for i, v := range r.Rules {
		rules[i] = RecurrenceRule{From: v.From, To: v.To, Forever: v.Forever, Frequency: RecurrenceRuleFrequency(v.Frequency), Every: v.Every, Active: v.Active}
	}
	exceptions := make([]RecurrenceException, len(r.Exceptions))
	for i, v := range r.Exceptions {
		exceptions[i] = RecurrenceException{Date: v.Date, Active: v.Active}
	}
	return &Recurrence{
		Rules: rules, Exceptions: exceptions, AdvanceDays: r.AdvanceDays, Generated: append([]string{}, r.Generated...),
		Upcoming: r.Upcoming(today, domain.PreviewDays), Summary: r.Summary(),
	}
}

func recurrenceIn(in RecurrenceInput) domain.Recurrence {
	out := domain.Recurrence{AdvanceDays: in.AdvanceDays}
	for _, v := range in.Rules {
		out.Rules = append(out.Rules, domain.RecurrenceRule{From: v.From, To: v.To, Forever: v.Forever, Frequency: string(v.Frequency), Every: v.Every, Active: v.Active})
	}
	for _, v := range in.Exceptions {
		out.Exceptions = append(out.Exceptions, domain.Exception{Date: v.Date, Active: v.Active})
	}
	return out
}

func routesOut(list []domain.Route) []Route {
	out := make([]Route, len(list))
	for i, r := range list {
		out[i] = routeOut(r)
	}
	return out
}

func editIn(p RoutePatch) domain.Edit {
	e := domain.Edit{
		Name: p.Name, Date: p.Date, StartMinutes: p.StartMinutes,
		Driver: assignment(p.Driver), Vehicle: assignment(p.Vehicle),
		Facility: assignment(p.Facility), Contract: assignment(p.Contract),
	}
	e.Customer, e.Crew = assignment(p.Customer), assignment(p.Crew)
	e.Equipment = p.Equipment
	e.Custom = fieldsIn(p.Custom)
	if p.Breaks != nil {
		list := make([]domain.Break, len(*p.Breaks))
		for i, b := range *p.Breaks {
			list[i] = domain.Break{Type: string(b.Type), After: b.After, Minutes: b.Minutes, Repeats: b.Repeats}
		}
		e.Breaks = &list
	}
	if p.Settings != nil {
		s := settingsIn(*p.Settings)
		e.Settings = &s
	}
	return e
}

func stopEditIn(p StopPatch) domain.StopEdit {
	var windows *[]domain.TimeWindow
	if p.TimeWindows != nil {
		list := make([]domain.TimeWindow, len(*p.TimeWindows))
		for i, w := range *p.TimeWindows {
			list[i] = domain.TimeWindow(w)
		}
		windows = &list
	}
	return domain.StopEdit{
		TimeWindows: windows, Skills: p.Skills,
		Alias: p.Alias, Address: p.Address, StopType: (*string)(p.StopType),
		ServiceSeconds: p.ServiceSeconds, Priority: p.Priority, Pair: p.Pair,
		TrackingNumber: p.TrackingNumber, OrderNo: p.OrderNo, InvoiceNo: p.InvoiceNo, Reference: p.ReferenceNo,
		Revenue: p.Revenue, Cost: p.Cost, Cube: p.Cube, Pieces: p.Pieces, Weight: p.Weight,
		ServiceType: p.ServiceType, ServiceCode: p.ServiceCode, CustomerName: p.CustomerName, Phone: p.Phone, Email: p.Email,
		Custom: fieldsIn(p.Custom), Lat: p.Lat, Lng: p.Lng,
	}
}

func bulkOut(r usecase.BulkResult) BulkResult {
	out := BulkResult{Routes: routesOut(r.Routes), Removed: append([]string{}, r.Removed...)}
	out.Skipped = make([]struct {
		Id     string `json:"id"`
		Reason string `json:"reason"`
	}, len(r.Skipped))
	for i, s := range r.Skipped {
		out.Skipped[i].Id, out.Skipped[i].Reason = s.ID, s.Reason
	}
	return out
}
