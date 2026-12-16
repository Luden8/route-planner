package domain

import "slices"

// Flexible start: optimization picks the time the route leaves, so that nobody waits at a stop
// whose window has not opened yet.

const (
	startStep  = 5   // minutes between the start times that are tried
	maxStarts  = 100 // at most this many are tried, the step grows for a wider range
	dayMinutes = 24 * 60
)

// startTimes are the start times worth trying, the earliest first.
func startTimes(earliest, latest int) []int {
	step := startStep
	if span := latest - earliest; span/step >= maxStarts {
		step = (span/(maxStarts-1) + startStep) / startStep * startStep
	}
	var out []int
	for t := earliest; t < latest; t += step {
		out = append(out, t)
	}
	return append(out, latest)
}

// checkStart tells whether the range of the flexible start makes sense.
func (s Settings) checkStart() error {
	if s.FlexibleStart && (s.StartEarliest < 0 || s.StartLatest >= dayMinutes || s.StartEarliest > s.StartLatest) {
		return RuleError("The earliest start must not be later than the latest, both within one day")
	}
	return nil
}

// optimize reorders the stops, and moves the start within its range when it is flexible: to the
// time that gives the fewest late stops, then the least waiting; the earliest one among equals.
func (r *Route) optimize() {
	if !r.Settings.FlexibleStart || r.Settings.checkStart() != nil {
		r.Destinations = OptimizeRoute(*r)
		return
	}
	low := firstMovable(r.Destinations)
	windowed := func(d Destination) bool { return len(d.TimeWindows) > 0 }
	if !slices.ContainsFunc(r.Destinations[low:], windowed) {
		// Nothing makes the start matter.
		r.StartMinutes = r.Settings.StartEarliest
		r.Destinations = OptimizeRoute(*r)
		return
	}
	var best Route
	var bestScore score
	for i, t := range startTimes(r.Settings.StartEarliest, r.Settings.StartLatest) {
		try := *r
		try.StartMinutes = t
		try.Destinations = OptimizeRoute(try)
		order := make([]int, len(try.Destinations))
		for k := range order {
			order[k] = k
		}
		if score := newSearch(try).score(order); i == 0 || score.beats(bestScore) {
			best, bestScore = try, score
		}
	}
	r.StartMinutes, r.Destinations = best.StartMinutes, best.Destinations
}
