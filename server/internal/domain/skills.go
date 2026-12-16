package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// Skills: what a driver can do and what a vehicle has, against what a stop asks for. A stop is
// served by a driver and a vehicle that together have every skill it asks for.

const (
	MaxSkills   = 20
	MaxSkillLen = 50
)

// CleanSkills trims the names, drops the empty ones and repeats (a repeat is the same name in any
// case), and refuses what is too long or too many.
func CleanSkills(in []string) ([]string, error) {
	out := []string{}
	for _, s := range in {
		s = strings.TrimSpace(s)
		switch {
		case s == "":
			continue
		case utf8.RuneCountInString(s) > MaxSkillLen:
			return nil, RuleError("A skill name is too long")
		case hasSkill(out, s):
			continue
		}
		out = append(out, s)
	}
	if len(out) > MaxSkills {
		return nil, RuleError("Too many skills")
	}
	return out, nil
}

func hasSkill(have []string, s string) bool {
	return slices.ContainsFunc(have, func(h string) bool { return strings.EqualFold(h, s) })
}

// Missing is what is asked for and not in have.
func Missing(have, need []string) (out []string) {
	for _, s := range need {
		if !hasSkill(have, s) {
			out = append(out, s)
		}
	}
	return out
}

// Skills of a driver, and the attributes of a vehicle, are kept by name.
func (d Directory) DriverSkills(name string) []string { return d.Skills[name] }

func (d Directory) VehicleAttributes(name string) []string {
	if i := d.vehicle(name); i >= 0 {
		return d.Vehicles[i].Attributes
	}
	return nil
}

// SetSkills replaces the skills of a driver or the attributes of a vehicle.
func (d *Directory) SetSkills(kind, name string, skills []string) error {
	skills, err := CleanSkills(skills)
	if err != nil {
		return err
	}
	switch kind {
	case Drivers:
		if !slices.Contains(d.Drivers, name) {
			return ErrNoEntry
		}
		next := map[string][]string{}
		for k, v := range d.Skills {
			next[k] = v
		}
		if len(skills) == 0 {
			delete(next, name)
		} else {
			next[name] = skills
		}
		d.Skills = next
	case Vehicles:
		i := d.vehicle(name)
		if i < 0 {
			return ErrNoEntry
		}
		d.Vehicles = slices.Clone(d.Vehicles)
		d.Vehicles[i].Attributes = skills
	default:
		return RuleError("Only drivers have skills and vehicles attributes")
	}
	return nil
}
