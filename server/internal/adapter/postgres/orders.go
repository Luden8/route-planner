package postgres

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"

	"routeplanner/internal/domain"
)

// orderDoc is a contact with what an order adds. The fields of the contact stay at the top
// level, so that both are written the same way.
type orderDoc struct {
	contactDoc
	ScheduledFor string `json:"scheduledFor,omitempty"`
	Canceled     bool   `json:"canceled,omitempty"`
	CreatedAt    string `json:"createdAt,omitempty"`
}

func orderToDoc(o domain.Order) orderDoc {
	return orderDoc{contactToDoc(o.Contact), o.ScheduledFor, o.Canceled, o.CreatedAt}
}

func (d orderDoc) toDomain() domain.Order {
	return domain.Order{Contact: d.contactDoc.toDomain(), ScheduledFor: d.ScheduledFor, Canceled: d.Canceled, CreatedAt: d.CreatedAt}
}

func (p *Repository) Orders(ctx context.Context) ([]domain.Order, error) {
	rows, err := p.pool.Query(ctx, `SELECT doc FROM orders ORDER BY id`)
	if err != nil {
		return nil, err
	}
	docs, err := pgx.CollectRows(rows, pgx.RowTo[orderDoc])
	if err != nil {
		return nil, err
	}
	orders := make([]domain.Order, len(docs))
	for i, d := range docs {
		orders[i] = d.toDomain()
	}
	return orders, nil
}

func (t tx) NewOrderID() (id int64, err error) {
	return id, t.tx.QueryRow(t.ctx, `SELECT nextval('order_ids')`).Scan(&id)
}

func (t tx) AddOrder(o domain.Order) error {
	_, err := t.tx.Exec(t.ctx, `INSERT INTO orders (id, doc) VALUES ($1, $2)`, o.ID, orderToDoc(o))
	return err
}

func (t tx) OrderForUpdate(id int64) (domain.Order, error) {
	var d orderDoc
	err := t.tx.QueryRow(t.ctx, `SELECT doc FROM orders WHERE id = $1 FOR UPDATE`, id).Scan(&d)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.Order{}, domain.ErrNoOrder
	}
	return d.toDomain(), err
}

func (t tx) UpdateOrder(o domain.Order) error {
	done, err := t.tx.Exec(t.ctx, `UPDATE orders SET doc = $2 WHERE id = $1`, o.ID, orderToDoc(o))
	if err == nil && done.RowsAffected() == 0 {
		return domain.ErrNoOrder
	}
	return err
}

func (t tx) RemoveOrders(ids []int64) error {
	_, err := t.tx.Exec(t.ctx, `DELETE FROM orders WHERE id = ANY($1)`, ids)
	return err
}
