// Planning a day for several drivers at once from one list of destinations.
package usecase

import (
	"context"
	"fmt"
	"slices"
	"strings"

	"routeplanner/internal/domain"
)

// Solver is the port that shares destinations between vehicles.
type Solver interface {
	Solve(ctx context.Context, problem domain.Problem) (domain.Solution, error)
}

const errNoSolver = domain.UnavailableError("The route solver is not running")

// MaxPlanned is how many destinations one plan takes.
const MaxPlanned = 500

type Crewing struct {
	Driver  *string
	Vehicle string
	// Depot is where it starts: a position in the request's depots, or nil for the start of new routes.
	Depot *int
}

// MaxDepots is how many extra starting places one plan takes.
const MaxDepots = 10

type PlanRequest struct {
	Name             string // of the plan; each route adds who drives it
	Date             string
	StartMin, EndMin int
	Crewings         []Crewing
	// Depots are starting places besides the start of new routes.
	Depots []domain.Depot
	Stops  []domain.Arrival
	// Balance spreads the destinations over all vehicles instead of filling as few as possible.
	Balance   bool
	RoundTrip bool
	// Profile is the name of the profile whose settings the routes start with; empty for the usual ones.
	Profile string
	// DryRun shows the plan without creating the routes.
	DryRun bool
}

type PlannedRoute struct {
	Crewing Crewing
	// Start is the address the route begins at.
	Start string
	// Stops are positions in the request, in driving order.
	Stops    []int
	Route    domain.Route
	Schedule domain.Schedule
	Load     domain.Load
}

type LeftOver struct {
	Stop   int
	Reason string
}

type Plan struct {
	Routes []PlannedRoute // only vehicles that got something
	Left   []LeftOver
}

func loadOf(d domain.Destination) domain.Load {
	return domain.Load{Pieces: d.Pieces, Weight: d.Weight, Cube: d.Cube}
}

// withDetails is the stop as it will be once added: the details decide its load and windows.
func withDetails(a domain.Arrival) (domain.Destination, error) {
	r := domain.Route{Destinations: []domain.Destination{{IsDepot: true}}}
	a.Stop.ID = 1
	if err := r.AddStops([]domain.Arrival{a}, ""); err != nil {
		return domain.Destination{}, err
	}
	return r.Destinations[1], nil
}

// starts are the places a route may begin at: the start of new routes, then the plan's depots.
func (u *Routes) starts(in PlanRequest, directory domain.Directory) ([]domain.Destination, error) {
	if len(in.Depots) > MaxDepots {
		return nil, domain.RuleError(fmt.Sprintf("A plan takes at most %d depots", MaxDepots))
	}
	first := u.start(directory)
	first.ID = -1
	out := []domain.Destination{first}
	for i, d := range in.Depots {
		address := strings.TrimSpace(d.Address)
		if address == "" {
			return nil, domain.RuleError("A depot needs an address")
		}
		depot := domain.NewDestination(-int64(depotIDs+i), "Start", address, d.Lat, d.Lng)
		depot.IsDepot = true
		out = append(out, depot)
	}
	return out, nil
}

// depotIDs keeps the depots' ids clear of the destinations', which count down from -2.
const depotIDs = 1_000_000

