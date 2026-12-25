// The survey a customer answers after a delivery, and the ratings the office reads.
package usecase

import (
	"cmp"
	"context"
	"slices"
	"strings"

	"routeplanner/internal/domain"
)

// SurveyPage is what the page of the survey shows of one stop.
type SurveyPage struct {
	Number, Question, Logo, Color string
	// Available is set once the order is delivered.
	Available bool
	Rating    *domain.Rating
}

// RatingPage is the survey of the stop with that tracking number.
func (u *Routes) RatingPage(ctx context.Context, number string) (SurveyPage, error) {
	r, err := u.repo.Tracked(ctx, number)
	if err != nil {
		return SurveyPage{}, err
	}
	stop := r.FindStop(number)
	if stop < 0 {
		return SurveyPage{}, domain.ErrNoTracked
	}
	d, err := u.repo.Directory(ctx)
	if err != nil {
		return SurveyPage{}, err
	}
	s := r.Destinations[stop]
	return SurveyPage{Number: s.TrackingNumber, Question: d.Survey.Ask(), Logo: d.Survey.LogoURL, Color: d.Survey.Color, Available: s.VisitStatus == domain.Done, Rating: s.Rating}, nil
}

// Rate keeps what the customer said of the delivery.
func (u *Routes) Rate(ctx context.Context, number string, score int, comment string) (SurveyPage, error) {
	r, err := u.repo.Tracked(ctx, number)
	if err != nil {
		return SurveyPage{}, err
	}
	if _, err := u.change(ctx, r.ID, func(_ Tx, rt *domain.Route) error {
		stop := rt.FindStop(number)
		if stop < 0 {
			return domain.ErrNoTracked
		}
		return rt.Rate(stop, score, comment, u.timestamp())
	}); err != nil {
		return SurveyPage{}, err
	}
	return u.RatingPage(ctx, number)
}

// SetSurvey chooses how the page of the survey looks.
func (u *Routes) SetSurvey(ctx context.Context, s domain.Survey) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetSurvey(s) })
}

// RatedStop is a rating together with the route and the stop it is of.
type RatedStop struct {
	RouteID, RouteName, Date, Alias, Customer, Number string
	Driver                                            *string
	StopID                                            int64
	domain.Rating
}

// Ratings are those of the routes dated within the days, newest first.
func (u *Routes) Ratings(ctx context.Context, from, to string) ([]RatedStop, error) {
	all, err := u.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	var out []RatedStop
	for _, r := range all {
		if r.Date < from || r.Date > to {
			continue
		}
		for _, d := range r.Destinations {
			if d.Rating != nil {
				out = append(out, RatedStop{RouteID: r.ID, RouteName: r.Name, Date: r.Date, Alias: d.Alias, Customer: d.CustomerName, Number: d.TrackingNumber, Driver: r.Driver, StopID: d.ID, Rating: *d.Rating})
			}
		}
	}
	slices.SortStableFunc(out, func(a, b RatedStop) int { return cmp.Or(strings.Compare(b.At, a.At), cmp.Compare(b.StopID, a.StopID)) })
	return out[:min(len(out), maxActivity)], nil
}
