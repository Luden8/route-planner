// Address search and destinations from a file.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
)

func arrivalsIn(stops *[]ImportStop) []domain.Arrival {
	if stops == nil {
		return nil
	}
	out := make([]domain.Arrival, len(*stops))
	for i, s := range *stops {
		a := domain.Arrival{Stop: domain.NewDestination(0, s.Alias, s.Address, s.Lat, s.Lng)}
		if s.Details != nil {
			a.Details = stopEditIn(*s.Details)
		}
		if s.ContactId != nil {
			a.Stop.ContactID = *s.ContactId
		}
		if s.OrderId != nil {
			a.Stop.OrderID = *s.OrderId
		}
		if s.Note != nil {
			a.Note = *s.Note
		}
		out[i] = a
	}
	return out
}

func placesOut(places []domain.Place) []Place {
	out := make([]Place, len(places))
	for i, p := range places {
		out[i] = Place{Label: p.Label, Lat: p.Lat, Lng: p.Lng, Exact: p.Exact}
	}
	return out
}

func (h handler) AddStops(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[AddStopsJSONBody](w, r); ok {
		route, err := h.routes.AddStops(r.Context(), id, arrivalsIn(&body.Stops))
		respond(w, http.StatusCreated, route, err)
	}
}

func (h handler) FindAddress(w http.ResponseWriter, r *http.Request, params FindAddressParams) {
	places, err := h.routes.Find(r.Context(), params.Q)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, placesOut(places))
}

func (h handler) FindAddresses(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[FindAddressesJSONBody](w, r)
	if !ok {
		return
	}
	found, failed, err := h.routes.Locate(r.Context(), body.Addresses)
	if err != nil {
		fail(w, err)
		return
	}
	results := make([][]Place, len(found))
	for i, places := range found {
		results[i] = placesOut(places)
	}
	writeJSON(w, http.StatusOK, map[string]any{"results": results, "failed": failed})
}
