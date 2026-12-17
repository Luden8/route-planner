package domain

import "testing"

func TestServiceRuleWorksOutTheTime(t *testing.T) {
	tower := ServiceRule{Name: "Tower", ServiceType: "Delivery", BaseSeconds: 300, Ranges: []QuantityRange{
		{Min: 1, Max: 0, Method: PerUnit, Impact: 60},
		{Min: 10, Max: 0, Method: Threshold, Impact: 120},
		{Min: 4, Max: 6, Method: Flat, Impact: 30},
	}}
	for pieces, want := range map[float64]int{
		0:   300,               // nothing to count
		1:   300 + 60,          // per unit: one unit
		3.9: 300 + 3*60,        // a part of a piece is not a piece
		5:   300 + 5*60 + 30,   // inside the flat range
		7:   300 + 7*60,        // beyond it
		10:  300 + 10*60 + 120, // the threshold is reached
		-2:  300,               // never less than the base
	} {
		if got := tower.seconds(pieces); got != want {
			t.Errorf("%v pieces: %d, want %d", pieces, got, want)
		}
	}

	// Per unit counts from Min on: 8 pieces in a range of 6 and up is 3 units.
	tail := ServiceRule{BaseSeconds: 100, Ranges: []QuantityRange{{Min: 6, Method: PerUnit, Impact: 10}}}
	if got := tail.seconds(8); got != 130 {
		t.Errorf("units from the minimum: %d", got)
	}
	// ...and stop at Max.
	capped := ServiceRule{BaseSeconds: 100, Ranges: []QuantityRange{{Min: 1, Max: 2, Method: PerUnit, Impact: 10}}}
	if got := capped.seconds(9); got != 120 {
		t.Errorf("units up to the maximum: %d", got)
	}

	// Relative: the impact is a percent of the base time.
	relative := ServiceRule{BaseSeconds: 200, Relative: true, Ranges: []QuantityRange{{Min: 2, Method: Threshold, Impact: 50}}}
	if relative.seconds(1) != 200 || relative.seconds(2) != 300 {
		t.Errorf("relative: %d %d", relative.seconds(1), relative.seconds(2))
	}
	huge := ServiceRule{BaseSeconds: maxRuleSeconds, Ranges: []QuantityRange{{Min: 1, Method: PerUnit, Impact: 1000}}}
	if got := huge.seconds(50); got != maxRuleSeconds {
		t.Errorf("a day is the most: %d", got)
	}
}

