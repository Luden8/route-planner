// History, tracking, public links, repeating and finding a place for a new stop.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func (h handler) GetEvents(w http.ResponseWriter, r *http.Request, id RouteId) {
	events, err := h.routes.Events(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]Event, len(events))
	for i, e := range events {
		out[i] = Event{At: e.At, Kind: e.Kind, Text: e.Text, By: e.By}
	}
	writeJSON(w, http.StatusOK, out)
}

func (h handler) GetTracking(w http.ResponseWriter, r *http.Request, id RouteId) {
	fixes, err := h.routes.Track(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	points := make([]map[string]any, len(fixes))
	for i, f := range fixes {
		points[i] = map[string]any{"second": f.Second, "lat": f.Lat, "lng": f.Lng, "speedKmh": f.SpeedKmh}
	}
	writeJSON(w, http.StatusOK, map[string]any{"points": points})
}

func fixesIn(track Track) []domain.Fix {
	fixes := make([]domain.Fix, len(track.Points))
	for i, p := range track.Points {
		fixes[i] = domain.Fix{Second: p.Second, Lat: p.Lat, Lng: p.Lng, SpeedKmh: p.SpeedKmh}
	}
	return fixes
}

func (h handler) AddTracking(w http.ResponseWriter, r *http.Request, id RouteId) {
	body, ok := decode[Track](w, r)
	if !ok {
		return
	}
	if err := h.routes.AddTrack(r.Context(), id, fixesIn(body)); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h handler) ShareRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.Share(r.Context(), id)
	respond(w, http.StatusOK, route, err)
}

func (h handler) UnshareRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.Unshare(r.Context(), id)
	respond(w, http.StatusOK, route, err)
}

func (h handler) GetShared(w http.ResponseWriter, r *http.Request, token string) {
	route, err := h.routes.Shared(r.Context(), token)
	respond(w, http.StatusOK, route, err)
}

func (h handler) RepeatRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	body, ok := decode[RepeatRouteJSONBody](w, r)
	if !ok {
		return
	}
	copies, err := h.routes.Repeat(r.Context(), id, body.EveryDays, body.Times)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, routesOut(copies))
}

func (h handler) FindInsertions(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[FindInsertionsJSONBody](w, r)
	if !ok {
		return
	}
	var moving *usecase.StopRef
	if body.Moving != nil {
		moving = &usecase.StopRef{RouteID: body.Moving.RouteId, StopID: body.Moving.StopId}
	}
	found, err := h.routes.Insertions(r.Context(), body.Date, body.Lat, body.Lng, moving)
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]Insertion, len(found))
	for i, f := range found {
		out[i] = Insertion{RouteId: f.RouteID, After: f.After, ExtraKm: f.ExtraKm, ExtraMin: f.ExtraMin, Late: f.Late}
	}
	writeJSON(w, http.StatusOK, out)
}

func (h handler) GetActivity(w http.ResponseWriter, r *http.Request, params GetActivityParams) {
	facility := ""
	if params.Facility != nil {
		facility = *params.Facility
	}
	events, err := h.routes.Activity(r.Context(), string(params.From), string(params.To), facility)
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]ActivityEvent, len(events))
	for i, e := range events {
		out[i] = ActivityEvent{RouteId: e.RouteID, RouteName: e.RouteName, Driver: nullableOf(e.Driver), At: e.At, Kind: e.Kind, Text: e.Text, By: e.By, Priority: ActivityEventPriority(e.Priority())}
	}
	writeJSON(w, http.StatusOK, out)
}

func (h handler) GetNotifications(w http.ResponseWriter, r *http.Request, params GetNotificationsParams) {
	found, err := h.routes.Notifications(r.Context(), string(params.From), string(params.To))
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]NotificationRecord, len(found))
	for i, n := range found {
		out[i] = NotificationRecord{
			Id: n.ID, RouteId: n.RouteID, RouteName: n.RouteName, Driver: nullableOf(n.Driver), At: n.At, Event: n.Event, Channel: n.Channel, StopId: n.StopID,
			Alias: n.Alias, To: n.To, Subject: n.Subject, Text: n.Text, Status: NotificationRecordStatus(n.Status),
		}
	}
	writeJSON(w, http.StatusOK, out)
}
