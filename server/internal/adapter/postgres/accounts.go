package postgres

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

var _ usecase.AccountStore = (*Repository)(nil)

const userColumns = `SELECT login, role, driver, salt, hash FROM users`

func (p *Repository) Users(ctx context.Context) ([]domain.User, error) {
	rows, err := p.pool.Query(ctx, userColumns+` ORDER BY login`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[domain.User])
}

func (p *Repository) User(ctx context.Context, login string) (domain.User, error) {
	rows, err := p.pool.Query(ctx, userColumns+` WHERE login = $1`, login)
	if err != nil {
		return domain.User{}, err
	}
	u, err := pgx.CollectExactlyOneRow(rows, pgx.RowToStructByPos[domain.User])
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.User{}, domain.ErrNoUser
	}
	return u, err
}

func (p *Repository) exec(ctx context.Context, sql string, args ...any) error {
	_, err := p.pool.Exec(ctx, sql, args...)
	return err
}

func (p *Repository) SaveUser(ctx context.Context, u domain.User) error {
	return p.exec(ctx, `INSERT INTO users (login, role, driver, salt, hash) VALUES ($1, $2, $3, $4, $5)
		ON CONFLICT (login) DO UPDATE SET role = $2, driver = $3, salt = $4, hash = $5`, u.Login, u.Role, u.Driver, u.Salt, u.Hash)
}

func (p *Repository) DeleteUser(ctx context.Context, login string) error {
	return p.exec(ctx, `DELETE FROM users WHERE login = $1`, login)
}

func (p *Repository) SaveSession(ctx context.Context, hash []byte, login string, until time.Time) error {
	// The sessions that have run out go at the same time.
	if err := p.exec(ctx, `DELETE FROM sessions WHERE until < now()`); err != nil {
		return err
	}
	return p.exec(ctx, `INSERT INTO sessions (hash, login, until) VALUES ($1, $2, $3)`, hash, login, until)
}

func (p *Repository) Session(ctx context.Context, hash []byte, now time.Time) (login string, err error) {
	err = p.pool.QueryRow(ctx, `SELECT login FROM sessions WHERE hash = $1 AND until > $2`, hash, now).Scan(&login)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", domain.ErrNoUser
	}
	return login, err
}

func (p *Repository) EndSessions(ctx context.Context, login string) error {
	return p.exec(ctx, `DELETE FROM sessions WHERE login = $1`, login)
}

func (p *Repository) EndSession(ctx context.Context, hash []byte) error {
	return p.exec(ctx, `DELETE FROM sessions WHERE hash = $1`, hash)
}