func (u *Routes) problem(ctx context.Context, in PlanRequest, directory domain.Directory) (p domain.Problem, starts, stops []domain.Destination, err error) {
	p = domain.Problem{StartMin: in.StartMin, EndMin: in.EndMin, RoundTrip: in.RoundTrip}
	if in.EndMin <= in.StartMin {
		return p, nil, nil, domain.RuleError("The working day must end after it starts")
	}
	if starts, err = u.starts(in, directory); err != nil {
		return p, nil, nil, err
	}
	p.Depots = len(starts)
	stops = make([]domain.Destination, len(in.Stops))
	for i, a := range in.Stops {
		d, err := withDetails(a)
		if err != nil {
			return p, nil, nil, err
		}
		d.ID = int64(-i - 2) // no stored destination has such an id
		stops[i] = d
		p.Jobs = append(p.Jobs, domain.Job{ServiceSeconds: d.ServiceSeconds, Windows: d.TimeWindows, Load: loadOf(d), Priority: d.Priority, Skills: d.Skills})
	}
	if p.Pairs, err = pairsOf(stops); err != nil {
		return p, nil, nil, err
	}
	used := map[string]bool{}
	for _, c := range in.Crewings {
		if used[c.Vehicle] {
			return p, nil, nil, domain.RuleError("A vehicle is listed twice")
		}
		used[c.Vehicle] = true
		cart := domain.Cart{MaxJobs: domain.MaxImport}
		if c.Depot != nil {
			if *c.Depot < 0 || *c.Depot >= len(in.Depots) {
				return p, nil, nil, domain.RuleError("A vehicle starts at a depot that is not listed")
			}
			cart.Depot = *c.Depot + 1
		}
		for _, v := range directory.Vehicles {
			if v.Name == c.Vehicle {
				cart.Capacity = domain.Load{Pieces: v.Pieces, Weight: v.Weight, Cube: v.Cube}
			}
		}
		cart.Skills = append(slices.Clone(directory.VehicleAttributes(c.Vehicle)), directory.DriverSkills(nameOf(c.Driver))...)
		p.Carts = append(p.Carts, cart)
	}
	world := domain.Route{Settings: domain.DefaultSettings(), Destinations: append(slices.Clone(starts), stops...)}
	u.survey(ctx, &world)
	p.Km, p.Min = world.Matrix()
	return p, starts, stops, nil
}

// pairsOf finds the stops that go together: a pickup and the drop-off that takes what it picked up.
// A pair is one of each; anything else would leave a stop waiting for a partner that is not there.
func pairsOf(stops []domain.Destination) ([]domain.Pair, error) {
	type ends struct{ pickups, dropoffs []int }
	var labels []string
	by := map[string]*ends{}
	for i, d := range stops {
		if d.Pair == "" || (d.StopType != "PICKUP" && d.StopType != "DELIVERY") {
			continue
		}
		e := by[d.Pair]
		if e == nil {
			e = &ends{}
			by[d.Pair] = e
			labels = append(labels, d.Pair)
		}
		if d.StopType == "PICKUP" {
			e.pickups = append(e.pickups, i)
		} else {
			e.dropoffs = append(e.dropoffs, i)
		}
	}
	var out []domain.Pair
	for _, label := range labels {
		e := by[label]
		if len(e.pickups) != 1 || len(e.dropoffs) != 1 {
			return nil, domain.RuleError(fmt.Sprintf("Pair %q needs one pickup and one drop-off", label))
		}
		a, b := loadOf(stops[e.pickups[0]]), loadOf(stops[e.dropoffs[0]])
		out = append(out, domain.Pair{
			Pickup: e.pickups[0], Delivery: e.dropoffs[0],
			Load: domain.Load{Pieces: max(a.Pieces, b.Pieces), Weight: max(a.Weight, b.Weight), Cube: max(a.Cube, b.Cube)},
		})
	}
	return out, nil
}

// share solves the problem. When the work is to be even, every cart takes at most its share,
// but never at the price of leaving behind a destination that could have gone along: the
// limit is raised until no more are left over than without one.
func (u *Routes) share(ctx context.Context, p domain.Problem, balance bool) (domain.Solution, error) {
	free, err := u.solver.Solve(ctx, p)
	if err != nil || !balance {
		return free, err
	}
	jobs, carts := len(p.Jobs), len(p.Carts)
	// An even share and a fifth more, so that geography still has a say.
	fair := max(1, (jobs*6+carts*5-1)/(carts*5))
	for _, limit := range []int{fair, fair + (jobs-fair)/4, fair + (jobs-fair)/2} {
		even := p
		even.Carts = slices.Clone(p.Carts)
		for i := range even.Carts {
			even.Carts[i].MaxJobs = min(even.Carts[i].MaxJobs, limit)
		}
		solution, err := u.solver.Solve(ctx, even)
		if err != nil || len(solution.Leftover(jobs)) <= len(free.Leftover(jobs)) {
			return solution, err
		}
	}
	return free, nil
}

