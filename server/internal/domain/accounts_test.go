package domain

import "testing"

func TestAccountsAndWhatADriverMayDo(t *testing.T) {
	team := Directory{Drivers: []string{"Ann"}}
	for what, u := range map[string]User{
		"no login":              {Role: Dispatcher},
		"spaces":                {Login: "a b", Role: Dispatcher},
		"no role":               {Login: "a"},
		"dispatcher who drives": {Login: "a", Role: Dispatcher, Driver: "Ann"},
		"unknown driver":        {Login: "a", Role: DriverRole, Driver: "Bo"},
	} {
		if u.Check(team) == nil {
			t.Errorf("%s was accepted", what)
		}
	}
	if err := (User{Login: "ann", Role: DriverRole, Driver: "Ann"}).Check(team); err != nil {
		t.Error(err)
	}
	if CheckPassword("short") == nil || CheckPassword("long enough") != nil {
		t.Error("password")
	}

	r := street("a", "A", "B")
	name, sent := "Ann", "2026-12-07"
	r.Driver = &name
	if r.DrivenBy("Ann") {
		t.Error("not dispatched yet")
	}
	r.DispatchedAt = &sent
	if !r.DrivenBy("Ann") || r.DrivenBy("Bo") || r.DrivenBy("") {
		t.Error("driven by")
	}
	r.Destinations[1].Revenue, r.Destinations[1].Phone, r.Share = 900, "555", "secret"
	seen := r.ForDriver()
	if seen.Destinations[1].Revenue != 0 || seen.Destinations[1].Phone != "555" || seen.Share != "" || r.Destinations[1].Revenue != 900 {
		t.Errorf("%+v", seen.Destinations[1])
	}
	r.Destinations[1].VisitStatus = Done
	if err := r.DriverStatus(Completed); err != ErrNotDriven {
		t.Errorf("finished with a destination left: %v", err)
	}
	if r.DriverStatus(Planned) == nil {
		t.Error("a driver reset a route")
	}
	r.Destinations[2].VisitStatus = Failed
	if err := r.DriverStatus(Completed); err != nil || r.Destinations[2].VisitStatus != Failed {
		t.Error(err)
	}
}
