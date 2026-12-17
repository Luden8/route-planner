package domain

import (
	"math"
	"slices"
	"strings"
	"unicode/utf8"
)

// A ServiceRule works out how long a stop takes from what the stop is: its service type and,
// when the rule says so, its customer; the number of pieces then adds to the base time.
type ServiceRule struct {
	Name string
	// ServiceType is the service the rule is for, compared ignoring case; Customer, when set, narrows it.
	ServiceType, Customer string
	// BaseSeconds is the time before any quantity is counted.
	BaseSeconds int
	// Relative says that the impact of a range is a percent of the base time, not seconds.
	Relative bool
	// Priority decides between rules that fit one stop: the higher wins, the earlier one on a tie.
	Priority int
	Ranges   []QuantityRange
}

// A QuantityRange adds to the base time when the pieces of a stop fall in it. Max 0 is no upper limit.
type QuantityRange struct {
	Min, Max int
	Method   string
	Impact   int
}

const (
	// Flat adds the impact once when the quantity is in range.
	Flat = "flat"
	// PerUnit adds it for every unit that is in range: from Min up to the quantity or Max.
	PerUnit = "per_unit"
	// Threshold adds it once when the quantity reaches Min, whatever Max is.
	Threshold = "threshold"

	MaxServiceRules  = 50
	maxRuleRanges    = 5
	maxRuleSeconds   = 24 * 60 * 60
	maxRuleImpact    = 100000
	maxRulePriority  = 1000000
	maxRuleQuantity  = 1000000
	maxRelativeShare = 1000
)

func (d Directory) serviceRule(name string) int {
	return slices.IndexFunc(d.ServiceRules, func(r ServiceRule) bool { return r.Name == name })
}

func (s *ServiceRule) clean() error {
	s.Name, s.ServiceType, s.Customer = strings.TrimSpace(s.Name), strings.TrimSpace(s.ServiceType), strings.TrimSpace(s.Customer)
	switch {
	case s.Name == "" || s.ServiceType == "":
		return RuleError("A name and a service type are needed")
	case utf8.RuneCountInString(s.Name) > 100 || utf8.RuneCountInString(s.ServiceType) > 100 || utf8.RuneCountInString(s.Customer) > 100:
		return RuleError("The name is too long")
	case s.BaseSeconds < 0 || s.BaseSeconds > maxRuleSeconds:
		return RuleError("The base duration is from 0 seconds to 24 hours")
	case s.Priority < 0 || s.Priority > maxRulePriority:
		return RuleError("The priority is a number from 0")
	case len(s.Ranges) > maxRuleRanges:
		return RuleError("At most five quantity ranges")
	}
	for _, q := range s.Ranges {
		switch {
		case q.Method != Flat && q.Method != PerUnit && q.Method != Threshold:
			return RuleError("A range adds flat, per unit or at a threshold")
		case q.Min < 0 || q.Min > maxRuleQuantity || q.Max < 0 || q.Max > maxRuleQuantity:
			return RuleError("A quantity is a whole number from 0")
		case q.Max > 0 && q.Max < q.Min:
			return RuleError("A range must not end before it starts")
		case q.Impact < 0 || q.Impact > maxRuleImpact || (s.Relative && q.Impact > maxRelativeShare):
			return RuleError("The impact is out of range")
		}
	}
	s.Ranges = append([]QuantityRange{}, s.Ranges...)
	return nil
}

// AddServiceRule saves a new rule.
func (d *Directory) AddServiceRule(s ServiceRule) error {
	if err := s.clean(); err != nil {
		return err
	}
	switch {
	case d.serviceRule(s.Name) >= 0:
		return errDuplicate
	case len(d.ServiceRules) >= MaxServiceRules:
		return RuleError("The list is full")
	}
	d.ServiceRules = append(slices.Clone(d.ServiceRules), s)
	return nil
}

