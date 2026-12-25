// Package postgres keeps each route as one JSON document; a change locks its row.
package postgres

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

const schema = `
CREATE TABLE IF NOT EXISTS routes (id text PRIMARY KEY, doc jsonb NOT NULL);
CREATE SEQUENCE IF NOT EXISTS route_ids;
CREATE SEQUENCE IF NOT EXISTS stop_ids;
CREATE SEQUENCE IF NOT EXISTS picture_ids;
CREATE TABLE IF NOT EXISTS pictures (
	id bigint PRIMARY KEY, route_id text NOT NULL REFERENCES routes (id) ON DELETE CASCADE,
	type text NOT NULL, data bytea NOT NULL);
CREATE INDEX IF NOT EXISTS pictures_route ON pictures (route_id);
CREATE TABLE IF NOT EXISTS tracks (
	route_id text NOT NULL REFERENCES routes (id) ON DELETE CASCADE,
	second int NOT NULL, lat float8 NOT NULL, lng float8 NOT NULL, speed float8 NOT NULL);
CREATE INDEX IF NOT EXISTS tracks_route ON tracks (route_id, second);
-- Null for the positions kept before this was recorded.
ALTER TABLE tracks ADD COLUMN IF NOT EXISTS received timestamptz;
CREATE SEQUENCE IF NOT EXISTS contact_ids;
CREATE TABLE IF NOT EXISTS contacts (id bigint PRIMARY KEY, doc jsonb NOT NULL);
CREATE SEQUENCE IF NOT EXISTS order_ids;
CREATE TABLE IF NOT EXISTS orders (id bigint PRIMARY KEY, doc jsonb NOT NULL);
CREATE SEQUENCE IF NOT EXISTS territory_ids;
CREATE TABLE IF NOT EXISTS territories (id bigint PRIMARY KEY, doc jsonb NOT NULL);
-- What the use case checks, held here too against two at once.
CREATE UNIQUE INDEX IF NOT EXISTS territories_name ON territories (lower(doc->>'name'));
CREATE TABLE IF NOT EXISTS directory (one boolean PRIMARY KEY DEFAULT true CHECK (one), doc jsonb NOT NULL);
INSERT INTO directory (doc) VALUES ('{}') ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS users (
	login text PRIMARY KEY, role text NOT NULL, driver text NOT NULL, salt bytea NOT NULL, hash bytea NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
	hash bytea PRIMARY KEY, login text NOT NULL REFERENCES users (login) ON DELETE CASCADE, until timestamptz NOT NULL);`

type Repository struct{ pool *pgxpool.Pool }

var _ usecase.Repository = (*Repository)(nil)

func Open(ctx context.Context, url string) (*Repository, error) {
	pool, err := pgxpool.New(ctx, url)
	if err != nil {
		return nil, err
	}
	if _, err := pool.Exec(ctx, schema); err != nil {
		pool.Close()
		return nil, fmt.Errorf("schema: %w", err)
	}
	return &Repository{pool}, nil
}

func (p *Repository) Close() { p.pool.Close() }

func (p *Repository) List(ctx context.Context) ([]domain.Route, error) {
	return p.routes(ctx, `WHERE doc->'recurrence' IS NULL`)
}

func (p *Repository) Templates(ctx context.Context) ([]domain.Route, error) {
	return p.routes(ctx, `WHERE doc->'recurrence' IS NOT NULL`)
}

