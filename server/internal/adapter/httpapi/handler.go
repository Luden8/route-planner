// Package httpapi is the delivery layer: requests are checked against the contract,
// turned into use case calls, and their results and errors turned into responses.
package httpapi

import (
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"path"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	validator "github.com/oapi-codegen/nethttp-middleware"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

const basePath = "/api/v1"

type handler struct {
	routes      *usecase.Routes
	accounts    *usecase.Accounts
	behindProxy bool
}

// Config is how the handler is reached.
type Config struct {
	// Web is the directory of the built interface; empty serves the API only.
	Web string
	// BehindProxy says that everyone comes through a proxy of ours that speaks HTTPS to them
	// and puts their address at the end of X-Forwarded-For. Only then is that header believed.
	BehindProxy bool
}

var _ ServerInterface = handler{}

// NewHandler serves the API under /api/v1 and the built interface, if there is one.
func NewHandler(routes *usecase.Routes, accounts *usecase.Accounts, config Config) (http.Handler, error) {
	spec, err := GetSpec()
	if err != nil {
		return nil, err
	}
	h := handler{routes, accounts, config.BehindProxy}
	router := chi.NewRouter()
	router.Use(middleware.Recoverer, middleware.Compress(5), secureHeaders)
	if config.Web != "" {
		router.NotFound(static(config.Web))
	}
	router.Group(func(api chi.Router) {
		api.Use(
			middleware.RequestSize(4<<20), // a plan carries hundreds of destinations
			validator.OapiRequestValidatorWithOptions(spec, &validator.Options{
				SilenceServersWarning: true,
				ErrorHandler: func(w http.ResponseWriter, message string, status int) {
					first, _, _ := strings.Cut(message, "\n")
					writeJSON(w, status, Error{Error: first})
				},
			}),
		)
		HandlerWithOptions(h, ChiServerOptions{BaseURL: basePath, BaseRouter: api, Middlewares: []MiddlewareFunc{h.guard}})
	})
	// Sessions are cookies: changes sent by other sites are refused.
	return http.NewCrossOriginProtection().Handler(router), nil
}

func secureHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "same-origin")
		next.ServeHTTP(w, r)
	})
}

// static serves the files of the built interface; directories are not listed.
func static(dir string) http.HandlerFunc {
	files := http.Dir(dir)
	server := http.FileServer(files)
	return func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			file, err := files.Open(path.Clean(r.URL.Path))
			if err != nil {
				http.NotFound(w, r)
				return
			}
			info, err := file.Stat()
			file.Close()
			if err != nil || info.IsDir() {
				http.NotFound(w, r)
				return
			}
		}
		server.ServeHTTP(w, r)
	}
}

func writeJSON(w http.ResponseWriter, status int, body any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(body); err != nil {
		slog.Warn("write response", "error", err)
	}
}

func fail(w http.ResponseWriter, err error) {
	var rule domain.RuleError
	var missing domain.NotFoundError
	var down domain.UnavailableError
	switch {
	case errors.As(err, &rule):
		writeJSON(w, http.StatusConflict, Error{Error: rule.Error()})
	case errors.As(err, &missing):
		writeJSON(w, http.StatusNotFound, Error{Error: missing.Error()})
	case errors.As(err, &down):
		writeJSON(w, http.StatusServiceUnavailable, Error{Error: down.Error()})
	default:
		slog.Error("request failed", "error", err)
		writeJSON(w, http.StatusInternalServerError, Error{Error: "Internal error"})
	}
}

func decode[T any](w http.ResponseWriter, r *http.Request) (body T, ok bool) {
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeJSON(w, http.StatusBadRequest, Error{Error: "Invalid JSON"})
		return body, false
	}
	return body, true
}

func respond(w http.ResponseWriter, status int, route domain.Route, err error) {
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, status, routeOut(route))
}

func (h handler) ListRoutes(w http.ResponseWriter, r *http.Request) {
	list, err := h.routes.List(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, routesOut(list))
}

func (h handler) CreateRoute(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[NewRoute](w, r); ok {
		route, err := h.routes.Create(r.Context(), usecase.NewRoute{
			Name: body.Name, Date: body.Date, StartMinutes: body.StartMinutes,
			Stops: arrivalsIn(body.Stops), KeepOrder: body.KeepOrder != nil && *body.KeepOrder, Profile: text(body.Profile),
		})
		respond(w, http.StatusCreated, route, err)
	}
}

func (h handler) BulkRoutes(w http.ResponseWriter, r *http.Request) {
	body, ok := decode[BulkRequest](w, r)
	if !ok {
		return
	}
	var edit domain.Edit
	if body.Patch != nil {
		edit = editIn(*body.Patch)
	} else if body.Action == "update" {
		writeJSON(w, http.StatusBadRequest, Error{Error: "The update action needs a patch"})
		return
	}
	result, err := h.routes.Bulk(r.Context(), usecase.BulkAction(body.Action), body.Ids, edit)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, bulkOut(result))
}

func (h handler) GetRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.Get(r.Context(), id)
	respond(w, http.StatusOK, route, err)
}

func (h handler) UpdateRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[RoutePatch](w, r); ok {
		route, err := h.routes.Update(r.Context(), id, editIn(body))
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) DeleteRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	if err := h.routes.Delete(r.Context(), id); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h handler) GetSchedule(w http.ResponseWriter, r *http.Request, id RouteId) {
	s, err := h.routes.Schedule(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, Schedule{
		Arrivals: s.Arrivals, Departures: s.Departures, Waits: s.Waits, Service: s.Service, Late: s.Late,
		Breaks: s.Breaks, BreakMin: s.BreakMin,
		DistanceKm: s.DistanceKm, TravelMin: s.TravelMin, ServiceMin: s.ServiceMin, WaitMin: s.WaitMin, DurationMin: s.DurationMin,
	})
}

