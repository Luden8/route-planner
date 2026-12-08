// Who is on the road right now.
package usecase

import (
	"cmp"
	"context"
	"slices"
	"time"

	"routeplanner/internal/domain"
)

type Live struct {
	Route domain.Route
	// Position is nil for a driver nothing was heard from.
	Position *domain.Position
	// Age is how long ago the position came in; nil if there is none or it is not known.
	Age *time.Duration
}

// Live returns the routes being driven, by driver. Those left unfinished before yesterday
// are not: nobody is on them any more.
func (u *Routes) Live(ctx context.Context) ([]Live, error) {
	routes, err := u.repo.OnTheRoad(ctx, u.now().AddDate(0, 0, -1).Format(time.DateOnly))
	if err != nil {
		return nil, err
	}
	driver := func(r domain.Route) string {
		if r.Driver == nil {
			return ""
		}
		return *r.Driver
	}
	slices.SortFunc(routes, func(a, b domain.Route) int {
		return cmp.Or(cmp.Compare(driver(a), driver(b)), cmp.Compare(a.Name, b.Name), cmp.Compare(a.ID, b.ID))
	})
	ids := make([]string, len(routes))
	for i, r := range routes {
		ids[i] = r.ID
	}
	positions, err := u.repo.LastPositions(ctx, ids)
	if err != nil {
		return nil, err
	}
	live := make([]Live, len(routes))
	for i, r := range routes {
		live[i].Route = r
		position, heard := positions[r.ID]
		if !heard {
			continue
		}
		live[i].Position = &position
		if !position.Received.IsZero() {
			age := max(0, u.now().Sub(position.Received))
			live[i].Age = &age
		}
	}
	return live, nil
}
