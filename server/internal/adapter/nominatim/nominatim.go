// Package nominatim searches addresses with a Nominatim server.
package nominatim

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

// Client talks to the server at one address.
type Client struct {
	base string
	http *http.Client
}

var _ usecase.Geocoder = (*Client)(nil)

func New(base string) *Client {
	return &Client{strings.TrimRight(base, "/"), &http.Client{Timeout: 10 * time.Second}}
}

type result struct {
	Lat         string `json:"lat"`
	Lon         string `json:"lon"`
	DisplayName string `json:"display_name"`
	PlaceRank   int    `json:"place_rank"`
	Address     struct {
		HouseNumber string `json:"house_number"`
		Road        string `json:"road"`
		City        string `json:"city"`
		Town        string `json:"town"`
		Village     string `json:"village"`
		State       string `json:"ISO3166-2-lvl4"`
		Postcode    string `json:"postcode"`
	} `json:"address"`
}

// label is the address as one writes it on a delivery, or what the server calls the place.
func (r result) label() string {
	a := r.Address
	if a.Road == "" {
		return r.DisplayName
	}
	parts := []string{strings.TrimSpace(a.HouseNumber + " " + a.Road)}
	if city := first(a.City, a.Town, a.Village); city != "" {
		parts = append(parts, city)
	}
	if tail := strings.TrimSpace(strings.TrimPrefix(a.State, "US-") + " " + a.Postcode); tail != "" {
		parts = append(parts, tail)
	}
	return strings.Join(parts, ", ")
}

func first(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

// houseNumber is the number the address starts with, if it does.
func houseNumber(address string) string {
	word, _, _ := strings.Cut(strings.TrimSpace(address), " ")
	word = strings.TrimRight(word, ",")
	if word == "" || word[0] < '0' || word[0] > '9' {
		return ""
	}
	return word
}

// exact tells whether the place is the address itself: the asked house, or, for an address
// without a number, something as small as a building.
func (r result) exact(address string) bool {
	if number := houseNumber(address); number != "" {
		return strings.EqualFold(r.Address.HouseNumber, number)
	}
	return r.PlaceRank >= 28
}

// A highway may be written "Hwy #6": that number is its name.
var numberedRoad = regexp.MustCompile(`(?i)\b(highway|hwy|route|fm|rm)$`)

func withoutUnit(part string) string {
	part = strings.TrimSpace(part)
	short := strings.TrimSpace(unit.ReplaceAllString(part, ""))
	if numberedRoad.MatchString(short) {
		return part
	}
	return short
}

// asked is what an address written with commas says besides the street.
type asked struct{ street, city, zip string }

var zipCode = regexp.MustCompile(`\b\d{5}(-\d{4})?\b`)

// unit is the flat or office at the end of a street. The map knows buildings only. What follows
// the word has a digit or is one letter, so that "Building Rd" stays a street.
var unit = regexp.MustCompile(`(?i)(^|[\s,]+)((apt|apartment|suite|ste|unit|bldg|building|floor|room|rm)\b\.?\s*#?|#)\s*([a-z]?-?\d[\w-]*|[a-z]\b)\s*$`)

// farmRoad is a Texas road known by its number. Written in full ("FM 1960 Rd W") the map may
// not know it, and the number is then taken for a house.
var farmRoad = regexp.MustCompile(`(?i)\b(fm|rm)\s*(\d+)(\s+(rd|road))?(\s+(n|s|e|w|north|south|east|west))?\s*$`)

func read(address string) asked {
	parts := strings.Split(address, ",")
	a := asked{street: withoutUnit(parts[0])}
	for _, part := range parts[1:] {
		// A unit written after a comma is not the city.
		part = withoutUnit(part)
		if zip := zipCode.FindString(part); zip != "" {
			a.zip = zip[:5]
		} else if a.city == "" && len(part) > 2 {
			a.city = part
		}
	}
	return a
}

// queries are the ways to ask, the fullest first. Mail names a city that the map often does
// not: much of "Houston" lies outside the city, and then the whole address finds nothing.
func (a asked) queries(address string) []string {
	out := []string{address}
	add := func(q string) {
		if q != "" && !slices.Contains(out, q) {
			out = append(out, q)
		}
	}
	streets := []string{a.street}
	if short := farmRoad.ReplaceAllString(a.street, "$1 $2"); short != a.street {
		streets = append(streets, short)
	}
	for _, street := range streets {
		if a.zip != "" {
			add(street + ", " + a.zip)
		}
		if a.city != "" {
			add(street + ", " + a.city)
		}
		// By itself only when nothing narrows it: a bare farm road number lands anywhere.
		if street == streets[len(streets)-1] {
			add(street)
		}
	}
	return out
}

// agrees tells whether a place found without part of the address still is where it said.
// The postcode says more than the city.
func (a asked) agrees(r result) bool {
	switch {
	case a.zip != "":
		return strings.HasPrefix(r.Address.Postcode, a.zip)
	case a.city != "":
		return strings.EqualFold(first(r.Address.City, r.Address.Town, r.Address.Village), a.city)
	}
	return true
}

func (c *Client) ask(ctx context.Context, q string) ([]result, error) {
	query := url.Values{"q": {q}, "format": {"jsonv2"}, "addressdetails": {"1"}, "limit": {"5"}}
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, c.base+"/search?"+query.Encode(), nil)
	if err != nil {
		return nil, err
	}
	response, err := c.http.Do(request)
	if err != nil {
		return nil, err
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("address search answered %s", response.Status)
	}
	var results []result
	if err := json.NewDecoder(response.Body).Decode(&results); err != nil {
		return nil, fmt.Errorf("address search: %w", err)
	}
	return results, nil
}

func (c *Client) Search(ctx context.Context, address string) ([]domain.Place, error) {
	said := read(address)
	for attempt, q := range said.queries(address) {
		results, err := c.ask(ctx, q)
		if err != nil {
			return nil, err
		}
		if len(results) == 0 {
			continue
		}
		whole := attempt == 0
		if !whole {
			// Those where the address said come first.
			slices.SortStableFunc(results, func(x, y result) int {
				switch {
				case said.agrees(x) == said.agrees(y):
					return 0
				case said.agrees(x):
					return -1
				}
				return 1
			})
		}
		places := []domain.Place{}
		seen := map[string]bool{}
		for _, r := range results {
			lat, errLat := strconv.ParseFloat(r.Lat, 64)
			lng, errLng := strconv.ParseFloat(r.Lon, 64)
			label := r.label()
			// A street comes back once per piece of it.
			if errLat != nil || errLng != nil || seen[label] {
				continue
			}
			seen[label] = true
			places = append(places, domain.Place{Label: label, Lat: lat, Lng: lng, Exact: r.exact(address) && (whole || said.agrees(r))})
		}
		return places, nil
	}
	return []domain.Place{}, nil
}
