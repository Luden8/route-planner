// Package vroom asks a VROOM server (https://github.com/VROOM-Project) to share the work.
package vroom

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

type Solver struct {
	url    string
	client *http.Client
}

var _ usecase.Solver = (*Solver)(nil)

func New(url string) *Solver {
	return &Solver{strings.TrimRight(url, "/"), &http.Client{Timeout: 60 * time.Second}}
}

// VROOM counts in whole numbers: loads go in hundredths, and "no limit" is a number
// that no list reaches.
const (
	scale     = 100
	unlimited = 1 << 30 // the solver refuses much larger ones
)

func load(l domain.Load) [3]int64 {
	hundredths := func(v float64) int64 { return int64(min(math.Round(v*scale), unlimited)) }
	return [3]int64{hundredths(l.Pieces), hundredths(l.Weight), hundredths(l.Cube)}
}

type vehicle struct {
	ID         int      `json:"id"`
	Start      int      `json:"start_index"`
	End        *int     `json:"end_index,omitempty"`
	Capacity   [3]int64 `json:"capacity"`
	TimeWindow [2]int   `json:"time_window"`
	MaxTasks   int      `json:"max_tasks"`
	Skills     []int    `json:"skills,omitempty"`
}

type job struct {
	ID       int      `json:"id"`
	Location int      `json:"location_index"`
	Service  int      `json:"service"`
	Delivery [3]int64 `json:"delivery"`
	Windows  [][2]int `json:"time_windows,omitempty"`
	Priority int      `json:"priority"`
	Skills   []int    `json:"skills,omitempty"`
}

// stop is one end of a shipment: where something is picked up, or where it is left.
type stop struct {
	ID       int      `json:"id"`
	Location int      `json:"location_index"`
	Service  int      `json:"service"`
	Windows  [][2]int `json:"time_windows,omitempty"`
}

type shipment struct {
	Pickup   stop     `json:"pickup"`
	Delivery stop     `json:"delivery"`
	Amount   [3]int64 `json:"amount"`
	Priority int      `json:"priority"`
	Skills   []int    `json:"skills,omitempty"`
}

type matrix struct {
	Durations [][]int `json:"durations"` // seconds
	Distances [][]int `json:"distances"` // metres
}

type input struct {
	Vehicles  []vehicle         `json:"vehicles"`
	Jobs      []job             `json:"jobs,omitempty"`
	Shipments []shipment        `json:"shipments,omitempty"`
	Matrices  map[string]matrix `json:"matrices"`
}

func whole(values [][]float64, by float64) [][]int {
	out := make([][]int, len(values))
	for i, row := range values {
		out[i] = make([]int, len(row))
		for k, v := range row {
			out[i][k] = int(math.Round(v * by))
		}
	}
	return out
}

// priority turns ours, 0 the highest and 1 the usual, into theirs, 100 the highest.
func priority(ours int) int { return max(0, 100-50*ours) }

func end(p domain.Problem, i int) stop {
	j := p.Jobs[i]
	out := stop{ID: i, Location: p.DepotCount() + i, Service: j.ServiceSeconds}
	for _, w := range j.Windows {
		out.Windows = append(out.Windows, [2]int{w.From * 60, w.To * 60})
	}
	return out
}

// skillNumbers gives each skill name, whatever its case, a number: the solver knows only those.
type skillNumbers map[string]int

func (n skillNumbers) of(names ...[]string) (out []int) {
	for _, list := range names {
		for _, name := range list {
			key := strings.ToLower(name)
			id, ok := n[key]
			if !ok {
				id = len(n)
				n[key] = id
			}
			if !slices.Contains(out, id) {
				out = append(out, id)
			}
		}
	}
	slices.Sort(out)
	return out
}

func request(p domain.Problem) input {
	skills := skillNumbers{}
	in := input{Matrices: map[string]matrix{"car": {Durations: whole(p.Min, 60), Distances: whole(p.Km, 1000)}}}
	for i, c := range p.Carts {
		v := vehicle{ID: i, Start: c.Depot, TimeWindow: [2]int{p.StartMin * 60, p.EndMin * 60}, MaxTasks: c.MaxJobs, Capacity: load(c.Capacity), Skills: skills.of(c.Skills)}
		for k := range v.Capacity {
			if v.Capacity[k] == 0 {
				v.Capacity[k] = unlimited
			}
		}
		if p.RoundTrip {
			v.End = new(int)
			*v.End = c.Depot
		}
		in.Vehicles = append(in.Vehicles, v)
	}
	inPair := map[int]bool{}
	for _, pair := range p.Pairs {
		inPair[pair.Pickup], inPair[pair.Delivery] = true, true
		in.Shipments = append(in.Shipments, shipment{
			Pickup: end(p, pair.Pickup), Delivery: end(p, pair.Delivery), Amount: load(pair.Load),
			Priority: max(priority(p.Jobs[pair.Pickup].Priority), priority(p.Jobs[pair.Delivery].Priority)),
			Skills:   skills.of(p.Jobs[pair.Pickup].Skills, p.Jobs[pair.Delivery].Skills),
		})
	}
	for i, j := range p.Jobs {
		if inPair[i] {
			continue
		}
		out := job{ID: i, Location: p.DepotCount() + i, Service: j.ServiceSeconds, Delivery: load(j.Load), Priority: priority(j.Priority), Skills: skills.of(j.Skills)}
		for _, w := range j.Windows {
			out.Windows = append(out.Windows, [2]int{w.From * 60, w.To * 60})
		}
		in.Jobs = append(in.Jobs, out)
	}
	return in
}

func (s *Solver) Solve(ctx context.Context, p domain.Problem) (domain.Solution, error) {
	body, err := json.Marshal(request(p))
	if err != nil {
		return domain.Solution{}, err
	}
	call, err := http.NewRequestWithContext(ctx, http.MethodPost, s.url+"/", bytes.NewReader(body))
	if err != nil {
		return domain.Solution{}, err
	}
	call.Header.Set("Content-Type", "application/json")
	response, err := s.client.Do(call)
	if err != nil {
		return domain.Solution{}, err
	}
	defer response.Body.Close()
	var answer struct {
		Code   int    `json:"code"`
		Error  string `json:"error"`
		Routes []struct {
			Vehicle int `json:"vehicle"`
			Steps   []struct {
				Type string `json:"type"`
				ID   int    `json:"id"`
			} `json:"steps"`
		} `json:"routes"`
	}
	if err := json.NewDecoder(response.Body).Decode(&answer); err != nil {
		return domain.Solution{}, fmt.Errorf("solver: %w", err)
	}
	if response.StatusCode != http.StatusOK || answer.Code != 0 {
		return domain.Solution{}, fmt.Errorf("solver: %s %s", response.Status, answer.Error)
	}
	out := domain.Solution{Routes: make([][]int, len(p.Carts))}
	for _, r := range answer.Routes {
		if r.Vehicle < 0 || r.Vehicle >= len(p.Carts) {
			return domain.Solution{}, fmt.Errorf("solver: unknown vehicle %d", r.Vehicle)
		}
		for _, step := range r.Steps {
			if (step.Type == "job" || step.Type == "pickup" || step.Type == "delivery") && step.ID >= 0 && step.ID < len(p.Jobs) {
				out.Routes[r.Vehicle] = append(out.Routes[r.Vehicle], step.ID)
			}
		}
	}
	return out, nil
}
