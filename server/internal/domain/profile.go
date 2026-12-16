package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

// Profile is a set of route settings that a team keeps under a name, to start new routes from. A
// route gets a copy; changing the profile later leaves the routes made from it as they are.
type Profile struct {
	Name string
	// RoutePrefix goes before the name of every route made with the profile.
	RoutePrefix  string
	StartMinutes int
	// Facility, Driver and Vehicle are given to the routes made with the profile; nil leaves them empty.
	Facility, Driver, Vehicle *string
	Settings                  Settings
}

const (
	MaxProfiles = 50
	// The only profile may be deleted, whatever it is; with others the default has to be changed first.
	ErrDefaultProfile = RuleError("The default profile cannot be deleted: make another one the default first")
)

func (d Directory) profile(name string) int {
	return slices.IndexFunc(d.Profiles, func(p Profile) bool { return p.Name == name })
}

// FindProfile is the profile of that name.
func (d Directory) FindProfile(name string) (Profile, bool) {
	if i := d.profile(name); i >= 0 {
		return d.Profiles[i], true
	}
	return Profile{}, false
}

func (p *Profile) clean() error {
	p.Name = strings.TrimSpace(p.Name)
	p.RoutePrefix = strings.TrimSpace(p.RoutePrefix)
	switch {
	case p.Name == "":
		return RuleError("A name is needed")
	case utf8.RuneCountInString(p.Name) > 100 || utf8.RuneCountInString(p.RoutePrefix) > 100:
		return RuleError("The name is too long")
	case p.StartMinutes < 0 || p.StartMinutes >= dayMinutes:
		return RuleError("The start time must be within one day")
	}
	return p.Settings.checkStart()
}

// AddProfile saves a new profile. The first one becomes the default.
func (d *Directory) AddProfile(p Profile) error {
	if err := p.clean(); err != nil {
		return err
	}
	switch {
	case d.profile(p.Name) >= 0:
		return errDuplicate
	case len(d.Profiles) >= MaxProfiles:
		return RuleError("The list is full")
	}
	d.Profiles = append(slices.Clone(d.Profiles), p)
	if d.DefaultProfile == "" {
		d.DefaultProfile = p.Name
	}
	return nil
}

// SaveProfile replaces the profile called name, which may also be renamed.
func (d *Directory) SaveProfile(name string, p Profile) error {
	i := d.profile(name)
	if i < 0 {
		return ErrNoEntry
	}
	if err := p.clean(); err != nil {
		return err
	}
	if p.Name != name && d.profile(p.Name) >= 0 {
		return errDuplicate
	}
	d.Profiles = slices.Clone(d.Profiles)
	d.Profiles[i] = p
	if d.DefaultProfile == name {
		d.DefaultProfile = p.Name
	}
	return nil
}

func (d *Directory) SetDefaultProfile(name string) error {
	if d.profile(name) < 0 {
		return ErrNoEntry
	}
	d.DefaultProfile = name
	return nil
}

func (d *Directory) RemoveProfile(name string) error {
	i := d.profile(name)
	switch {
	case i < 0:
		return ErrNoEntry
	case d.DefaultProfile == name && len(d.Profiles) > 1:
		return ErrDefaultProfile
	}
	d.Profiles = slices.Delete(slices.Clone(d.Profiles), i, i+1)
	if len(d.Profiles) == 0 {
		d.DefaultProfile = ""
	}
	return nil
}

// Start gives a new route the settings the profile holds. name is what the route is called without the prefix.
func (p Profile) Start(r *Route, name string) {
	r.Settings = p.Settings
	r.Settings.AvoidZones = slices.Clone(p.Settings.AvoidZones)
	r.Facility, r.Driver, r.Vehicle = copyOf(p.Facility), copyOf(p.Driver), copyOf(p.Vehicle)
	r.Name = strings.TrimSpace(p.RoutePrefix + " " + strings.TrimSpace(name))
}

func copyOf(s *string) *string {
	if s == nil {
		return nil
	}
	c := *s
	return &c
}
