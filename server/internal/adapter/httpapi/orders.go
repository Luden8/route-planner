// Orders.
package httpapi

import (
	"net/http"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func orderIn(o NewOrder) domain.Order {
	return domain.Order{Contact: contactIn(o.Contact), ScheduledFor: value(o.ScheduledFor, "")}
}

func orderOut(v usecase.OrderView) Order {
	return Order{
		Id: v.ID, Contact: contactOut(v.Contact), ScheduledFor: v.ScheduledFor, Canceled: v.Canceled, CreatedAt: v.CreatedAt,
		Status: OrderStatus(v.Status), RouteId: v.RouteID, RouteName: v.RouteName, Routes: v.Routes,
	}
}

func ordersOut(list []usecase.OrderView) []Order {
	out := make([]Order, len(list))
	for i, v := range list {
		out[i] = orderOut(v)
	}
	return out
}

func (h handler) ListOrders(w http.ResponseWriter, r *http.Request) {
	list, err := h.routes.Orders(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ordersOut(list))
}

func (h handler) AddOrders(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[AddOrdersJSONBody](w, r)
	if !ok {
		return
	}
	list := make([]domain.Order, len(body.Orders))
	for i, o := range body.Orders {
		list[i] = orderIn(o)
	}
	added, err := h.routes.AddOrders(r.Context(), list)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, ordersOut(added))
}

func (h handler) EditOrder(w http.ResponseWriter, r *http.Request, id int64) {
	body, ok := decode[NewOrder](w, r)
	if !ok {
		return
	}
	o := orderIn(body)
	o.ID = id
	v, err := h.routes.EditOrder(r.Context(), o)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, orderOut(v))
}

func (h handler) RemoveOrders(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[RemoveOrdersJSONBody](w, r)
	if !ok {
		return
	}
	if err := h.routes.RemoveOrders(r.Context(), body.Ids); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h handler) ChangeOrders(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[ChangeOrdersJSONBody](w, r)
	if !ok {
		return
	}
	list, err := h.routes.ChangeOrders(r.Context(), usecase.OrderAction(body.Action), body.Ids, value(body.ScheduledFor, ""))
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, ordersOut(list))
}
