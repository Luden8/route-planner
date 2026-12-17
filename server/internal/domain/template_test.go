package domain

import (
	"slices"
	"testing"
)

func rule(from, to, frequency string, every int) RecurrenceRule {
	return RecurrenceRule{From: from, To: to, Forever: to == "", Frequency: frequency, Every: every, Active: true}
}

func TestRecurrenceDays(t *testing.T) {
	cases := []struct {
		name string
		rule RecurrenceRule
		want []string
	}{
		{"every 2 days", rule("2026-12-01", "", Daily, 2), []string{"2026-12-01", "2026-12-03", "2026-12-05", "2026-12-07", "2026-12-09"}},
		{"every week on the weekday it starts", rule("2026-12-02", "", Weekly, 1), []string{"2026-12-02", "2026-12-09"}},
		{"every 2 weeks", rule("2026-12-02", "", Weekly, 2), []string{"2026-12-02"}},
		{"it ends on its last day", rule("2026-12-01", "2026-12-03", Daily, 1), []string{"2026-12-01", "2026-12-02", "2026-12-03"}},
		{"nothing before it starts", rule("2026-12-05", "", Daily, 3), []string{"2026-12-05", "2026-12-08"}},
		{"monthly on the day of the month", rule("2026-10-09", "", Monthly, 1), []string{"2026-12-09"}},
		{"every 2 months skips the others", rule("2026-10-09", "", Monthly, 2), []string{"2026-12-09"}},
		{"every 3 months", rule("2026-10-09", "", Monthly, 3), nil},
		{"a month that lacks the day has no route", rule("2026-10-31", "", Monthly, 1), nil},
		{"annually", rule("2020-12-05", "", Annually, 1), []string{"2026-12-05"}},
		{"every 2 years", rule("2025-12-05", "", Annually, 2), nil},
	}
	for _, c := range cases {
		got := Recurrence{Rules: []RecurrenceRule{c.rule}}.Upcoming("2026-12-01", 10)
		if !slices.Equal(got, slices.Clip(c.want)) && !(len(got) == 0 && len(c.want) == 0) {
			t.Errorf("%s: %v, want %v", c.name, got, c.want)
		}
	}
}

func TestRecurrenceExceptionsAndSeveralRules(t *testing.T) {
	off := rule("2026-12-01", "", Daily, 1)
	off.Active = false
	s := Recurrence{
		Rules:      []RecurrenceRule{rule("2026-12-01", "", Weekly, 1), rule("2026-12-02", "2026-12-03", Daily, 1), off},
		Exceptions: []Exception{{Date: "2026-12-08", Active: true}, {Date: "2026-12-02", Active: false}},
	}
	// The 1st and 8th are weekly, the 2nd and 3rd the second rule; the 8th is an exception; an inactive exception and rule do nothing.
	if got := s.Upcoming("2026-12-01", 10); !slices.Equal(got, []string{"2026-12-01", "2026-12-02", "2026-12-03"}) {
		t.Errorf("%v", got)
	}
}

func TestRecurrenceDueWithinTheAdvance(t *testing.T) {
	s := Recurrence{Rules: []RecurrenceRule{rule("2026-12-01", "", Daily, 1)}, AdvanceDays: 2}
	if got := s.Due("2026-12-10"); !slices.Equal(got, []string{"2026-12-10", "2026-12-11", "2026-12-12"}) {
		t.Errorf("%v", got)
	}
	s.Made("2026-12-10", "2026-12-10", "2026-12-11")
	if got := s.Due("2026-12-10"); !slices.Equal(got, []string{"2026-12-12"}) {
		t.Errorf("a day with its route is not made again: %v", got)
	}
}

func TestRecurrenceValidate(t *testing.T) {
	good := Recurrence{Rules: []RecurrenceRule{rule("2026-12-01", "", Daily, 1)}, AdvanceDays: 7}
	if err := good.Validate(); err != nil {
		t.Fatal(err)
	}
	for name, mutate := range map[string]func(*Recurrence){
		"no start":       func(s *Recurrence) { s.Rules[0].From = "" },
		"unknown rate":   func(s *Recurrence) { s.Rules[0].Frequency = "hourly" },
		"zero interval":  func(s *Recurrence) { s.Rules[0].Every = 0 },
		"ends before":    func(s *Recurrence) { s.Rules[0].Forever, s.Rules[0].To = false, "2026-11-01" },
		"no end":         func(s *Recurrence) { s.Rules[0].Forever, s.Rules[0].To = false, "" },
		"too far ahead":  func(s *Recurrence) { s.AdvanceDays = MaxAdvanceDays + 1 },
		"bad exception":  func(s *Recurrence) { s.Exceptions = []Exception{{Date: "x"}} },
		"too many rules": func(s *Recurrence) { s.Rules = make([]RecurrenceRule, MaxRecurrenceRules+1) },
	} {
		s := good
		s.Rules = slices.Clone(good.Rules)
		mutate(&s)
		if _, ok := s.Validate().(RuleError); !ok {
			t.Errorf("%s: accepted", name)
		}
	}
}
