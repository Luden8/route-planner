package domain

import "testing"

func TestDirectory(t *testing.T) {
	var d Directory
	if err := d.Add(Drivers, Vehicle{Name: " Ann "}); err != nil || d.Drivers[0] != "Ann" {
		t.Fatal(err, d.Drivers)
	}
	for what, err := range map[string]error{
		"twice":    d.Add(Drivers, Vehicle{Name: "Ann"}),
		"no name":  d.Add(Drivers, Vehicle{Name: "  "}),
		"bad list": d.Add("pilots", Vehicle{Name: "Bo"}),
		"unknown":  d.Remove(Drivers, "Bo"),
	} {
		if err == nil {
			t.Errorf("%s was accepted", what)
		}
	}
	if err := d.Add(Vehicles, Vehicle{Name: "Van", Weight: 500}); err != nil {
		t.Fatal(err)
	}
	if err := d.SetCapacity(Vehicle{Name: "Van", Weight: 700}); err != nil || d.Vehicles[0].Weight != 700 {
		t.Error(err, d.Vehicles)
	}
	if err := d.Remove(Vehicles, "Van"); err != nil || len(d.Vehicles) != 0 {
		t.Error(err, d.Vehicles)
	}
	name := "Ann"
	if r := (Route{Driver: &name}); !r.Uses(Drivers, "Ann") || r.Uses(Crews, "Ann") {
		t.Error("uses")
	}
}
