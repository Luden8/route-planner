// Package osrm asks an OSRM server (https://project-osrm.org) about roads.
package osrm

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

// maxSnapMetres is how far from a road a destination may be. OSRM moves any point to the
// nearest road it has, so one outside the map would get a made-up distance.
const maxSnapMetres = 1000

type Router struct {
	url    string
	client *http.Client
}

var _ usecase.Router = (*Router)(nil)

func New(url string) *Router {
	return &Router{strings.TrimRight(url, "/"), &http.Client{Timeout: 3 * time.Second}}
}

type waypoint struct {
	Distance float64 `json:"distance"` // from the asked point to the road
}

func (w waypoint) onMap() bool { return w.Distance <= maxSnapMetres }

func (o *Router) get(ctx context.Context, service string, stops []domain.Destination, query string, out any) error {
	points := make([]string, len(stops))
	for i, d := range stops {
		points[i] = strconv.FormatFloat(d.Lng, 'f', 6, 64) + "," + strconv.FormatFloat(d.Lat, 'f', 6, 64)
	}
	url := fmt.Sprintf("%s/%s/v1/driving/%s?%s", o.url, service, strings.Join(points, ";"), query)
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	response, err := o.client.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		err = fmt.Errorf("router: %s", response.Status)
		slog.Debug("router refused", "service", service, "error", err)
		return err
	}
	return json.NewDecoder(response.Body).Decode(out)
}

func (o *Router) Table(ctx context.Context, stops []domain.Destination) ([]domain.Leg, error) {
	var answer struct {
		Distances    [][]*float64 `json:"distances"` // metres, null without a way
		Durations    [][]*float64 `json:"durations"` // seconds
		Sources      []waypoint   `json:"sources"`
		Destinations []waypoint   `json:"destinations"`
	}
	if err := o.get(ctx, "table", stops, "annotations=distance,duration", &answer); err != nil {
		return nil, err
	}
	n := len(stops)
	if len(answer.Distances) != n || len(answer.Durations) != n || len(answer.Sources) != n || len(answer.Destinations) != n {
		return nil, errors.New("router: incomplete table")
	}
	round := func(v float64, places float64) float64 { return math.Round(v*places) / places }
	var legs []domain.Leg
	for i, from := range stops {
		for j, to := range stops {
			metres, seconds := answer.Distances[i][j], answer.Durations[i][j]
			if i == j || metres == nil || seconds == nil || !answer.Sources[i].onMap() || !answer.Destinations[j].onMap() {
				continue
			}
			legs = append(legs, domain.Leg{From: from.ID, To: to.ID, Km: round(*metres/1000, 1000), Min: round(*seconds/60, 100)})
		}
	}
	return legs, nil
}

// Path follows the roads leg by leg; a leg with an end away from any road is drawn straight.
func (o *Router) Path(ctx context.Context, stops []domain.Destination) ([]domain.Point, error) {
	var answer struct {
		Routes []struct {
			Legs []struct {
				Steps []struct {
					Geometry struct {
						Coordinates [][2]float64 `json:"coordinates"` // lng, lat
					} `json:"geometry"`
				} `json:"steps"`
			} `json:"legs"`
		} `json:"routes"`
		Waypoints []waypoint `json:"waypoints"`
	}
	if err := o.get(ctx, "route", stops, "overview=false&steps=true&geometries=geojson", &answer); err != nil {
		return nil, err
	}
	if len(answer.Routes) == 0 || len(answer.Routes[0].Legs) != len(stops)-1 || len(answer.Waypoints) != len(stops) {
		return nil, errors.New("router: incomplete route")
	}
	var points []domain.Point
	add := func(p domain.Point) {
		if len(points) == 0 || points[len(points)-1] != p {
			points = append(points, p)
		}
	}
	for i, leg := range answer.Routes[0].Legs {
		from, to := stops[i], stops[i+1]
		add(domain.Point{Lat: from.Lat, Lng: from.Lng})
		if answer.Waypoints[i].onMap() && answer.Waypoints[i+1].onMap() {
			for _, step := range leg.Steps {
				for _, c := range step.Geometry.Coordinates {
					add(domain.Point{Lat: c[1], Lng: c[0]})
				}
			}
		}
		add(domain.Point{Lat: to.Lat, Lng: to.Lng})
	}
	return points, nil
}
