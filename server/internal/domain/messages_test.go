package domain

import (
	"strings"
	"testing"
)

func TestSendMessage(t *testing.T) {
	r := route()
	if err := r.SendMessage("Hello", "2026-12-18T09:00:00Z", "boss"); err != nil {
		t.Fatal(err)
	}
	if err := r.SendMessage("  Use the back door  ", "2026-12-18T09:05:00Z", "boss"); err != nil {
		t.Fatal(err)
	}
	if len(r.Messages) != 2 || r.Messages[1].ID != 2 || r.Messages[1].Text != "Use the back door" || r.Messages[1].By != "boss" {
		t.Errorf("messages: %+v", r.Messages)
	}
	if last := r.Events[len(r.Events)-1]; last.Kind != "voice" || !strings.Contains(last.Text, "Use the back door") {
		t.Errorf("event: %+v", last)
	}
	for name, text := range map[string]string{"empty": "  ", "long": strings.Repeat("я", MaxMessageLength+1)} {
		if _, ok := r.SendMessage(text, "", "").(RuleError); !ok {
			t.Errorf("%s message accepted", name)
		}
	}
	nobody := route()
	nobody.Driver = nil
	if _, ok := nobody.SendMessage("x", "", "").(RuleError); !ok {
		t.Error("a message to nobody")
	}
	for i := range 60 {
		_ = r.SendMessage(strings.Repeat("a", i+1), "", "")
	}
	if len(r.Messages) != maxMessages || r.Messages[len(r.Messages)-1].ID != 62 {
		t.Errorf("only the latest are kept: %d, last %d", len(r.Messages), r.Messages[len(r.Messages)-1].ID)
	}
}