func TestServiceRulesAreKeptAndChosen(t *testing.T) {
	var d Directory
	must := func(err error) {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
	}
	must(d.AddServiceRule(ServiceRule{Name: "Any delivery", ServiceType: "delivery", BaseSeconds: 300}))
	must(d.AddServiceRule(ServiceRule{Name: "Ann", ServiceType: "Delivery", Customer: "Ann", BaseSeconds: 900, Priority: 2}))
	must(d.AddServiceRule(ServiceRule{Name: "Also any", ServiceType: "DELIVERY", BaseSeconds: 60}))
	if err := d.AddServiceRule(ServiceRule{Name: " Ann ", ServiceType: "x"}); err == nil {
		t.Error("two rules of one name")
	}
	for name, bad := range map[string]ServiceRule{
		"no type":        {Name: "a"},
		"too long":       {Name: "b", ServiceType: "x", BaseSeconds: 86401},
		"backwards":      {Name: "c", ServiceType: "x", Ranges: []QuantityRange{{Min: 5, Max: 2, Method: Flat}}},
		"unknown method": {Name: "d", ServiceType: "x", Ranges: []QuantityRange{{Min: 1, Method: "most"}}},
		"six ranges":     {Name: "e", ServiceType: "x", Ranges: make([]QuantityRange, 6)},
		"percent":        {Name: "f", ServiceType: "x", Relative: true, Ranges: []QuantityRange{{Method: Flat, Impact: 1001}}},
	} {
		if err := d.AddServiceRule(bad); err == nil {
			t.Errorf("accepted a rule %s", name)
		}
	}

	if got, ok := d.ServiceSeconds("Delivery", "Bob", 0); !ok || got != 300 {
		t.Errorf("the earlier rule wins a tie: %d %v", got, ok)
	}
	if got, ok := d.ServiceSeconds(" delivery ", "ann", 0); !ok || got != 900 {
		t.Errorf("the higher priority wins, names matched without case: %d %v", got, ok)
	}
	if _, ok := d.ServiceSeconds("Pickup", "", 0); ok {
		t.Error("a rule for another service")
	}

	must(d.SaveServiceRule("Ann", ServiceRule{Name: "Anna", ServiceType: "Delivery", Customer: "Ann", BaseSeconds: 1200, Priority: 2}))
	if got, _ := d.ServiceSeconds("Delivery", "Ann", 0); got != 1200 || d.serviceRule("Ann") >= 0 {
		t.Errorf("renamed and changed: %d", got)
	}
	if d.SaveServiceRule("Anna", ServiceRule{Name: "Any delivery", ServiceType: "x"}) == nil {
		t.Error("renamed over another rule")
	}
	must(d.RemoveServiceRule("Anna"))
	if d.RemoveServiceRule("Anna") == nil {
		t.Error("removed twice")
	}
	if len(d.ServiceRules) != 2 {
		t.Errorf("%d rules left", len(d.ServiceRules))
	}
}

func TestServiceRulesAreAppliedToARoute(t *testing.T) {
	d := Directory{ServiceRules: []ServiceRule{{Name: "Heavy", ServiceType: "Install", BaseSeconds: 600, Ranges: []QuantityRange{{Min: 1, Method: PerUnit, Impact: 60}}}}}
	r := route()
	r.Destinations[1].ServiceType, r.Destinations[1].Pieces = "Install", 3
	r.Destinations[2].ServiceType, r.Destinations[2].Pieces = "Install", 1
	r.Destinations[2].VisitStatus = Done
	r.Destinations[3].ServiceType = "Other"
	r.Destinations[0].ServiceType = "Install"
	if changed, err := r.ApplyServiceRules(d); err != nil || changed != 1 {
		t.Fatalf("changed %d: %v", changed, err)
	}
	if got := r.Destinations[1].ServiceSeconds; got != 600+3*60 {
		t.Errorf("worked out: %d", got)
	}
	if r.Destinations[2].ServiceSeconds != 300 || r.Destinations[3].ServiceSeconds != 300 || r.Destinations[0].ServiceSeconds != 0 {
		t.Error("a reported stop, a stop no rule fits and the start keep their time")
	}
	if changed, _ := r.ApplyServiceRules(d); changed != 0 {
		t.Error("nothing is left to change")
	}
	r.Locked = true
	if _, err := r.ApplyServiceRules(d); err != ErrLocked {
		t.Errorf("a locked route: %v", err)
	}

	// A stop that comes with its own time, or from the book, keeps it.
	stated, five := 45, 5.0
	arriving := Destination{ServiceType: "Install", Pieces: 2}
	if s, ok := d.ServiceSecondsFor(arriving, StopEdit{}); !ok || s != 600+2*60 {
		t.Errorf("a new stop: %d %v", s, ok)
	}
	if s, ok := d.ServiceSecondsFor(arriving, StopEdit{Pieces: &five}); !ok || s != 600+5*60 {
		t.Errorf("the details decide what the stop is: %d %v", s, ok)
	}
	if _, ok := d.ServiceSecondsFor(arriving, StopEdit{ServiceSeconds: &stated}); ok {
		t.Error("a stated time is kept")
	}
	arriving.ContactID = 3
	if _, ok := d.ServiceSecondsFor(arriving, StopEdit{}); ok {
		t.Error("a contact brings its own time")
	}
}
