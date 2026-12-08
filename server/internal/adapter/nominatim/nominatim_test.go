package nominatim

import (
	"context"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
)

const answer = `[
 {"lat":"29.75","lon":"-95.36","display_name":"x","place_rank":30,"address":{"house_number":"901","road":"Bagby Street","city":"Houston","ISO3166-2-lvl4":"US-TX","postcode":"77002"}},
 {"lat":"29.70","lon":"-95.30","display_name":"y","place_rank":26,"address":{"road":"Bagby Street","city":"Houston","ISO3166-2-lvl4":"US-TX"}},
 {"lat":"29.71","lon":"-95.31","display_name":"z","place_rank":26,"address":{"road":"Bagby Street","city":"Houston","ISO3166-2-lvl4":"US-TX"}}
]`

func TestSearch(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/search" || r.URL.Query().Get("q") != "901 Bagby St, Houston" {
			t.Errorf("asked %s", r.URL)
		}
		_, _ = w.Write([]byte(answer))
	}))
	defer server.Close()
	places, err := New(server.URL).Search(context.Background(), "901 Bagby St, Houston")
	if err != nil || len(places) != 2 {
		t.Fatalf("%v %+v", err, places)
	}
	if p := places[0]; p.Label != "901 Bagby Street, Houston, TX 77002" || !p.Exact || p.Lat != 29.75 {
		t.Errorf("%+v", p)
	}
	if p := places[1]; p.Label != "Bagby Street, Houston, TX" || p.Exact {
		t.Errorf("the street alone is not the address: %+v", p)
	}
}

func TestSearchAsksAgainWithoutWhatTheMapDoesNotKnow(t *testing.T) {
	var asked []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query().Get("q")
		asked = append(asked, q)
		if q != "901 Bagby St" {
			_, _ = w.Write([]byte(`[]`))
			return
		}
		_, _ = w.Write([]byte(`[
		 {"lat":"1","lon":"1","place_rank":30,"address":{"house_number":"901","road":"Bagby St","city":"Katy","postcode":"77493"}},
		 {"lat":"2","lon":"2","place_rank":30,"address":{"house_number":"901","road":"Bagby St","city":"Elsewhere","postcode":"77002"}}]`))
	}))
	defer server.Close()
	places, err := New(server.URL).Search(context.Background(), "901 Bagby St, Houston, TX 77002")
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"901 Bagby St, Houston, TX 77002", "901 Bagby St, 77002", "901 Bagby St, Houston", "901 Bagby St"}
	if !slices.Equal(asked, want) {
		t.Errorf("asked %q", asked)
	}
	// The one with the asked postcode comes first and counts as the address; the other does not.
	if len(places) != 2 || places[0].Lat != 2 || !places[0].Exact || places[1].Exact {
		t.Errorf("%+v", places)
	}
}

func TestQueriesLeaveOutTheUnitAndShortenFarmRoads(t *testing.T) {
	for address, want := range map[string][]string{
		"5085 Westheimer Rd, Suite 4000, Houston": {
			"5085 Westheimer Rd, Suite 4000, Houston", "5085 Westheimer Rd, Houston", "5085 Westheimer Rd"},
		"2000 Bagby St Apt 6401, 77002": {"2000 Bagby St Apt 6401, 77002", "2000 Bagby St, 77002", "2000 Bagby St"},
		"1600 Smith St #4700":           {"1600 Smith St #4700", "1600 Smith St"},
		"12 Main St Unit B":             {"12 Main St Unit B", "12 Main St"},
		"7001 FM 1960 Rd W, Houston, 77069": {
			"7001 FM 1960 Rd W, Houston, 77069", "7001 FM 1960 Rd W, 77069", "7001 FM 1960 Rd W, Houston",
			"7001 FM 1960, 77069", "7001 FM 1960, Houston", "7001 FM 1960"},
		// Names, not units.
		"100 Building Rd": {"100 Building Rd"},
		"100 Hwy #6":      {"100 Hwy #6"},
	} {
		if got := read(address).queries(address); !slices.Equal(got, want) {
			t.Errorf("%q: %q", address, got)
		}
	}
}
