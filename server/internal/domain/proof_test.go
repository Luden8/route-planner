package domain

import (
	"errors"
	"testing"
)

func TestProofs(t *testing.T) {
	r := route()
	add := func(p Proof) (bool, []int64, error) { return r.AddProof(2, p) }
	for i := range 5 {
		if added, _, err := add(Proof{ID: int64(i + 1), Kind: Photo, Key: string(rune('a' + i))}); !added || err != nil {
			t.Fatal(added, err)
		}
	}
	if _, _, err := add(Proof{ID: 6, Kind: Photo, Key: "f"}); err == nil {
		t.Error("a sixth photo")
	}
	// Sent again by a phone that lost the answer.
	if added, _, err := add(Proof{ID: 7, Kind: Photo, Key: "a"}); added || err != nil {
		t.Error("added twice", added, err)
	}
	if _, _, err := add(Proof{ID: 8, Kind: Signature, Key: "s", By: "  "}); err == nil {
		t.Error("a signature of nobody")
	}
	if _, _, err := add(Proof{ID: 8, Kind: Signature, Key: "s", By: "Ann"}); err != nil {
		t.Fatal(err)
	}
	if added, replaced, err := add(Proof{ID: 9, Kind: Signature, Key: "t", By: "Bob"}); !added || err != nil || len(replaced) != 1 || replaced[0] != 8 {
		t.Error(added, replaced, err)
	}
	if _, _, err := r.AddProof(1, Proof{ID: 10, Kind: Photo, Key: "z"}); err == nil {
		t.Error("a photo of the start")
	}

	// Evidence does not leave with a removed destination.
	if err := r.RemoveStops([]int64{2}); !errors.Is(err, ErrProven) {
		t.Error(err)
	}
	if d := r.Copy("c", "now").Destinations[1]; len(d.Proofs) != 0 || len(r.Destinations[1].Proofs) != 6 {
		t.Error("a copy keeps no proofs and leaves the original alone")
	}
	if d := r.Public().Destinations[1]; len(d.Proofs) != 0 {
		t.Error("shown to anyone with the link")
	}
	for _, id := range []int64{1, 2, 3, 4, 5, 9} {
		if err := r.RemoveProof(id); err != nil {
			t.Fatal(err)
		}
	}
	if err := r.RemoveStops([]int64{2}); err != nil {
		t.Error(err)
	}
}

func TestNewPicture(t *testing.T) {
	if p, err := NewPicture([]byte("\xff\xd8\xff\xe0rest")); err != nil || p.Type != "image/jpeg" {
		t.Error(p.Type, err)
	}
	if _, err := NewPicture([]byte("<svg onload=alert(1)>")); err == nil {
		t.Error("not a picture")
	}
	if _, err := NewPicture(append([]byte("\xff\xd8\xff"), make([]byte, maxPicture)...)); err == nil {
		t.Error("too large")
	}
}
