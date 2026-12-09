package postgres

import (
	"context"

	"github.com/jackc/pgx/v5"

	"routeplanner/internal/domain"
)

type contactDoc struct {
	ID             int64       `json:"id"`
	Alias          string      `json:"alias"`
	Address        string      `json:"address"`
	Lat            float64     `json:"lat"`
	Lng            float64     `json:"lng"`
	Group          string      `json:"group,omitempty"`
	FirstName      string      `json:"firstName,omitempty"`
	LastName       string      `json:"lastName,omitempty"`
	Phone          string      `json:"phone,omitempty"`
	Email          string      `json:"email,omitempty"`
	ReferenceNo    string      `json:"referenceNo,omitempty"`
	StopType       string      `json:"stopType"`
	ServiceSeconds int         `json:"serviceSeconds"`
	Priority       int         `json:"priority"`
	Pieces         float64     `json:"pieces,omitempty"`
	Weight         float64     `json:"weight,omitempty"`
	Cube           float64     `json:"cube,omitempty"`
	Revenue        float64     `json:"revenue,omitempty"`
	TimeWindows    []windowDoc `json:"timeWindows,omitempty"`
	Custom         []fieldDoc  `json:"custom,omitempty"`
}

func contactToDoc(c domain.Contact) contactDoc {
	return contactDoc{
		ID: c.ID, Alias: c.Alias, Address: c.Address, Lat: c.Lat, Lng: c.Lng,
		Group: c.Group, FirstName: c.FirstName, LastName: c.LastName, Phone: c.Phone, Email: c.Email, ReferenceNo: c.ReferenceNo,
		StopType: c.StopType, ServiceSeconds: c.ServiceSeconds, Priority: c.Priority,
		Pieces: c.Pieces, Weight: c.Weight, Cube: c.Cube, Revenue: c.Revenue,
		TimeWindows: each(c.TimeWindows, func(w domain.TimeWindow) windowDoc { return windowDoc(w) }),
		Custom:      each(c.Custom, func(f domain.Field) fieldDoc { return fieldDoc(f) }),
	}
}

func (d contactDoc) toDomain() domain.Contact {
	return domain.Contact{
		ID: d.ID, Alias: d.Alias, Address: d.Address, Lat: d.Lat, Lng: d.Lng,
		Group: d.Group, FirstName: d.FirstName, LastName: d.LastName, Phone: d.Phone, Email: d.Email, ReferenceNo: d.ReferenceNo,
		StopType: d.StopType, ServiceSeconds: d.ServiceSeconds, Priority: d.Priority,
		Pieces: d.Pieces, Weight: d.Weight, Cube: d.Cube, Revenue: d.Revenue,
		TimeWindows: append([]domain.TimeWindow{}, each(d.TimeWindows, func(w windowDoc) domain.TimeWindow { return domain.TimeWindow(w) })...),
		Custom:      append([]domain.Field{}, each(d.Custom, func(f fieldDoc) domain.Field { return domain.Field(f) })...),
	}
}

func (p *Repository) Contacts(ctx context.Context) ([]domain.Contact, error) {
	rows, err := p.pool.Query(ctx, `SELECT doc FROM contacts ORDER BY id`)
	if err != nil {
		return nil, err
	}
	docs, err := pgx.CollectRows(rows, pgx.RowTo[contactDoc])
	if err != nil {
		return nil, err
	}
	contacts := make([]domain.Contact, len(docs))
	for i, d := range docs {
		contacts[i] = d.toDomain()
	}
	return contacts, nil
}

func (t tx) NewContactID() (id int64, err error) {
	return id, t.tx.QueryRow(t.ctx, `SELECT nextval('contact_ids')`).Scan(&id)
}

func (t tx) AddContact(c domain.Contact) error {
	_, err := t.tx.Exec(t.ctx, `INSERT INTO contacts (id, doc) VALUES ($1, $2)`, c.ID, contactToDoc(c))
	return err
}

func (t tx) UpdateContact(c domain.Contact) error {
	done, err := t.tx.Exec(t.ctx, `UPDATE contacts SET doc = $2 WHERE id = $1`, c.ID, contactToDoc(c))
	if err == nil && done.RowsAffected() == 0 {
		return domain.ErrNoContact
	}
	return err
}

func (t tx) RemoveContacts(ids []int64) error {
	_, err := t.tx.Exec(t.ctx, `DELETE FROM contacts WHERE id = ANY($1)`, ids)
	return err
}
