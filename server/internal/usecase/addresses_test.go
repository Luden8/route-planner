package usecase

import (
	"context"
	"errors"
	"slices"
	"strings"
	"testing"

	"routeplanner/internal/domain"
)

// slow does not answer about the addresses that say so.
type slow struct{}

func (slow) Search(_ context.Context, address string) ([]domain.Place, error) {
	if strings.HasPrefix(address, "slow") {
		return nil, errors.New("no answer in time")
	}
	return []domain.Place{{Label: address}}, nil
}

func TestLocateKeepsWhatWasAnswered(t *testing.T) {
	routes := &Routes{geocoder: slow{}}
	found, failed, err := routes.Locate(context.Background(), []string{"one", "slow two", "", "three"})
	if err != nil || !slices.Equal(failed, []int{1}) {
		t.Fatalf("%v %v", failed, err)
	}
	if len(found) != 4 || found[0][0].Label != "one" || len(found[1]) != 0 || found[3][0].Label != "three" {
		t.Errorf("%+v", found)
	}
	// Nothing answered: the search is away.
	if _, _, err := routes.Locate(context.Background(), []string{"slow one", "slow two"}); !errors.Is(err, errNoSearch) {
		t.Errorf("%v", err)
	}
}
