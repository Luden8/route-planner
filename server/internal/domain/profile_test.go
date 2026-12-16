package domain

import "testing"

func TestProfilesAreKeptByName(t *testing.T) {
	var d Directory
	one := Profile{Name: " Night ", RoutePrefix: "N", StartMinutes: 22 * 60, Settings: DefaultSettings()}
	if err := d.AddProfile(one); err != nil {
		t.Fatal(err)
	}
	// The first one is the default, and the name is trimmed.
	if d.DefaultProfile != "Night" || d.Profiles[0].Name != "Night" {
		t.Fatalf("%+v", d)
	}
	if d.AddProfile(Profile{Name: "Night"}) != errDuplicate {
		t.Fatal("the same name twice")
	}
	for _, bad := range []Profile{
		{Name: "  "},
		{Name: "x", StartMinutes: 1440},
		{Name: "x", Settings: Settings{FlexibleStart: true, StartEarliest: 700, StartLatest: 600}},
	} {
		if d.AddProfile(bad) == nil {
			t.Errorf("%+v accepted", bad)
		}
	}
	if err := d.AddProfile(Profile{Name: "Day"}); err != nil || d.DefaultProfile != "Night" {
		t.Fatalf("%v, default %q", err, d.DefaultProfile)
	}

	// A rename of the default moves the default along; a taken name is refused.
	if err := d.SaveProfile("Night", Profile{Name: "Late"}); err != nil || d.DefaultProfile != "Late" || d.Profiles[0].Name != "Late" {
		t.Fatalf("%v %+v", err, d)
	}
	if d.SaveProfile("Late", Profile{Name: "Day"}) != errDuplicate || d.SaveProfile("Nobody", Profile{Name: "x"}) != ErrNoEntry {
		t.Fatal("a taken name or an unknown profile was accepted")
	}

	// The default cannot be deleted until another one is.
	if d.RemoveProfile("Late") != ErrDefaultProfile {
		t.Fatal("the default was deleted")
	}
	if err := d.SetDefaultProfile("Day"); err != nil {
		t.Fatal(err)
	}
	if err := d.RemoveProfile("Late"); err != nil || len(d.Profiles) != 1 {
		t.Fatalf("%v %+v", err, d.Profiles)
	}
	if d.SetDefaultProfile("Late") != ErrNoEntry {
		t.Fatal("an unknown profile became the default")
	}
	// The last one may go, and then there is no default.
	if err := d.RemoveProfile("Day"); err != nil || len(d.Profiles) != 0 || d.DefaultProfile != "" {
		t.Fatalf("%v %+v", err, d)
	}
}

func TestProfileStartsARouteWithACopy(t *testing.T) {
	yard, van := "Yard", "Van"
	p := Profile{Name: "Cold", RoutePrefix: "Cold", Facility: &yard, Vehicle: &van, Settings: Settings{RoundTrip: true, AvoidZones: []int64{1}}}
	var a, b Route
	p.Start(&a, " Monday ")
	p.Start(&b, "Tuesday")
	if a.Name != "Cold Monday" || a.Facility == nil || *a.Facility != "Yard" || a.Driver != nil || !a.Settings.RoundTrip {
		t.Fatalf("%+v", a)
	}
	// What a route gets is its own: changing one does not change the profile or another route.
	*a.Facility = "Elsewhere"
	a.Settings.AvoidZones[0] = 9
	if yard != "Yard" || b.Settings.AvoidZones[0] != 1 || p.Settings.AvoidZones[0] != 1 {
		t.Fatal("the copies share what they hold")
	}
	var plain Route
	Profile{}.Start(&plain, "Alone")
	if plain.Name != "Alone" {
		t.Fatalf("%q", plain.Name)
	}
}
