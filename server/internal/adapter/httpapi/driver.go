// The endpoints of a driver's phone, and the line of a shared route.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
)

func (h handler) DriverRoutes(w http.ResponseWriter, r *http.Request) {
	routes, err := h.routes.DriverRoutes(r.Context(), userOf(r.Context()).Driver)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, routesOut(routes))
}

func (h handler) writeGeometry(w http.ResponseWriter, r *http.Request, id string, err error) {
	if err != nil {
		fail(w, err)
		return
	}
	h.GetGeometry(w, r, id)
}

func (h handler) DriverGeometry(w http.ResponseWriter, r *http.Request, id RouteId) {
	_, err := h.routes.Own(r.Context(), userOf(r.Context()).Driver, id)
	h.writeGeometry(w, r, id, err)
}

func (h handler) SharedGeometry(w http.ResponseWriter, r *http.Request, shared string) {
	route, err := h.routes.Shared(r.Context(), shared)
	h.writeGeometry(w, r, route.ID, err)
}

func (h handler) DriverStatus(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[DriverStatusJSONBody](w, r); ok {
		route, err := h.routes.DriverStatus(r.Context(), userOf(r.Context()).Driver, id, string(body.Status))
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) DriverVisit(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	if body, ok := decode[DriverVisitJSONBody](w, r); ok {
		route, err := h.routes.DriverVisit(r.Context(), userOf(r.Context()).Driver, id, stopID, domain.Report{
			Status: string(body.Status), Arrived: clockIn(body.ArrivedAt), Departed: clockIn(body.DepartedAt),
		})
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) DriverNote(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	if body, ok := decode[DriverNoteJSONBody](w, r); ok {
		route, err := h.routes.DriverNote(r.Context(), userOf(r.Context()).Driver, id, stopID, body.Text)
		respond(w, http.StatusCreated, route, err)
	}
}

func (h handler) DriverTracking(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[Track](w, r); ok {
		if err := h.routes.DriverTrack(r.Context(), userOf(r.Context()).Driver, id, fixesIn(body)); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
