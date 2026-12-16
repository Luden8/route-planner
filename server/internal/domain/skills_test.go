package domain

import (
	"slices"
	"strings"
	"testing"
)

func TestCleanSkills(t *testing.T) {
	got, err := CleanSkills([]string{" Fridge ", "", "fridge", "Hazmat"})
	if err != nil || !slices.Equal(got, []string{"Fridge", "Hazmat"}) {
		t.Fatalf("%v %v", got, err)
	}
	if _, err := CleanSkills([]string{strings.Repeat("x", MaxSkillLen+1)}); err == nil {
		t.Fatal("a long name was accepted")
	}
	many := make([]string, MaxSkills+1)
	for i := range many {
		many[i] = string(rune('a' + i))
	}
	if _, err := CleanSkills(many); err == nil {
		t.Fatal("too many were accepted")
	}
}

func TestMissingIgnoresCase(t *testing.T) {
	if got := Missing([]string{"Fridge"}, []string{"fridge", "Hazmat"}); !slices.Equal(got, []string{"Hazmat"}) {
		t.Fatalf("%v", got)
	}
}

func TestDirectoryKeepsSkillsAndAttributes(t *testing.T) {
	d := Directory{Drivers: []string{"Ann"}, Vehicles: []Vehicle{{Name: "Van", Weight: 5}}}
	if err := d.SetSkills(Drivers, "Ann", []string{"Hazmat"}); err != nil {
		t.Fatal(err)
	}
	if err := d.SetSkills(Vehicles, "Van", []string{"Fridge"}); err != nil {
		t.Fatal(err)
	}
	if d.SetSkills(Drivers, "Bob", nil) != ErrNoEntry || d.SetSkills(Facilities, "x", nil) == nil {
		t.Fatal("an unknown name or a list without skills was accepted")
	}
	// Changing what a vehicle carries leaves what it has.
	if err := d.SetCapacity(Vehicle{Name: "Van", Weight: 9}); err != nil {
		t.Fatal(err)
	}
	if got := d.VehicleAttributes("Van"); !slices.Equal(got, []string{"Fridge"}) || d.Vehicles[0].Weight != 9 {
		t.Fatalf("%v %+v", got, d.Vehicles)
	}
	// A driver who is removed takes the skills along; none set means none kept.
	if err := d.Remove(Drivers, "Ann"); err != nil || d.DriverSkills("Ann") != nil {
		t.Fatalf("%v %v", err, d.Skills)
	}
}

func TestEditStopKeepsTheSkillsAsAskedFor(t *testing.T) {
	r := line(2)
	asked := []string{" Fridge", "fridge", "Hazmat "}
	if err := r.EditStop(r.Destinations[1].ID, StopEdit{Skills: &asked}); err != nil {
		t.Fatal(err)
	}
	if got := r.Destinations[1].Skills; !slices.Equal(got, []string{"Fridge", "Hazmat"}) {
		t.Fatalf("%v", got)
	}
	tooLong := []string{strings.Repeat("x", MaxSkillLen+1)}
	name := "changed"
	if err := r.EditStop(r.Destinations[1].ID, StopEdit{Alias: &name, Skills: &tooLong}); err == nil || r.Destinations[1].Alias == "changed" {
		t.Fatal("a refused edit changed the stop")
	}
}

func TestWhyLeftNamesTheSkillsNobodyHas(t *testing.T) {
	p := Problem{
		Carts: []Cart{{Skills: []string{"Fridge"}}, {}},
		Jobs:  []Job{{Skills: []string{"fridge", "Hazmat"}}, {Skills: []string{"Fridge"}}},
	}
	if got := p.WhyLeft(0); !strings.Contains(got, "fridge, Hazmat") {
		t.Fatalf("%q", got)
	}
	if got := p.WhyLeft(1); strings.Contains(got, "Fridge") {
		t.Fatalf("a job that a cart can serve is not blamed on skills: %q", got)
	}
}
