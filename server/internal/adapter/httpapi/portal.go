package httpapi

import (
	"net/http"
	"time"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func trackingPageOut(t domain.TrackingPage) TrackingPageSettings {
	fields := t.OrderFields
	if fields == nil {
		fields = []string{}
	}
	return TrackingPageSettings{
		LogoUrl: t.LogoURL, BaseUrl: t.BaseURL, HideDriverName: t.HideDriverName, Phone: t.Phone, HideAddress: t.HideAddress, EtaPadding: t.ETAPadding,
		ExpireHours: t.ExpireHours, HideAddressHours: t.HideAddressHours, DriverWithin: t.DriverWithin, EtaSource: TrackingPageSettingsEtaSource(t.Source()),
		OrderTitle: t.OrderTitle, OrderFields: fields, Gallery: TrackingPageSettingsGallery(t.GalleryMode()), ShowNotes: t.ShowNotes,
	}
}

func (h handler) SetTrackingPage(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[TrackingPageSettings](w, r); ok {
		d, err := h.routes.SetTrackingPage(r.Context(), domain.TrackingPage{
			LogoURL: body.LogoUrl, BaseURL: body.BaseUrl, HideDriverName: body.HideDriverName, Phone: body.Phone, HideAddress: body.HideAddress, ETAPadding: body.EtaPadding,
			ExpireHours: body.ExpireHours, HideAddressHours: body.HideAddressHours, DriverWithin: body.DriverWithin, ETASource: string(body.EtaSource),
			OrderTitle: body.OrderTitle, OrderFields: body.OrderFields, Gallery: string(body.Gallery), ShowNotes: body.ShowNotes,
		})
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) GetTracked(w http.ResponseWriter, r *http.Request, number string) {
	t, err := h.routes.Tracked(r.Context(), number)
	if err != nil {
		fail(w, err)
		return
	}
	info := make([]TrackedField, len(t.Info))
	for i, f := range t.Info {
		info[i] = TrackedField{Name: f.Name, Value: f.Value}
	}
	out := TrackedOrder{
		Number: t.Number, Status: TrackedOrderStatus(t.Status), Date: t.Date, Logo: t.Logo, Driver: t.Driver, Phone: t.Phone, Address: t.Address,
		Lat: t.Lat, Lng: t.Lng, From: t.From, To: t.To, VisitedAt: t.VisitedAt, Title: t.Title, Info: info,
		Photos: orEmpty(t.Photos), Notes: orEmpty(t.Notes), Expired: t.Expired,
	}
	if p := t.Position; p != nil {
		out.DriverLat, out.DriverLng = &p.Lat, &p.Lng
		if !p.Received.IsZero() {
			at := p.Received.Format(time.RFC3339)
			out.DriverAt = &at
		}
	}
	// A number is a key to somebody's address: nothing of it is kept.
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, out)
}

func (h handler) GetTrackedPhoto(w http.ResponseWriter, r *http.Request, number string, proofID ProofId) {
	picture, err := h.routes.TrackedPhoto(r.Context(), number, proofID)
	writePicture(w, picture, err)
}

func orEmpty[T any](list []T) []T {
	if list == nil {
		return []T{}
	}
	return list
}

func surveySettingsOut(s domain.Survey) SurveySettings {
	return SurveySettings{Question: s.Question, LogoUrl: s.LogoURL, Color: s.Color}
}

func surveyPageOut(p usecase.SurveyPage) SurveyPage {
	out := SurveyPage{Number: p.Number, Question: p.Question, Logo: p.Logo, Color: p.Color, Available: p.Available}
	if p.Rating != nil {
		out.Score, out.Comment = p.Rating.Score, p.Rating.Comment
	}
	return out
}

func (h handler) SetSurvey(w http.ResponseWriter, r *http.Request) {
	if body, ok := decode[SurveySettings](w, r); ok {
		d, err := h.routes.SetSurvey(r.Context(), domain.Survey{Question: body.Question, LogoURL: body.LogoUrl, Color: body.Color})
		respondDirectory(w, http.StatusOK, d, err)
	}
}

func (h handler) GetRatingPage(w http.ResponseWriter, r *http.Request, number string) {
	page, err := h.routes.RatingPage(r.Context(), number)
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, http.StatusOK, surveyPageOut(page))
}

func (h handler) RateOrder(w http.ResponseWriter, r *http.Request, number string) {
	if body, ok := decode[RatingInput](w, r); ok {
		page, err := h.routes.Rate(r.Context(), number, body.Score, body.Comment)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, surveyPageOut(page))
	}
}

func (h handler) GetRatings(w http.ResponseWriter, r *http.Request, params GetRatingsParams) {
	found, err := h.routes.Ratings(r.Context(), string(params.From), string(params.To))
	if err != nil {
		fail(w, err)
		return
	}
	out := make([]RatingRecord, len(found))
	for i, x := range found {
		out[i] = RatingRecord{RouteId: x.RouteID, RouteName: x.RouteName, Driver: nullableOf(x.Driver), Date: x.Date, StopId: x.StopID, Alias: x.Alias, Customer: x.Customer, Number: x.Number, Score: x.Score, Comment: x.Comment, At: x.At}
	}
	writeJSON(w, http.StatusOK, out)
}
