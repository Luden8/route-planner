package domain

import (
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	MaxMessageLength = 1000
	// maxMessages are kept on a route; the oldest are forgotten.
	maxMessages = 50
)

// Message is what the office told the driver of a route. The driver cannot answer.
type Message struct {
	ID   int64
	At   string // RFC 3339
	Text string
	By   string
}

// SendMessage tells the driver something, before the route is sent, while it is driven or after.
func (r *Route) SendMessage(text, at, by string) error {
	text = strings.TrimSpace(text)
	switch {
	case r.Recurrence != nil:
		return RuleError("A route template is not driven")
	case r.Driver == nil:
		return RuleError("Assign a user first")
	case text == "":
		return RuleError("The message is empty")
	case utf8.RuneCountInString(text) > MaxMessageLength:
		return RuleError("The message is too long")
	}
	var id int64 = 1
	for _, m := range r.Messages {
		id = max(id, m.ID+1)
	}
	messages := append(slices.Clone(r.Messages), Message{ID: id, At: at, Text: text, By: by})
	r.Messages = messages[max(0, len(messages)-maxMessages):]
	r.Events = append(slices.Clone(r.Events), Event{At: at, Kind: "voice", Text: "Message to " + *r.Driver + ": " + text, By: by})
	return nil
}
