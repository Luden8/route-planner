package postgres

import (
	"encoding/json"
	"reflect"
	"strconv"
	"testing"

	"routeplanner/internal/domain"
)

// fill gives every field a value that differs from its zero value.
func fill(v reflect.Value, n *int) {
	*n++
	switch v.Kind() {
	case reflect.String:
		v.SetString("v" + strconv.Itoa(*n))
	case reflect.Int, reflect.Int64:
		v.SetInt(int64(*n))
	case reflect.Float64:
		v.SetFloat(float64(*n))
	case reflect.Bool:
		v.SetBool(true)
	case reflect.Pointer:
		v.Set(reflect.New(v.Type().Elem()))
		fill(v.Elem(), n)
	case reflect.Slice:
		v.Set(reflect.MakeSlice(v.Type(), 1, 1))
		fill(v.Index(0), n)
	case reflect.Map:
		v.Set(reflect.MakeMap(v.Type()))
		key, value := reflect.New(v.Type().Key()).Elem(), reflect.New(v.Type().Elem()).Elem()
		fill(key, n)
		fill(value, n)
		v.SetMapIndex(key, value)
	case reflect.Struct:
		for i := range v.NumField() {
			fill(v.Field(i), n)
		}
	default:
		panic("fill does not know " + v.Kind().String())
	}
}

func TestEveryFieldIsStored(t *testing.T) {
	var route domain.Route
	n := 0
	fill(reflect.ValueOf(&route).Elem(), &n)

	raw, err := json.Marshal(toDoc(route))
	if err != nil {
		t.Fatal(err)
	}
	var stored routeDoc
	if err := json.Unmarshal(raw, &stored); err != nil {
		t.Fatal(err)
	}
	if got := stored.toDomain(); !reflect.DeepEqual(got, route) {
		t.Errorf("lost on the way:\n got %+v\nwant %+v", got, route)
	}
}

func TestReadsRoutesStoredBeforeVisitStatus(t *testing.T) {
	var stored routeDoc
	if err := json.Unmarshal([]byte(`{"destinations":[{"id":1,"visited":true},{"id":2,"visited":false}]}`), &stored); err != nil {
		t.Fatal(err)
	}
	stops := stored.toDomain().Destinations
	if stops[0].VisitStatus != domain.Done || stops[1].VisitStatus != domain.Pending || stops[0].Notes == nil || stops[0].TimeWindows == nil {
		t.Errorf("%+v", stops)
	}
}

func TestEveryFieldOfAContactIsStored(t *testing.T) {
	var contact domain.Contact
	n := 0
	fill(reflect.ValueOf(&contact).Elem(), &n)

	raw, err := json.Marshal(contactToDoc(contact))
	if err != nil {
		t.Fatal(err)
	}
	var stored contactDoc
	if err := json.Unmarshal(raw, &stored); err != nil {
		t.Fatal(err)
	}
	if got := stored.toDomain(); !reflect.DeepEqual(got, contact) {
		t.Errorf("lost on the way:\n got %+v\nwant %+v", got, contact)
	}
}

func TestEveryFieldOfAnOrderIsStored(t *testing.T) {
	var order domain.Order
	n := 0
	fill(reflect.ValueOf(&order).Elem(), &n)

	raw, err := json.Marshal(orderToDoc(order))
	if err != nil {
		t.Fatal(err)
	}
	var stored orderDoc
	if err := json.Unmarshal(raw, &stored); err != nil {
		t.Fatal(err)
	}
	if got := stored.toDomain(); !reflect.DeepEqual(got, order) {
		t.Errorf("lost on the way:\n got %+v\nwant %+v", got, order)
	}
}

func TestEveryFieldOfATerritoryIsStored(t *testing.T) {
	var territory domain.Territory
	n := 0
	fill(reflect.ValueOf(&territory).Elem(), &n)

	raw, err := json.Marshal(territoryToDoc(territory))
	if err != nil {
		t.Fatal(err)
	}
	var stored territoryDoc
	if err := json.Unmarshal(raw, &stored); err != nil {
		t.Fatal(err)
	}
	if got := stored.toDomain(); !reflect.DeepEqual(got, territory) {
		t.Errorf("lost on the way:\n got %+v\nwant %+v", got, territory)
	}
}

func TestEveryFieldOfTheDirectoryIsStored(t *testing.T) {
	var directory domain.Directory
	n := 0
	fill(reflect.ValueOf(&directory).Elem(), &n)

	raw, err := json.Marshal(directoryToDoc(directory))
	if err != nil {
		t.Fatal(err)
	}
	var stored directoryDoc
	if err := json.Unmarshal(raw, &stored); err != nil {
		t.Fatal(err)
	}
	if got := stored.toDomain(); !reflect.DeepEqual(got, directory) {
		t.Errorf("lost on the way:\n got %+v\nwant %+v", got, directory)
	}
}
