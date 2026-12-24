// What a driver does on the road. Every action checks, inside the same transaction, that the
// route is theirs; one that is not looks like it does not exist.
package usecase

import (
	"context"
	"slices"

	"routeplanner/internal/domain"
)

type actorKey struct{}

// By names who is acting, for the history of what they change.
func By(ctx context.Context, name string) context.Context {
	return context.WithValue(ctx, actorKey{}, name)
}

func actor(ctx context.Context) string {
	name, _ := ctx.Value(actorKey{}).(string)
	return name
}

// DriverRoutes are what a driver has to do: sent to them for today or tomorrow, or begun
// earlier and not finished.
func (u *Routes) DriverRoutes(ctx context.Context, driver string) ([]domain.Route, error) {
	all, err := u.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	today := u.today()
	tomorrow := u.now().AddDate(0, 0, 1).Format("2006-01-02")
	mine := []domain.Route{}
	for _, r := range all {
		underway := r.Status == domain.Started || r.Status == domain.Paused
		if r.DrivenBy(driver) && (r.Date == today || r.Date == tomorrow || (r.Date < today && underway)) {
			mine = append(mine, r.ForDriver())
		}
	}
	slices.SortStableFunc(mine, func(a, b domain.Route) int {
		if a.Date != b.Date {
			if a.Date < b.Date {
				return -1
			}
			return 1
		}
		return a.StartMinutes - b.StartMinutes
	})
	return mine, nil
}

// Own is one route of the driver.
func (u *Routes) Own(ctx context.Context, driver, id string) (domain.Route, error) {
	r, err := u.repo.Get(ctx, id)
	if err != nil {
		return domain.Route{}, err
	}
	if !r.DrivenBy(driver) {
		return domain.Route{}, domain.ErrNoRoute
	}
	return r.ForDriver(), nil
}

func (u *Routes) asDriver(ctx context.Context, driver, id string, fn func(Tx, *domain.Route) error) (domain.Route, error) {
	r, err := u.change(ctx, id, func(tx Tx, r *domain.Route) error {
		if !r.DrivenBy(driver) {
			return domain.ErrNoRoute
		}
		return fn(tx, r)
	})
	if err != nil {
		return domain.Route{}, err
	}
	return r.ForDriver(), nil
}

func (u *Routes) DriverStatus(ctx context.Context, driver, id, status string) (domain.Route, error) {
	return u.asDriver(ctx, driver, id, func(_ Tx, r *domain.Route) error { return r.DriverStatus(status) })
}

func (u *Routes) DriverVisit(ctx context.Context, driver, id string, stopID int64, report domain.Report) (domain.Route, error) {
	return u.asDriver(ctx, driver, id, func(tx Tx, r *domain.Route) error {
		before := snapshot(*r)
		if err := r.SetVisitStatus(stopID, report); err != nil {
			return err
		}
		directory, err := tx.Directory()
		if err != nil {
			return err
		}
		r.CheckSequence(stopID, before, directory.Alerts, u.now(), actor(ctx))
		return nil
	})
}

// DriverNote adds a note once: a phone that lost the answer sends the same one again.
func (u *Routes) DriverNote(ctx context.Context, driver, id string, stopID int64, text string) (domain.Route, error) {
	return u.asDriver(ctx, driver, id, func(_ Tx, r *domain.Route) error {
		for _, d := range r.Destinations {
			if d.ID == stopID && len(d.Notes) > 0 && d.Notes[len(d.Notes)-1].Text == text {
				return nil
			}
		}
		return r.AddNote(stopID, text, u.timestamp())
	})
}

func (u *Routes) DriverTrack(ctx context.Context, driver, id string, fixes []domain.Fix) error {
	if _, err := u.Own(ctx, driver, id); err != nil {
		return err
	}
	if err := u.repo.AddTrack(ctx, id, fixes, u.now()); err != nil {
		return err
	}
	u.detectVisits(ctx, id)
	return nil
}
