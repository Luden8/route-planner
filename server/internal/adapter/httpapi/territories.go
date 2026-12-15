// Territories.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
)

func territoryIn(t NewTerritory) domain.Territory {
	points := make([]domain.Point, len(t.Shape.Points))
	for i, p := range t.Shape.Points {
		points[i] = domain.Point{Lat: p.Lat, Lng: p.Lng}
	}
	return domain.Territory{Name: t.Name, Color: t.Color, Shape: domain.Shape{Kind: string(t.Shape.Type), Points: points, Radius: number(t.Shape.Radius)}, Avoid: t.Avoid != nil && *t.Avoid}
}

func territoryOut(t domain.Territory) Territory {
	points := make([]struct {
		Lat float64 `json:"lat"`
		Lng float64 `json:"lng"`
	}, len(t.Shape.Points))
	for i, p := range t.Shape.Points {
		points[i].Lat, points[i].Lng = p.Lat, p.Lng
	}
	var radius *float64
	if t.Shape.Kind == domain.Circle {
		radius = &t.Shape.Radius
	}
	return Territory{Id: t.ID, Name: t.Name, Color: t.Color, Shape: Shape{Type: ShapeType(t.Shape.Kind), Points: points, Radius: radius}, Avoid: t.Avoid}
}

func territoriesOut(list []domain.Territory) []Territory {
	out := make([]Territory, len(list))
	for i, t := range list {
		out[i] = territoryOut(t)
	}
	return out
}

func (h handler) ListTerritories(w http.ResponseWriter, r *http.Request) {
	list, err := h.routes.Territories(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, territoriesOut(list))
}

func (h handler) AddTerritories(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[AddTerritoriesJSONBody](w, r)
	if !ok {
		return
	}
	list := make([]domain.Territory, len(body.Territories))
	for i, t := range body.Territories {
		list[i] = territoryIn(t)
	}
	added, err := h.routes.AddTerritories(r.Context(), list)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, territoriesOut(added))
}

func (h handler) EditTerritory(w http.ResponseWriter, r *http.Request, id int64) {
	body, ok := decode[NewTerritory](w, r)
	if !ok {
		return
	}
	t := territoryIn(body)
	t.ID = id
	t, err := h.routes.EditTerritory(r.Context(), t)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, territoryOut(t))
}

func (h handler) RemoveTerritories(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[RemoveTerritoriesJSONBody](w, r)
	if !ok {
		return
	}
	if err := h.routes.RemoveTerritories(r.Context(), body.Ids); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
