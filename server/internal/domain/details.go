// What a route and its stops carry besides the plan: own fields and breaks.
package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// Field is a value the user names themselves.
type Field struct{ Name, Value string }

// What a break is counted from.
const (
	AfterElapsed = "elapsed" // minutes since the start of the route
	AfterTravel  = "travel"  // minutes spent driving
	AfterStop    = "stop"    // the number of the destination
)

// Break is a rule: a pause of Minutes once After is reached, again every After more, Repeats
// times in all. It is taken before leaving the first destination where that is so.
type Break struct {
	Type    string
	After   int
	Minutes int
	Repeats int
}

const (
	maxFields  = 20
	maxBreaks  = 3
	maxRepeats = 10
	// MaxBreakMinutes lets a break be a night's rest.
	MaxBreakMinutes = 16 * 60
)

// mergeFields sets the changed fields, keeping the order; an empty value removes a field.
func mergeFields(current, changes []Field) ([]Field, error) {
	out := slices.Clone(current)
	if out == nil {
		out = []Field{}
	}
	for _, change := range changes {
		name, value := strings.TrimSpace(change.Name), strings.TrimSpace(change.Value)
		switch {
		case name == "":
			return nil, RuleError("A field needs a name")
		case utf8.RuneCountInString(name) > 100 || utf8.RuneCountInString(value) > 500:
			return nil, RuleError("The field is too long")
		}
		at := slices.IndexFunc(out, func(f Field) bool { return f.Name == name })
		switch {
		case value == "":
			if at >= 0 {
				out = slices.Delete(out, at, at+1)
			}
		case at >= 0:
			out[at].Value = value
		default:
			out = append(out, Field{name, value})
		}
	}
	if len(out) > maxFields {
		return nil, RuleError("At most 20 fields")
	}
	return out, nil
}

func checkBreaks(breaks []Break) error {
	if len(breaks) > maxBreaks {
		return RuleError("At most three break rules")
	}
	for _, b := range breaks {
		switch {
		case b.Type != AfterElapsed && b.Type != AfterTravel && b.Type != AfterStop:
			return RuleError("Unknown kind of break")
		case b.After < 1 || b.After > 24*60:
			return RuleError("A break needs to come after something")
		case b.Minutes < 1 || b.Minutes > MaxBreakMinutes:
			return RuleError("A break lasts from 1 minute to 16 hours")
		case b.Repeats < 1 || b.Repeats > maxRepeats:
			return RuleError("A break repeats from 1 to 10 times")
		}
	}
	return nil
}