func (h handler) GetGeometry(w http.ResponseWriter, r *http.Request, id RouteId) {
	points, err := h.routes.Geometry(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, geometryOut(points))
}

func (h handler) DuplicateRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.Duplicate(r.Context(), id)
	respond(w, http.StatusCreated, route, err)
}

func (h handler) SendMessage(w http.ResponseWriter, r *http.Request, id RouteId) {
	body, ok := decode[SendMessageJSONBody](w, r)
	if !ok {
		return
	}
	route, err := h.routes.SendMessage(r.Context(), id, body.Text)
	respond(w, http.StatusCreated, route, err)
}

func (h handler) CreateTemplate(w http.ResponseWriter, r *http.Request, id RouteId) {
	body, ok := decode[CreateTemplateJSONBody](w, r)
	if !ok {
		return
	}
	route, err := h.routes.CreateTemplate(r.Context(), id, body.Name)
	respond(w, http.StatusCreated, route, err)
}

func (h handler) ListTemplates(w http.ResponseWriter, r *http.Request) {
	list, err := h.routes.Templates(r.Context())
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, routesOut(list))
}

func (h handler) RemoveTemplate(w http.ResponseWriter, r *http.Request, id RouteId) {
	if err := h.routes.RemoveTemplate(r.Context(), id); err != nil {
		fail(w, err)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h handler) SetRecurrence(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[RecurrenceInput](w, r); ok {
		route, err := h.routes.SetRecurrence(r.Context(), id, recurrenceIn(body))
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) MakeFromTemplate(w http.ResponseWriter, r *http.Request, id RouteId) {
	made, err := h.routes.MakeFromTemplate(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusCreated, routesOut(made))
}

func (h handler) DispatchRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.Dispatch(r.Context(), id)
	respond(w, http.StatusOK, route, err)
}

func (h handler) CancelDispatch(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.CancelDispatch(r.Context(), id)
	respond(w, http.StatusOK, route, err)
}

func (h handler) SetLock(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[SetLockJSONBody](w, r); ok {
		route, err := h.routes.SetLock(r.Context(), id, body.Locked)
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) SetStatus(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[SetStatusJSONBody](w, r); ok {
		route, err := h.routes.SetStatus(r.Context(), id, string(body.Status))
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) OptimizeRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	changed, err := h.routes.Optimize(r.Context(), id)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, routesOut(changed))
}

func (h handler) AddStop(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[NewStop](w, r); ok {
		stop := usecase.NewStop{Alias: body.Alias, Address: body.Address, Lat: body.Lat, Lng: body.Lng, After: body.After}
		if body.ContactId != nil {
			stop.ContactID = *body.ContactId
		}
		if body.OrderId != nil {
			stop.OrderID = *body.OrderId
		}
		if body.Details != nil {
			stop.Details = stopEditIn(*body.Details)
		}
		route, err := h.routes.AddStop(r.Context(), id, stop)
		respond(w, http.StatusCreated, route, err)
	}
}

func (h handler) UpdateStop(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	if body, ok := decode[StopPatch](w, r); ok {
		route, err := h.routes.EditStop(r.Context(), id, stopID, stopEditIn(body))
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) OrderStops(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[StopIds](w, r); ok {
		route, err := h.routes.OrderStops(r.Context(), id, body.StopIds)
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) RemoveStops(w http.ResponseWriter, r *http.Request, id RouteId) {
	if body, ok := decode[StopIds](w, r); ok {
		route, err := h.routes.RemoveStops(r.Context(), id, body.StopIds)
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) DuplicateStop(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	route, err := h.routes.DuplicateStop(r.Context(), id, stopID)
	respond(w, http.StatusCreated, route, err)
}

func (h handler) MakeStart(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	route, err := h.routes.MakeStart(r.Context(), id, stopID)
	respond(w, http.StatusOK, route, err)
}

func (h handler) ApplyServiceRules(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.ApplyServiceRules(r.Context(), id)
	respond(w, http.StatusOK, route, err)
}

func (h handler) ReverseEntireRoute(w http.ResponseWriter, r *http.Request, id RouteId) {
	route, err := h.routes.ReverseEntire(r.Context(), id)
	respond(w, http.StatusOK, route, err)
}

func (h handler) MoveStop(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	body, ok := decode[MoveStopJSONBody](w, r)
	if !ok {
		return
	}
	changed, err := h.routes.MoveStop(r.Context(), id, stopID, body.RouteId, body.After)
	if err != nil {
		fail(w, err)
		return
	}
	writeJSON(w, http.StatusOK, routesOut(changed))
}

func (h handler) SetVisitStatus(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	if body, ok := decode[SetVisitStatusJSONBody](w, r); ok {
		route, err := h.routes.SetVisitStatus(r.Context(), id, stopID, domain.Report{
			Status: string(body.Status), Arrived: clockIn(body.ArrivedAt), Departed: clockIn(body.DepartedAt),
		})
		respond(w, http.StatusOK, route, err)
	}
}

func (h handler) AddNote(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	if body, ok := decode[AddNoteJSONBody](w, r); ok {
		route, err := h.routes.AddNote(r.Context(), id, stopID, body.Text)
		respond(w, http.StatusCreated, route, err)
	}
}

func (h handler) RemoveNote(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId, noteID int64) {
	route, err := h.routes.RemoveNote(r.Context(), id, stopID, noteID)
	respond(w, http.StatusOK, route, err)
}
