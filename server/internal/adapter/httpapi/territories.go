// Territories.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
)

func shapeIn(s Shape) domain.Shape {
	points := make([]domain.Point, len(s.Points))
	for i, p := range s.Points {
		points[i] = domain.Point{Lat: p.Lat, Lng: p.Lng}
	}
	return domain.Shape{Kind: string(s.Type), Points: points, Radius: number(s.Radius)}
}

func shapeOut(s domain.Shape) Shape {
	points := make([]struct {
		Lat float64 `json:"lat"`
		Lng float64 `json:"lng"`
	}, len(s.Points))
	for i, p := range s.Points {
		points[i].Lat, points[i].Lng = p.Lat, p.Lng
	}
	var radius *float64
	if s.Kind == domain.Circle {
		radius = &s.Radius
	}
	return Shape{Type: ShapeType(s.Kind), Points: points, Radius: radius}
}

func territoryIn(t NewTerritory) domain.Territory {
	return domain.Territory{Name: t.Name, Color: t.Color, Shape: shapeIn(t.Shape), Avoid: t.Avoid != nil && *t.Avoid}
}

func territoryOut(t domain.Territory) Territory {
	return Territory{Id: t.ID, Name: t.Name, Color: t.Color, Shape: shapeOut(t.Shape), Avoid: t.Avoid}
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
