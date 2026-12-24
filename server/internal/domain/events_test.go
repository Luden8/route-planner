package domain

import "testing"

func TestEventPriority(t *testing.T) {
	for event, want := range map[Event]string{
		{Kind: "late", Text: "Late arrival at “A”"}:                         "high",
		{Kind: "sequence", Text: "Out of sequence: C was visited before A"}: "high",
		{Kind: "sequence", Text: "Low sequence adherence: 40%"}:             "high",
		{Kind: "visit", Text: "“A” marked Failed"}:                          "high",
		{Kind: "status", Text: "Status changed to Paused"}:                  "high",
		{Kind: "visit", Text: "“A” marked Skipped"}:                         "medium",
		{Kind: "stops", Text: "Destination removed: A"}:                     "medium",
		{Kind: "stops", Text: "Destination relocated: A"}:                   "medium",
		{Kind: "dispatch", Text: "Dispatch cancelled"}:                      "medium",
		{Kind: "visit", Text: "“A” marked Done"}:                            "low",
		{Kind: "status", Text: "Status changed to Started"}:                 "low",
		{Kind: "stops", Text: "Destination added: A"}:                       "low",
		{Kind: "voice", Text: "Message to D: hello"}:                        "low",
	} {
		if got := event.Priority(); got != want {
			t.Errorf("%q %q: %s, want %s", event.Kind, event.Text, got, want)
		}
	}
}
