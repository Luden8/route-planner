// The address book.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
)

func value[T any](v *T, otherwise T) T {
	if v == nil {
		return otherwise
	}
	return *v
}

func contactIn(c NewContact) domain.Contact {
	// What is left out is what a new destination has.
	blank := domain.NewDestination(0, "", "", 0, 0)
	var windows []domain.TimeWindow
	if c.TimeWindows != nil {
		for _, w := range *c.TimeWindows {
			windows = append(windows, domain.TimeWindow(w))
		}
	}
	return domain.Contact{
		Alias: c.Alias, Address: c.Address, Lat: c.Lat, Lng: c.Lng,
		Group: value(c.Group, ""), FirstName: value(c.FirstName, ""), LastName: value(c.LastName, ""),
		Phone: value(c.Phone, ""), Email: value(c.Email, ""), ReferenceNo: value(c.ReferenceNo, ""),
		StopType:       string(value(c.StopType, StopType(blank.StopType))),
		ServiceSeconds: value(c.ServiceSeconds, blank.ServiceSeconds), Priority: value(c.Priority, blank.Priority),
		Pieces: number(c.Pieces), Weight: number(c.Weight), Cube: number(c.Cube), Revenue: number(c.Revenue),
		TimeWindows: windows, Custom: fieldsIn(c.Custom), Geofence: geofenceIn(c.Geofence),
	}
}

func geofenceIn(g *Geofence) *domain.Geofence {
	if g == nil {
		return nil
	}
	return &domain.Geofence{Name: g.Name, Shape: shapeIn(g.Shape), MinVisitSeconds: g.MinVisitSeconds}
}

func geofenceOut(g *domain.Geofence) *Geofence {
	if g == nil {
		return nil
	}
	return &Geofence{Name: g.Name, Shape: shapeOut(g.Shape), MinVisitSeconds: g.MinVisitSeconds}
}

func contactOut(c domain.Contact) Contact {
	windows := make([]TimeWindow, len(c.TimeWindows))
	for i, w := range c.TimeWindows {
		windows[i] = TimeWindow(w)
	}
	return Contact{
		Id: c.ID, Alias: c.Alias, Address: c.Address, Lat: c.Lat, Lng: c.Lng,
		Group: c.Group, FirstName: c.FirstName, LastName: c.LastName, Phone: c.Phone, Email: c.Email, ReferenceNo: c.ReferenceNo,
		StopType: StopType(c.StopType), ServiceSeconds: c.ServiceSeconds, Priority: c.Priority,
		Pieces: c.Pieces, Weight: c.Weight, Cube: c.Cube, Revenue: c.Revenue,
		TimeWindows: windows, Custom: fieldsOut(c.Custom), Geofence: geofenceOut(c.Geofence),
	}
}

func contactsOut(list []domain.Contact) []Contact {
	out := make([]Contact, len(list))
	for i, c := range list {
		out[i] = contactOut(c)
	}
	return out
}

func (h handler) ListContacts(w http.ResponseWriter, r *http.Request) {
	list, err := h.routes.Contacts(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, contactsOut(list))
}

func (h handler) AddContacts(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[AddContactsJSONBody](w, r)
	if !ok {
		return
	}
	list := make([]domain.Contact, len(body.Contacts))
	for i, c := range body.Contacts {
		list[i] = contactIn(c)
	}
	added, err := h.routes.AddContacts(r.Context(), list)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, contactsOut(added))
}

func (h handler) EditContact(w http.ResponseWriter, r *http.Request, id int64) {
	body, ok := decode[NewContact](w, r)
	if !ok {
		return
	}
	c := contactIn(body)
	c.ID = id
	c, err := h.routes.EditContact(r.Context(), c)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, contactOut(c))
}

func (h handler) RemoveContacts(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[RemoveContactsJSONBody](w, r)
	if !ok {
		return
	}
	if err := h.routes.RemoveContacts(r.Context(), body.Ids); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