func (p *Repository) routes(ctx context.Context, where string) ([]domain.Route, error) {
	rows, err := p.pool.Query(ctx, `SELECT doc FROM routes `+where+` ORDER BY doc->>'createdAt' DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	docs, err := pgx.CollectRows(rows, pgx.RowTo[routeDoc])
	if err != nil {
		return nil, err
	}
	routes := make([]domain.Route, len(docs))
	for i, d := range docs {
		routes[i] = d.toDomain()
	}
	return routes, nil
}

func scan(row pgx.Row) (domain.Route, error) {
	var doc routeDoc
	if err := row.Scan(&doc); errors.Is(err, pgx.ErrNoRows) {
		return domain.Route{}, domain.ErrNoRoute
	} else if err != nil {
		return domain.Route{}, err
	}
	return doc.toDomain(), nil
}

func (p *Repository) Get(ctx context.Context, id string) (domain.Route, error) {
	return scan(p.pool.QueryRow(ctx, `SELECT doc FROM routes WHERE id = $1`, id))
}

func (p *Repository) Shared(ctx context.Context, token string) (domain.Route, error) {
	return scan(p.pool.QueryRow(ctx, `SELECT doc FROM routes WHERE doc->>'share' = $1`, token))
}

func (p *Repository) Tracked(ctx context.Context, number string) (domain.Route, error) {
	number = strings.TrimSpace(number)
	if number == "" {
		return domain.Route{}, domain.ErrNoTracked
	}
	r, err := scan(p.pool.QueryRow(ctx, `SELECT doc FROM routes WHERE doc->'recurrence' IS NULL AND EXISTS (
		SELECT 1 FROM jsonb_array_elements(doc->'destinations') d
		WHERE d->>'trackingNumber' <> '' AND lower(d->>'trackingNumber') = lower($1)
	) ORDER BY doc->>'date' DESC, id DESC LIMIT 1`, number))
	if errors.Is(err, domain.ErrNoRoute) {
		return domain.Route{}, domain.ErrNoTracked
	}
	return r, err
}

func (p *Repository) Track(ctx context.Context, id string) ([]domain.Fix, error) {
	rows, err := p.pool.Query(ctx, `SELECT second, lat, lng, speed FROM tracks WHERE route_id = $1 ORDER BY second`, id)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[domain.Fix])
}

func (p *Repository) AddTrack(ctx context.Context, id string, fixes []domain.Fix, received time.Time) error {
	_, err := p.pool.CopyFrom(ctx, pgx.Identifier{"tracks"}, []string{"route_id", "second", "lat", "lng", "speed", "received"},
		pgx.CopyFromSlice(len(fixes), func(i int) ([]any, error) {
			f := fixes[i]
			return []any{id, f.Second, f.Lat, f.Lng, f.SpeedKmh, received}, nil
		}))
	return err
}

func (p *Repository) OnTheRoad(ctx context.Context, since string) ([]domain.Route, error) {
	rows, err := p.pool.Query(ctx, `SELECT doc FROM routes WHERE doc->>'status' IN ($1, $2) AND doc->>'date' >= $3`,
		domain.Started, domain.Paused, since)
	if err != nil {
		return nil, err
	}
	docs, err := pgx.CollectRows(rows, pgx.RowTo[routeDoc])
	if err != nil {
		return nil, err
	}
	routes := make([]domain.Route, len(docs))
	for i, d := range docs {
		routes[i] = d.toDomain()
	}
	return routes, nil
}

func (p *Repository) LastPositions(ctx context.Context, ids []string) (map[string]domain.Position, error) {
	// One look into the index for each route, however long its track.
	rows, err := p.pool.Query(ctx, `
		SELECT i.id, t.second, t.lat, t.lng, t.speed, t.received
		FROM unnest($1::text[]) AS i (id)
		CROSS JOIN LATERAL (
			SELECT second, lat, lng, speed, received FROM tracks WHERE route_id = i.id
			ORDER BY second DESC LIMIT 1) AS t`, ids)
	if err != nil {
		return nil, err
	}
	positions := map[string]domain.Position{}
	var id string
	var position domain.Position
	var received *time.Time
	_, err = pgx.ForEachRow(rows, []any{&id, &position.Second, &position.Lat, &position.Lng, &position.SpeedKmh, &received}, func() error {
		position.Received = time.Time{}
		if received != nil {
			position.Received = *received
		}
		positions[id] = position
		return nil
	})
	return positions, err
}

func (p *Repository) Picture(ctx context.Context, routeID string, id int64) (picture domain.Picture, err error) {
	err = p.pool.QueryRow(ctx, `SELECT type, data FROM pictures WHERE id = $1 AND route_id = $2`, id, routeID).Scan(&picture.Type, &picture.Data)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Picture{}, domain.ErrNoProof
	}
	return picture, err
}

func scanDirectory(row pgx.Row) (domain.Directory, error) {
	var doc directoryDoc
	if err := row.Scan(&doc); err != nil {
		return domain.Directory{}, err
	}
	return doc.toDomain(), nil
}

func (p *Repository) Directory(ctx context.Context) (domain.Directory, error) {
	return scanDirectory(p.pool.QueryRow(ctx, `SELECT doc FROM directory`))
}

func (t tx) Directory() (domain.Directory, error) {
	return scanDirectory(t.tx.QueryRow(t.ctx, `SELECT doc FROM directory`))
}

func (t tx) DirectoryForUpdate() (domain.Directory, error) {
	return scanDirectory(t.tx.QueryRow(t.ctx, `SELECT doc FROM directory FOR UPDATE`))
}

func (t tx) SaveDirectory(d domain.Directory) error {
	return t.exec(`UPDATE directory SET doc = $1`, directoryToDoc(d))
}

func (p *Repository) Atomic(ctx context.Context, fn func(usecase.Tx) error) error {
	return pgx.BeginFunc(ctx, p.pool, func(t pgx.Tx) error { return fn(tx{ctx, t}) })
}

type tx struct {
	ctx context.Context
	tx  pgx.Tx
}

func (t tx) exec(sql string, args ...any) error {
	_, err := t.tx.Exec(t.ctx, sql, args...)
	return err
}

func (t tx) ForUpdate(id string) (domain.Route, error) {
	return scan(t.tx.QueryRow(t.ctx, `SELECT doc FROM routes WHERE id = $1 FOR UPDATE`, id))
}

func (t tx) MadeFrom(templateID string) ([]domain.Route, error) {
	rows, err := t.tx.Query(t.ctx, `SELECT doc FROM routes WHERE doc->>'templateId' = $1 ORDER BY id FOR UPDATE`, templateID)
	if err != nil {
		return nil, err
	}
	docs, err := pgx.CollectRows(rows, pgx.RowTo[routeDoc])
	if err != nil {
		return nil, err
	}
	routes := make([]domain.Route, len(docs))
	for i, d := range docs {
		routes[i] = d.toDomain()
	}
	return routes, nil
}

func (t tx) Insert(r domain.Route) error {
	return t.exec(`INSERT INTO routes (id, doc) VALUES ($1, $2)`, r.ID, toDoc(r))
}

func (t tx) Save(r domain.Route) error {
	return t.exec(`UPDATE routes SET doc = $2 WHERE id = $1`, r.ID, toDoc(r))
}

func (t tx) Delete(id string) error { return t.exec(`DELETE FROM routes WHERE id = $1`, id) }

func (t tx) next(sequence string) (n int64, err error) {
	err = t.tx.QueryRow(t.ctx, `SELECT nextval($1::text::regclass)`, sequence).Scan(&n)
	return n, err
}

func (t tx) NewRouteID() (string, error) {
	n, err := t.next("route_ids")
	return fmt.Sprintf("r%d", n), err
}

func (t tx) NewStopID() (int64, error)    { return t.next("stop_ids") }
func (t tx) NewPictureID() (int64, error) { return t.next("picture_ids") }

func (t tx) SavePicture(routeID string, id int64, picture domain.Picture) error {
	return t.exec(`INSERT INTO pictures (id, route_id, type, data) VALUES ($1, $2, $3, $4)`, id, routeID, picture.Type, picture.Data)
}

func (t tx) DeletePicture(id int64) error { return t.exec(`DELETE FROM pictures WHERE id = $1`, id) }

func (t tx) Empty() (empty bool, err error) {
	err = t.tx.QueryRow(t.ctx, `SELECT NOT EXISTS (SELECT 1 FROM routes)`).Scan(&empty)
	return empty, err
}

func (t tx) ReserveIDs(routes int, lastStop int64) error {
	return t.exec(`SELECT setval('route_ids', $1), setval('stop_ids', $2)`, max(1, routes), max(1, lastStop))
}
