package domain

import (
	"math"
	"regexp"
	"strings"
	"unicode/utf8"
)

// ErrNoTerritory is a territory that does not exist.
const ErrNoTerritory = NotFoundError("Territory not found")

// Shapes a territory can have.
const (
	Polygon   = "polygon"
	Rectangle = "rectangle"
	Circle    = "circle"
)

const (
	maxTerritoryName = 200
	maxPolygonPoints = 500
	// MaxRadius is the largest circle, in metres: about the width of Texas.
	MaxRadius = 1_000_000
)

// Shape is an area of the map. A polygon is its corners in order, a rectangle two opposite
// corners, a circle its centre and a radius in metres.
type Shape struct {
	Kind   string
	Points []Point
	Radius float64
}

// Territory is a named area. Which orders and contacts are in it is read from the points, not kept.
// An avoidance zone is one too: an area that routes keep their stops out of.
type Territory struct {
	ID    int64
	Name  string
	Color string
	Shape Shape
	Avoid bool
}

var colorPattern = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

func validPoint(p Point) bool { return p.Lat >= -90 && p.Lat <= 90 && p.Lng >= -180 && p.Lng <= 180 }

// Checked gives the territory as it is kept, or what is wrong with it.
func (t Territory) Checked() (Territory, error) {
	t.Name = strings.TrimSpace(t.Name)
	if t.Name == "" {
		return t, RuleError("A territory needs a name")
	}
	if utf8.RuneCountInString(t.Name) > maxTerritoryName {
		return t, RuleError("A territory name is at most 200 characters")
	}
	if !colorPattern.MatchString(t.Color) {
		return t, RuleError("The color of a territory is written #rrggbb")
	}
	t.Color = strings.ToLower(t.Color)
	shape, err := checkedShape(t.Shape, "territory")
	t.Shape = shape
	return t, err
}

// checkedShape gives the shape as it is kept, or what is wrong with it; what names what it is the shape of.
func checkedShape(s Shape, what string) (Shape, error) {
	for _, p := range s.Points {
		if !validPoint(p) {
			return s, RuleError("A point of a " + what + " is not on the Earth")
		}
	}
	switch s.Kind {
	case Polygon:
		if len(s.Points) < 3 || len(s.Points) > maxPolygonPoints {
			return s, RuleError("A polygon has from 3 to 500 corners")
		}
	case Rectangle:
		if len(s.Points) != 2 || s.Points[0].Lat == s.Points[1].Lat || s.Points[0].Lng == s.Points[1].Lng {
			return s, RuleError("A rectangle is two opposite corners that differ in both directions")
		}
	case Circle:
		if len(s.Points) != 1 || !(s.Radius > 0 && s.Radius <= MaxRadius) {
			return s, RuleError("A circle is a centre and a radius of up to 1000 km")
		}
	default:
		return s, RuleError("A " + what + " is a polygon, a rectangle or a circle")
	}
	if s.Kind != Circle {
		s.Radius = 0
	}
	s.Points = append([]Point{}, s.Points...)
	return s, nil
}

// Contains tells whether the point is in the shape. A point on the edge may go either way; the
// web code does the same sum (entities/route/model/territories.ts), keep the two alike.
func (s Shape) Contains(at Point) bool {
	switch s.Kind {
	case Circle:
		return distanceKm(Destination{Lat: s.Points[0].Lat, Lng: s.Points[0].Lng}, Destination{Lat: at.Lat, Lng: at.Lng})*1000 <= s.Radius
	case Rectangle:
		a, b := s.Points[0], s.Points[1]
		return at.Lat >= math.Min(a.Lat, b.Lat) && at.Lat <= math.Max(a.Lat, b.Lat) &&
			at.Lng >= math.Min(a.Lng, b.Lng) && at.Lng <= math.Max(a.Lng, b.Lng)
	case Polygon:
		// A ray to the east crosses an edge of the polygon an odd number of times from inside.
		inside := false
		for i, j := 0, len(s.Points)-1; i < len(s.Points); j, i = i, i+1 {
			p, q := s.Points[i], s.Points[j]
			if (p.Lat > at.Lat) != (q.Lat > at.Lat) && at.Lng < (q.Lng-p.Lng)*(at.Lat-p.Lat)/(q.Lat-p.Lat)+p.Lng {
				inside = !inside
			}
		}
		return inside
	}
	return false
}
