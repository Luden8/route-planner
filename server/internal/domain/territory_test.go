package domain

import "testing"

func TestATerritoryIsKeptOnlyWhenItIsWellFormed(t *testing.T) {
	square := []Point{{29.7, -95.4}, {29.7, -95.3}, {29.8, -95.3}}
	cases := map[string]struct {
		in Territory
		ok bool
	}{
		"polygon":                {Territory{Name: " North ", Color: "#AABBCC", Shape: Shape{Kind: Polygon, Points: square}}, true},
		"rectangle":              {Territory{Name: "R", Color: "#000000", Shape: Shape{Kind: Rectangle, Points: []Point{{29.7, -95.4}, {29.8, -95.3}}}}, true},
		"circle":                 {Territory{Name: "C", Color: "#000000", Shape: Shape{Kind: Circle, Points: []Point{{29.7, -95.4}}, Radius: 500}}, true},
		"no name":                {Territory{Name: "  ", Color: "#000000", Shape: Shape{Kind: Polygon, Points: square}}, false},
		"long name":              {Territory{Name: string(make([]rune, 201)), Color: "#000000", Shape: Shape{Kind: Polygon, Points: square}}, false},
		"color without hash":     {Territory{Name: "x", Color: "000000", Shape: Shape{Kind: Polygon, Points: square}}, false},
		"two corners of polygon": {Territory{Name: "x", Color: "#000000", Shape: Shape{Kind: Polygon, Points: square[:2]}}, false},
		"flat rectangle":         {Territory{Name: "x", Color: "#000000", Shape: Shape{Kind: Rectangle, Points: []Point{{29.7, -95.4}, {29.7, -95.3}}}}, false},
		"circle without radius":  {Territory{Name: "x", Color: "#000000", Shape: Shape{Kind: Circle, Points: []Point{{29.7, -95.4}}}}, false},
		"huge circle":            {Territory{Name: "x", Color: "#000000", Shape: Shape{Kind: Circle, Points: []Point{{29.7, -95.4}}, Radius: MaxRadius + 1}}, false},
		"off the Earth":          {Territory{Name: "x", Color: "#000000", Shape: Shape{Kind: Polygon, Points: []Point{{91, 0}, {0, 0}, {1, 1}}}}, false},
		"unknown shape":          {Territory{Name: "x", Color: "#000000", Shape: Shape{Kind: "star", Points: square}}, false},
	}
	for name, c := range cases {
		got, err := c.in.Checked()
		if (err == nil) != c.ok {
			t.Errorf("%s: err = %v, want ok = %v", name, err, c.ok)
		}
		if name == "polygon" && err == nil && (got.Name != "North" || got.Color != "#aabbcc") {
			t.Errorf("not tidied: %+v", got)
		}
	}
	// A radius that does not belong to the shape is not kept.
	got, _ := (Territory{Name: "x", Color: "#000000", Shape: Shape{Kind: Polygon, Points: square, Radius: 9}}).Checked()
	if got.Shape.Radius != 0 {
		t.Errorf("radius of a polygon kept: %v", got.Shape.Radius)
	}
}

func TestShapeContains(t *testing.T) {
	polygon := Shape{Kind: Polygon, Points: []Point{{Lat: 0, Lng: 0}, {Lat: 0, Lng: 10}, {Lat: 10, Lng: 5}}}
	rectangle := Shape{Kind: Rectangle, Points: []Point{{Lat: 10, Lng: 20}, {Lat: 0, Lng: 0}}}
	circle := Shape{Kind: Circle, Points: []Point{{Lat: 29.76, Lng: -95.36}}, Radius: 1000}
	cases := []struct {
		name  string
		shape Shape
		at    Point
		want  bool
	}{
		{"inside a polygon", polygon, Point{Lat: 3, Lng: 5}, true},
		{"outside a polygon", polygon, Point{Lat: 9, Lng: 1}, false},
		{"inside a rectangle given from the far corner", rectangle, Point{Lat: 5, Lng: 15}, true},
		{"outside a rectangle", rectangle, Point{Lat: 11, Lng: 5}, false},
		{"inside a circle", circle, Point{Lat: 29.765, Lng: -95.36}, true},
		{"outside a circle", circle, Point{Lat: 29.78, Lng: -95.36}, false},
	}
	for _, c := range cases {
		if got := c.shape.Contains(c.at); got != c.want {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}