// Plan shares the destinations between the vehicles and, unless it is a dry run, makes a
// route for each one that got any.
func (u *Routes) Plan(ctx context.Context, in PlanRequest) (plan Plan, err error) {
	if u.solver == nil {
		return plan, errNoSolver
	}
	directory, err := u.repo.Directory(ctx)
	if err != nil {
		return plan, err
	}
	var profile *domain.Profile
	if in.Profile != "" {
		found, ok := directory.FindProfile(in.Profile)
		if !ok {
			return plan, domain.ErrNoEntry
		}
		profile = &found
	}
	problem, starts, stops, err := u.problem(ctx, in, directory)
	if err != nil {
		return plan, err
	}
	solution, err := u.share(ctx, problem, in.Balance)
	if err != nil {
		return plan, errNoSolver
	}
	plan.Left = []LeftOver{}
	for _, job := range solution.Leftover(len(stops)) {
		plan.Left = append(plan.Left, LeftOver{Stop: job, Reason: problem.WhyLeft(job)})
	}

	build := func(tx Tx) error {
		plan.Routes = nil
		for i, jobs := range solution.Routes {
			if len(jobs) == 0 {
				continue
			}
			start := starts[problem.Carts[i].Depot]
			start.ID = 0
			planned := PlannedRoute{Crewing: in.Crewings[i], Stops: jobs, Start: start.Address}
			r := u.blank(start, in.Date, in.StartMin)
			if profile != nil {
				profile.Start(&r, "")
				r.Driver = nil
			}
			r.Name = fmt.Sprintf("%s · %s", in.Name, crewName(planned.Crewing))
			r.Driver, r.Vehicle = planned.Crewing.Driver, &planned.Crewing.Vehicle
			r.Settings.RoundTrip = in.RoundTrip
			// The solver has chosen the order; adding must not undo it.
			r.Settings.AutoOptimize = false
			list := make([]domain.Arrival, len(jobs))
			for k, job := range jobs {
				list[k] = in.Stops[job]
				load := loadOf(stops[job])
				planned.Load.Pieces += load.Pieces
				planned.Load.Weight += load.Weight
				planned.Load.Cube += load.Cube
			}
			if tx == nil {
				// A look only: ids that no stored destination has.
				for k := range list {
					list[k].Stop.ID = stops[jobs[k]].ID
				}
				if err := r.AddStops(list, u.timestamp()); err != nil {
					return err
				}
				u.settle(ctx, &r)
			} else {
				if r.ID, err = tx.NewRouteID(); err != nil {
					return err
				}
				if r.Destinations[0].ID, err = tx.NewStopID(); err != nil {
					return err
				}
				if err := u.arrive(ctx, tx, &r, list); err != nil {
					return err
				}
				u.settle(ctx, &r)
			}
			r.Settings.AutoOptimize = true
			planned.Route, planned.Schedule = r, domain.BuildSchedule(r)
			if tx != nil {
				r.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: "Planned from a list of " + fmt.Sprint(len(stops)) + " destinations"}}
				planned.Route = r
				if err := tx.Insert(r); err != nil {
					return err
				}
			}
			plan.Routes = append(plan.Routes, planned)
		}
		return nil
	}
	if in.DryRun {
		return plan, build(nil)
	}
	return plan, u.repo.Atomic(ctx, build)
}

func crewName(c Crewing) string {
	if c.Driver != nil {
		return *c.Driver
	}
	return c.Vehicle
}

func nameOf(name *string) string {
	if name == nil {
		return ""
	}
	return *name
}
