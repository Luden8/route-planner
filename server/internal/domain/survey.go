// The customer survey: after a delivery the customer rates it, and the office reads the ratings by driver.
package domain

import (
	"fmt"
	"net/url"
	"regexp"
	"strings"
	"unicode/utf8"
)

const (
	// MaxComment is counted in characters.
	MaxComment      = 1000
	maxQuestion     = 200
	DefaultQuestion = "How satisfied are you with the delivery?"

	ErrNotDelivered = RuleError("The order is not delivered yet")
	ErrBadScore     = RuleError("The rating is from 1 (Very Dissatisfied) to 5 (Very Satisfied)")
)

// Rating is what a customer said of a delivery: 1 Very Dissatisfied to 5 Very Satisfied. A customer who rates
// again takes the place of what they said before.
type Rating struct {
	Score   int
	Comment string
	At      string // RFC 3339
}

// Survey is how the page of the survey looks.
type Survey struct {
	Question string
	LogoURL  string
	// Color is the background of the page, #rrggbb; empty is the usual one.
	Color string
}

var hexColor = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// Ask is the question the customer is asked.
func (s Survey) Ask() string {
	if s.Question == "" {
		return DefaultQuestion
	}
	return s.Question
}

// SetSurvey replaces how the page of the survey looks.
func (d *Directory) SetSurvey(s Survey) error {
	s.Question, s.LogoURL, s.Color = strings.TrimSpace(s.Question), strings.TrimSpace(s.LogoURL), strings.TrimSpace(s.Color)
	switch {
	case utf8.RuneCountInString(s.Question) > maxQuestion:
		return RuleError(fmt.Sprintf("The question is at most %d characters", maxQuestion))
	case s.LogoURL != "" && !publicURL(s.LogoURL):
		return RuleError("The logo is a web address that begins with http:// or https://")
	case s.Color != "" && !hexColor.MatchString(s.Color):
		return RuleError("The color is written as #rrggbb")
	}
	d.Survey = s
	return nil
}

// Rate keeps what the customer said of the delivery of the stop with this index.
func (r *Route) Rate(stop, score int, comment, at string) error {
	comment = strings.TrimSpace(comment)
	switch {
	case r.Destinations[stop].VisitStatus != Done:
		return ErrNotDelivered
	case score < 1 || score > 5:
		return ErrBadScore
	case utf8.RuneCountInString(comment) > MaxComment:
		return RuleError(fmt.Sprintf("The comment is at most %d characters", MaxComment))
	}
	r.Destinations[stop].Rating = &Rating{Score: score, Comment: comment, At: at}
	return nil
}

// link is an address of a page for a customer, from the address the team gave for them; empty without a number.
func link(base, page, number string) string {
	if number == "" {
		return ""
	}
	return strings.TrimRight(base, "/") + "/#/" + page + "/" + url.PathEscape(number)
}
