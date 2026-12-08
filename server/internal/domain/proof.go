// Proof of delivery: photos of what was left and the signature of who took it. Taken while a
// route is being driven, so a lock does not forbid it.
package domain

import (
	"bytes"
	"slices"
	"strings"
	"unicode/utf8"
)

const (
	Photo     = "photo"
	Signature = "signature"
)

const (
	maxPhotos = 5
	maxSigner = 200
	// maxPicture is far above what the phone sends: it makes pictures smaller first.
	maxPicture = 2 << 20
)

const (
	ErrNoProof = NotFoundError("Photo or signature not found")
	ErrProven  = RuleError("Remove the photos and the signature of the destination first")
)

// Proof says what was taken; the picture itself is kept apart from the route.
type Proof struct {
	ID   int64
	Kind string
	// By is who signed.
	By string
	// Key is the phone's own name for it: one that lost the answer sends the same again.
	Key string
	At  string // RFC 3339
}

// Picture is the content of a proof.
type Picture struct {
	Type string
	Data []byte
}

// NewPicture takes JPEG and PNG, told by how they begin and not by what the sender calls them.
func NewPicture(data []byte) (Picture, error) {
	switch {
	case len(data) > maxPicture:
		return Picture{}, RuleError("The picture is too large")
	case bytes.HasPrefix(data, []byte("\xff\xd8\xff")):
		return Picture{"image/jpeg", data}, nil
	case bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")):
		return Picture{"image/png", data}, nil
	}
	return Picture{}, RuleError("Only JPEG and PNG pictures are taken")
}

// AddProof puts a proof on a destination. A new signature takes the place of the old one,
// whose id is returned. One that is there already is not added again.
func (r *Route) AddProof(stopID int64, p Proof) (added bool, replaced []int64, err error) {
	i := r.indexOfStop(stopID)
	p.By = strings.TrimSpace(p.By)
	switch {
	case i < 0:
		return false, nil, ErrNoStop
	case r.Destinations[i].IsDepot:
		return false, nil, RuleError("Nothing is delivered at the start")
	case p.Kind != Photo && p.Kind != Signature:
		return false, nil, RuleError("A proof is a photo or a signature")
	case p.Kind == Signature && p.By == "":
		return false, nil, RuleError("Say who signed")
	case utf8.RuneCountInString(p.By) > maxSigner:
		return false, nil, RuleError("The name is too long")
	}
	d := &r.Destinations[i]
	if slices.ContainsFunc(d.Proofs, func(q Proof) bool { return q.Key == p.Key }) {
		return false, nil, nil
	}
	proofs := []Proof{}
	photos := 0
	for _, q := range d.Proofs {
		if p.Kind == Signature && q.Kind == Signature {
			replaced = append(replaced, q.ID)
			continue
		}
		if q.Kind == Photo {
			photos++
		}
		proofs = append(proofs, q)
	}
	if p.Kind == Photo && photos >= maxPhotos {
		return false, nil, RuleError("At most five photos of a destination")
	}
	d.Proofs = append(proofs, p)
	return true, replaced, nil
}

// Proof finds one among the destinations.
func (r Route) Proof(id int64) (Proof, error) {
	for _, d := range r.Destinations {
		for _, p := range d.Proofs {
			if p.ID == id {
				return p, nil
			}
		}
	}
	return Proof{}, ErrNoProof
}

func (r *Route) RemoveProof(id int64) error {
	for i := range r.Destinations {
		d := &r.Destinations[i]
		if at := slices.IndexFunc(d.Proofs, func(p Proof) bool { return p.ID == id }); at >= 0 {
			d.Proofs = slices.Delete(slices.Clone(d.Proofs), at, at+1)
			return nil
		}
	}
	return ErrNoProof
}
