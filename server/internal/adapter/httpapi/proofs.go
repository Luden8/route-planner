// Photos and signatures: taken on the phone, looked at in the office.
package httpapi

import (
	"net/http"
	"strconv"

	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func proofsOut(proofs []domain.Proof) []Proof {
	out := make([]Proof, len(proofs))
	for i, p := range proofs {
		out[i] = Proof{Id: p.ID, Kind: ProofKind(p.Kind), By: p.By, Key: p.Key, At: p.At}
	}
	return out
}

func (h handler) DriverProof(w http.ResponseWriter, r *http.Request, id RouteId, stopID StopId) {
	if body, ok := decode[NewProof](w, r); ok {
		var by string
		if body.By != nil {
			by = *body.By
		}
		route, err := h.routes.DriverProof(r.Context(), userOf(r.Context()).Driver, id, stopID, usecase.NewProof{
			Kind: string(body.Kind), By: by, Key: body.Key, Data: body.Data,
		})
		respond(w, http.StatusCreated, route, err)
	}
}

func writePicture(w http.ResponseWriter, picture domain.Picture, err error) {
	if err != nil {
		fail(w, err)
		return
	}
	w.Header().Set("Content-Type", picture.Type)
	w.Header().Set("Content-Length", strconv.Itoa(len(picture.Data)))
	// The id of a picture is never used again, so it may be kept; only by this browser.
	w.Header().Set("Cache-Control", "private, max-age=86400")
	_, _ = w.Write(picture.Data)
}

func (h handler) GetPicture(w http.ResponseWriter, r *http.Request, id RouteId, proofID ProofId) {
	picture, err := h.routes.Picture(r.Context(), id, proofID)
	writePicture(w, picture, err)
}

func (h handler) DriverPicture(w http.ResponseWriter, r *http.Request, id RouteId, proofID ProofId) {
	picture, err := h.routes.DriverPicture(r.Context(), userOf(r.Context()).Driver, id, proofID)
	writePicture(w, picture, err)
}

func (h handler) RemoveProof(w http.ResponseWriter, r *http.Request, id RouteId, proofID ProofId) {
	route, err := h.routes.RemoveProof(r.Context(), id, proofID)
	respond(w, http.StatusOK, route, err)
}
