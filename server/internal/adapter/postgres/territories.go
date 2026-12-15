package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"

	"routeplanner/internal/domain"
)

type pointDoc struct {
	Lat float64 `json:"lat"`
	Lng float64 `json:"lng"`
}

type territoryDoc struct {
	ID     int64      `json:"id"`
	Name   string     `json:"name"`
	Color  string     `json:"color"`
	Kind   string     `json:"kind"`
	Points []pointDoc `json:"points"`
	Radius float64    `json:"radius,omitempty"`
	Avoid  bool       `json:"avoid,omitempty"`
}

func territoryToDoc(t domain.Territory) territoryDoc {
	return territoryDoc{
		ID: t.ID, Name: t.Name, Color: t.Color, Kind: t.Shape.Kind, Radius: t.Shape.Radius, Avoid: t.Avoid,
		Points: each(t.Shape.Points, func(p domain.Point) pointDoc { return pointDoc(p) }),
	}
}

func (d territoryDoc) toDomain() domain.Territory {
	return domain.Territory{
		ID: d.ID, Name: d.Name, Color: d.Color, Avoid: d.Avoid,
		Shape: domain.Shape{Kind: d.Kind, Radius: d.Radius, Points: append([]domain.Point{}, each(d.Points, func(p pointDoc) domain.Point { return domain.Point(p) })...)},
	}
}

func collectTerritories(rows pgx.Rows) ([]domain.Territory, error) {
	docs, err := pgx.CollectRows(rows, pgx.RowTo[territoryDoc])
	if err != nil {
		return nil, err
	}
	out := make([]domain.Territory, len(docs))
	for i, d := range docs {
		out[i] = d.toDomain()
	}
	return out, nil
}

func (p *Repository) Territories(ctx context.Context) ([]domain.Territory, error) {
	rows, err := p.pool.Query(ctx, `SELECT doc FROM territories ORDER BY id`)
	if err != nil {
		return nil, err
	}
	return collectTerritories(rows)
}

func (t tx) Territories() ([]domain.Territory, error) {
	rows, err := t.tx.Query(t.ctx, `SELECT doc FROM territories ORDER BY id`)
	if err != nil {
		return nil, err
	}
	return collectTerritories(rows)
}

func (t tx) NewTerritoryID() (id int64, err error) {
	return id, t.tx.QueryRow(t.ctx, `SELECT nextval('territory_ids')`).Scan(&id)
}

// sameName turns the refusal of the unique index into the rule it keeps.
func sameName(err error) error {
	var pg *pgconn.PgError
	if errors.As(err, &pg) && pg.Code == "23505" {
		return domain.RuleError("There is already a territory with that name")
	}
	return err
}

func (t tx) AddTerritory(v domain.Territory) error {
	_, err := t.tx.Exec(t.ctx, `INSERT INTO territories (id, doc) VALUES ($1, $2)`, v.ID, territoryToDoc(v))
	return sameName(err)
}

func (t tx) UpdateTerritory(v domain.Territory) error {
	done, err := t.tx.Exec(t.ctx, `UPDATE territories SET doc = $2 WHERE id = $1`, v.ID, territoryToDoc(v))
	if err == nil && done.RowsAffected() == 0 {
		return domain.ErrNoTerritory
	}
	return sameName(err)
}

func (t tx) RemoveTerritories(ids []int64) error {
	_, err := t.tx.Exec(t.ctx, `DELETE FROM territories WHERE id = ANY($1)`, ids)
	return err
}
