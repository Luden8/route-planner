package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func liveOut(l usecase.Live) LiveRoute {
	out := LiveRoute{
		RouteId: l.Route.ID, Name: l.Route.Name, Status: RouteStatus(l.Route.Status),
		Driver: nullableOf(l.Route.Driver),
	}
	for _, d := range l.Route.Destinations {
		if d.IsDepot {
			continue
		}
		out.Destinations++
		if d.VisitStatus != domain.Pending {
			out.Reported++
		}
		if d.VisitStatus == domain.Failed {
			out.Failed++
		}
	}
	if p := l.Position; p != nil {
		out.Position = &struct {
			AgeSeconds *int    `json:"ageSeconds,omitempty"`
			Lat        float64 `json:"lat"`
			Lng        float64 `json:"lng"`
			SpeedKmh   float64 `json:"speedKmh"`
		}{Lat: p.Lat, Lng: p.Lng, SpeedKmh: p.SpeedKmh}
		if l.Age != nil {
			seconds := int(l.Age.Seconds())
			out.Position.AgeSeconds = &seconds
		}
	}
	return out
}

func (h handler) GetLive(w http.ResponseWriter, r *http.Request) {
	live, err := h.routes.Live(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]LiveRoute, len(live))
	for i, l := range live {
		out[i] = liveOut(l)
	}
	writeJSON(w, http.StatusOK, out)
}
