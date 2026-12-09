package domain

import "strings"

// ErrNoContact is a contact that is not in the address book.
const ErrNoContact = NotFoundError("Contact not found")

// Contact is a saved client. A destination made from one is a copy: changing the contact
// afterwards leaves the routes alone.
type Contact struct {
	ID                                  int64
	Alias, Address                      string
	Lat, Lng                            float64
	Group, FirstName, LastName          string
	Phone, Email, ReferenceNo, StopType string
	ServiceSeconds, Priority            int
	Pieces, Weight, Cube, Revenue       float64
	TimeWindows                         []TimeWindow
	Custom                              []Field
}

// Checked gives the contact as it is kept, or what is wrong with it.
func (c Contact) Checked() (Contact, error) {
	for _, text := range []*string{&c.Alias, &c.Address, &c.Group, &c.FirstName, &c.LastName, &c.Phone, &c.Email, &c.ReferenceNo} {
		*text = strings.TrimSpace(*text)
	}
	if c.Address == "" {
		return c, RuleError("A contact needs an address")
	}
	if c.Alias == "" {
		c.Alias = c.Address
	}
	if err := checkWindows(c.TimeWindows); err != nil {
		return c, err
	}
	custom, err := mergeFields(nil, c.Custom)
	c.Custom = custom
	c.TimeWindows = append([]TimeWindow{}, c.TimeWindows...)
	return c, err
}