// SaveServiceRule replaces the rule called name, which may also be renamed.
func (d *Directory) SaveServiceRule(name string, s ServiceRule) error {
	i := d.serviceRule(name)
	if i < 0 {
		return ErrNoEntry
	}
	if err := s.clean(); err != nil {
		return err
	}
	if s.Name != name && d.serviceRule(s.Name) >= 0 {
		return errDuplicate
	}
	d.ServiceRules = slices.Clone(d.ServiceRules)
	d.ServiceRules[i] = s
	return nil
}

func (d *Directory) RemoveServiceRule(name string) error {
	i := d.serviceRule(name)
	if i < 0 {
		return ErrNoEntry
	}
	d.ServiceRules = slices.Delete(slices.Clone(d.ServiceRules), i, i+1)
	return nil
}

func (s ServiceRule) fits(serviceType, customer string) bool {
	return strings.EqualFold(s.ServiceType, strings.TrimSpace(serviceType)) &&
		(s.Customer == "" || strings.EqualFold(s.Customer, strings.TrimSpace(customer)))
}

// seconds is the base time with what the ranges add for that many pieces.
func (s ServiceRule) seconds(pieces float64) int {
	quantity := int(math.Floor(math.Max(pieces, 0)))
	total := float64(s.BaseSeconds)
	for _, q := range s.Ranges {
		units := 0
		switch q.Method {
		case Flat:
			if quantity >= q.Min && (q.Max == 0 || quantity <= q.Max) {
				units = 1
			}
		case Threshold:
			if quantity >= q.Min {
				units = 1
			}
		case PerUnit:
			// The units from Min on: a range of 6 and up counts a quantity of 8 as 3 units.
			first := max(q.Min, 1)
			last := quantity
			if q.Max > 0 {
				last = min(last, q.Max)
			}
			units = max(0, last-first+1)
		}
		if s.Relative {
			total += float64(s.BaseSeconds) * float64(q.Impact) / 100 * float64(units)
		} else {
			total += float64(q.Impact * units)
		}
	}
	return int(math.Min(math.Round(total), maxRuleSeconds))
}

// ServiceSeconds is the time the rules give a stop of that service type, customer and number of
// pieces, and whether any rule fits.
func (d Directory) ServiceSeconds(serviceType, customer string, pieces float64) (int, bool) {
	best := -1
	for i, s := range d.ServiceRules {
		if s.fits(serviceType, customer) && (best < 0 || s.Priority > d.ServiceRules[best].Priority) {
			best = i
		}
	}
	if best < 0 {
		return 0, false
	}
	return d.ServiceRules[best].seconds(pieces), true
}

// ApplyServiceRules sets the service time of every stop that is not reported yet and that a rule
// fits. The others keep theirs. It says how many stops changed.
func (r *Route) ApplyServiceRules(d Directory) (changed int, err error) {
	if r.Locked {
		return 0, ErrLocked
	}
	next := slices.Clone(r.Destinations)
	for i, stop := range next {
		if stop.IsDepot || stop.Reported() {
			continue
		}
		if seconds, ok := d.ServiceSeconds(stop.ServiceType, stop.CustomerName, stop.Pieces); ok && seconds != stop.ServiceSeconds {
			next[i].ServiceSeconds = seconds
			changed++
		}
	}
	r.Destinations = next
	return changed, nil
}

// ServiceSecondsFor is the time the rules give a new stop that arrives with these details, the
// details being what the stop is going to be changed to. A stop that comes from the address book
// or from an order brings its own time, and so does one whose details state it.
func (d Directory) ServiceSecondsFor(stop Destination, e StopEdit) (int, bool) {
	if len(d.ServiceRules) == 0 || e.ServiceSeconds != nil || stop.ContactID != 0 || stop.OrderID != 0 {
		return 0, false
	}
	serviceType, customer, pieces := stop.ServiceType, stop.CustomerName, stop.Pieces
	if e.ServiceType != nil {
		serviceType = *e.ServiceType
	}
	if e.CustomerName != nil {
		customer = *e.CustomerName
	}
	if e.Pieces != nil {
		pieces = *e.Pieces
	}
	return d.ServiceSeconds(serviceType, customer, pieces)
}
