// What a route and its stops carry besides the plan: own fields and breaks.
package domain

import (
	"cmp"
	"slices"
	"strings"
	"unicode/utf8"
)

// Field is a value the user names themselves.
type Field struct{ Name, Value string }

// Break is a pause: taken at the first destination the driver leaves at or after From
// (minutes from midnight of the route date).
type Break struct{ From, Minutes int }

const (
	maxFields = 20
	maxBreaks = 3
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
		return RuleError("At most three breaks")
	}
	for _, b := range breaks {
		if b.From < 0 || b.From > 24*60-1 || b.Minutes < 1 || b.Minutes > 8*60 {
			return RuleError("A break lasts from 1 minute to 8 hours and starts within the day")
		}
	}
	return nil
}

func sortedBreaks(breaks []Break) []Break {
	out := append([]Break{}, breaks...)
	slices.SortStableFunc(out, func(a, b Break) int { return cmp.Compare(a.From, b.From) })
	return out
}
