// Keeping the lists of drivers, vehicles and the rest.
package usecase

import (
	"context"
	"fmt"

	"routeplanner/internal/domain"
)

func (u *Routes) Directory(ctx context.Context) (domain.Directory, error) {
	return u.repo.Directory(ctx)
}

func (u *Routes) changeDirectory(ctx context.Context, fn func(*domain.Directory) error) (out domain.Directory, err error) {
	err = u.repo.Atomic(ctx, func(tx Tx) error {
		if out, err = tx.DirectoryForUpdate(); err != nil {
			return err
		}
		if err := fn(&out); err != nil {
			return err
		}
		return tx.SaveDirectory(out)
	})
	return out, err
}

func (u *Routes) AddEntry(ctx context.Context, kind string, entry domain.Vehicle) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.Add(kind, entry) })
}

func (u *Routes) AddServiceRule(ctx context.Context, s domain.ServiceRule) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.AddServiceRule(s) })
}

func (u *Routes) SaveServiceRule(ctx context.Context, name string, s domain.ServiceRule) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SaveServiceRule(name, s) })
}

func (u *Routes) RemoveServiceRule(ctx context.Context, name string) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.RemoveServiceRule(name) })
}

func (u *Routes) AddProfile(ctx context.Context, p domain.Profile) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.AddProfile(p) })
}

func (u *Routes) SaveProfile(ctx context.Context, name string, p domain.Profile) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SaveProfile(name, p) })
}

func (u *Routes) SetDefaultProfile(ctx context.Context, name string) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetDefaultProfile(name) })
}

func (u *Routes) RemoveProfile(ctx context.Context, name string) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.RemoveProfile(name) })
}

func (u *Routes) SetSkills(ctx context.Context, kind, name string, skills []string) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetSkills(kind, name, skills) })
}

func (u *Routes) SetCapacity(ctx context.Context, entry domain.Vehicle) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetCapacity(entry) })
}

func (u *Routes) SetDepot(ctx context.Context, depot domain.Depot) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetDepot(depot) })
}

// SetAlerts chooses whether drivers are told about visits out of sequence, and from which adherence down.
func (u *Routes) SetAlerts(ctx context.Context, voice bool, adherence int) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error { return d.SetAlerts(voice, adherence) })
}

func (u *Routes) ClearDepot(ctx context.Context) (domain.Directory, error) {
	return u.changeDirectory(ctx, func(d *domain.Directory) error {
		d.Depot = nil
		return nil
	})
}

// start is where a new route begins: the depot of the team, or the one the application
// came with while none was chosen.
func (u *Routes) start(d domain.Directory) domain.Destination {
	if d.Depot == nil {
		return u.depot
	}
	depot := domain.NewDestination(0, "Start", d.Depot.Address, d.Depot.Lat, d.Depot.Lng)
	depot.IsDepot = true
	return depot
}

// RemoveEntry keeps a name that an unfinished route is assigned to.
func (u *Routes) RemoveEntry(ctx context.Context, kind, name string) (domain.Directory, error) {
	routes, err := u.repo.List(ctx)
	if err != nil {
		return domain.Directory{}, err
	}
	used := 0
	for _, r := range routes {
		if r.Status != domain.Completed && r.Uses(kind, name) {
			used++
		}
	}
	return u.changeDirectory(ctx, func(d *domain.Directory) error {
		if used > 0 {
			return domain.RuleError(fmt.Sprintf("Assigned to %d unfinished routes", used))
		}
		return d.Remove(kind, name)
	})
}

// SeedDirectory fills the lists of a storage that has none yet.
func (u *Routes) SeedDirectory(ctx context.Context, directory domain.Directory) error {
	_, err := u.changeDirectory(ctx, func(d *domain.Directory) error {
		if len(d.Drivers)+len(d.Vehicles)+len(d.Facilities)+len(d.Contracts)+len(d.Customers)+len(d.Crews) == 0 {
			depot := d.Depot
			*d = directory
			d.Depot = depot
		}
		return nil
	})
	return err
}
