package usecase

import (
	"context"
	"slices"
	"strings"

	"routeplanner/internal/domain"
)

// SendMessage tells the driver of a route something; the driver sees it on their phone.
func (u *Routes) SendMessage(ctx context.Context, id, text string) (domain.Route, error) {
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error { return r.SendMessage(text, u.timestamp(), actor(ctx)) })
}

// Templates are the route templates, newest first, with the days they make routes on.
func (u *Routes) Templates(ctx context.Context) ([]domain.Route, error) { return u.repo.Templates(ctx) }

// CreateTemplate keeps a copy of a route, named, to make routes from. It starts with no rules.
func (u *Routes) CreateTemplate(ctx context.Context, sourceID, name string) (template domain.Route, err error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return template, domain.RuleError("A template needs a name")
	}
	existing, err := u.repo.Templates(ctx)
	if err != nil {
		return template, err
	}
	if slices.ContainsFunc(existing, func(t domain.Route) bool { return strings.EqualFold(t.Name, name) }) {
		return template, domain.RuleError("A template with this name exists")
	}
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		source, err := tx.ForUpdate(sourceID)
		if err != nil {
			return err
		}
		if source.Recurrence != nil {
			return domain.RuleError("A template is not made from a template")
		}
		if template.ID, err = tx.NewRouteID(); err != nil {
			return err
		}
		template = source.Copy(template.ID, u.timestamp())
		template.Name, template.TemplateID = name, ""
		template.Recurrence = domain.NewRecurrence()
		for i := range template.Destinations {
			if template.Destinations[i].ID, err = tx.NewStopID(); err != nil {
				return err
			}
		}
		u.settle(ctx, &template)
		template.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: "Template made from " + source.Name}}
		return tx.Insert(template)
	})
	return template, err
}

// SetRecurrence replaces the rules, exceptions and advance of a template; the days already made stay.
func (u *Routes) SetRecurrence(ctx context.Context, id string, in domain.Recurrence) (domain.Route, error) {
	if err := in.Validate(); err != nil {
		return domain.Route{}, err
	}
	return u.change(ctx, id, func(_ Tx, r *domain.Route) error {
		if r.Recurrence == nil {
			return domain.NotFoundError("Route template not found")
		}
		in.Generated = r.Recurrence.Generated
		r.Recurrence = &in
		return nil
	})
}

// RemoveTemplate deletes a template; the routes it made stay.
func (u *Routes) RemoveTemplate(ctx context.Context, id string) error {
	return u.repo.Atomic(ctx, func(tx Tx) error {
		r, err := tx.ForUpdate(id)
		if err != nil {
			return err
		}
		if r.Recurrence == nil {
			return domain.NotFoundError("Route template not found")
		}
		return tx.Delete(id)
	})
}

// makeDue makes the routes of one template that are due, inside a transaction.
func (u *Routes) makeDue(ctx context.Context, tx Tx, id string) (made []domain.Route, err error) {
	template, err := tx.ForUpdate(id)
	if err != nil {
		return nil, err
	}
	if template.Recurrence == nil {
		return nil, domain.NotFoundError("Route template not found")
	}
	today := u.today()
	due := template.Recurrence.Due(today)
	for _, date := range due {
		newID, err := tx.NewRouteID()
		if err != nil {
			return nil, err
		}
		next := template.Copy(newID, u.timestamp())
		next.Name, next.Date, next.Recurrence, next.TemplateID = template.Name, date, nil, template.ID
		for i := range next.Destinations {
			if next.Destinations[i].ID, err = tx.NewStopID(); err != nil {
				return nil, err
			}
		}
		u.settle(ctx, &next)
		next.Events = []domain.Event{{At: u.timestamp(), Kind: "route", Text: "Made from template " + template.Name}}
		if err := tx.Insert(next); err != nil {
			return nil, err
		}
		made = append(made, next)
	}
	template.Recurrence.Made(today, due...)
	return made, tx.Save(template)
}

// MakeFromTemplate makes now the routes of a template that its schedule has due.
func (u *Routes) MakeFromTemplate(ctx context.Context, id string) (made []domain.Route, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		made, err = u.makeDue(ctx, tx, id)
		return err
	})
	return made, err
}

// MakeScheduled makes the routes that every template has due, and says how many it made.
func (u *Routes) MakeScheduled(ctx context.Context) (count int, err error) {
	templates, err := u.repo.Templates(ctx)
	if err != nil {
		return 0, err
	}
	for _, t := range templates {
		if len(t.Recurrence.Due(u.today())) == 0 {
			continue
		}
		made, err := u.MakeFromTemplate(ctx, t.ID)
		if err != nil {
			return count, err
		}
		count += len(made)
	}
	return count, nil
}

// followTemplate gives the routes made from a template, that are still to be driven, what the template has now.
func (u *Routes) followTemplate(ctx context.Context, tx Tx, template domain.Route) error {
	routes, err := tx.MadeFrom(template.ID)
	if err != nil {
		return err
	}
	for _, r := range routes {
		if !r.Follows(u.today()) {
			continue
		}
		ids := make([]int64, len(template.Destinations))
		for i := range ids {
			if ids[i], err = tx.NewStopID(); err != nil {
				return err
			}
		}
		r.TakeFrom(template, ids)
		u.settle(ctx, &r)
		r.Events = append(r.Events, domain.Event{At: u.timestamp(), Kind: "route", Text: "Updated from template " + template.Name})
		if err := tx.Save(r); err != nil {
			return err
		}
	}
	return nil
}
