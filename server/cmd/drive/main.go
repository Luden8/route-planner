// Command drive plays the drivers: it follows routes along their roads, reporting positions
// and visits through the same API a driver's app would use. For trying the application out.
//
//	go run ./cmd/drive                 every dispatched route of today that is not completed
//	go run ./cmd/drive -route r12      that route, dispatched or not
package main

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"math/rand/v2"
	"net/http"
	"net/http/cookiejar"
	"os"
	"os/signal"
	"strings"
	"sync"
	"time"

	"routeplanner/internal/demo"
	"routeplanner/internal/domain"
)

type client struct {
	base string
	http *http.Client
}

// call sends body as JSON, if there is one, and reads the answer into out, if asked.
func (c client) call(ctx context.Context, method, path string, body, out any) error {
	var sent io.Reader
	if body != nil {
		raw, err := json.Marshal(body)
		if err != nil {
			return err
		}
		sent = bytes.NewReader(raw)
	}
	request, err := http.NewRequestWithContext(ctx, method, c.base+"/api/v1"+path, sent)
	if err != nil {
		return err
	}
	request.Header.Set("Content-Type", "application/json")
	response, err := c.http.Do(request)
	if err != nil {
		return err
	}
	defer response.Body.Close()
	if response.StatusCode >= 300 {
		text, _ := io.ReadAll(response.Body)
		return fmt.Errorf("%s %s: %s %s", method, path, response.Status, text)
	}
	if out == nil {
		return nil
	}
	return json.NewDecoder(response.Body).Decode(out)
}

func (c client) drive(ctx context.Context, r domain.Route, speed, failing float64) error {
	at := "/routes/" + r.ID
	var line struct{ Points []domain.Point }
	if err := c.call(ctx, "GET", at+"/geometry", nil, &line); err != nil {
		return err
	}
	if err := c.call(ctx, "PUT", at+"/status", map[string]any{"status": domain.Started}, nil); err != nil {
		return err
	}
	moves := demo.Day(r, line.Points)
	if len(moves) == 0 {
		fmt.Printf("%s: nothing left to drive\n", r.Name)
		return nil
	}
	clock := moves[0].Second
	var pending []domain.Fix
	// Positions are sent a few at a time: a second of waiting may hold many of them.
	flush := func() error {
		if len(pending) == 0 {
			return nil
		}
		points := make([]map[string]any, len(pending))
		for i, f := range pending {
			points[i] = map[string]any{"second": f.Second, "lat": f.Lat, "lng": f.Lng, "speedKmh": f.SpeedKmh}
		}
		pending = nil
		return c.call(ctx, "POST", at+"/tracking", map[string]any{"points": points}, nil)
	}
	for _, move := range moves {
		wait := time.Duration(float64(move.Second-clock) / speed * float64(time.Second))
		if wait > 200*time.Millisecond {
			if err := flush(); err != nil {
				return err
			}
			select {
			case <-ctx.Done():
				return ctx.Err()
			case <-time.After(wait):
			}
			clock = move.Second
		}
		if move.Fix != nil {
			pending = append(pending, *move.Fix)
			continue
		}
		if err := flush(); err != nil {
			return err
		}
		status := domain.Done
		if rand.Float64() < failing {
			status = domain.Failed
		}
		visit := map[string]any{"status": status, "arrivedAt": move.Arrived, "departedAt": move.Departed}
		if err := c.call(ctx, "PUT", fmt.Sprintf("%s/stops/%d/visit", at, move.Stop), visit, nil); err != nil {
			return err
		}
		fmt.Printf("%s: %02d:%02d %s\n", r.Name, move.Departed/60, move.Departed%60, status)
	}
	if err := flush(); err != nil {
		return err
	}
	return c.call(ctx, "PUT", at+"/status", map[string]any{"status": domain.Completed}, nil)
}

// password of the first account, as the API wrote it down when it made it.
func password() string {
	raw, _ := os.ReadFile("../data/admin-password.txt")
	return strings.TrimSpace(string(raw))
}

func run() error {
	api := flag.String("api", "http://127.0.0.1:8080", "address of the API")
	login := flag.String("login", cmp.Or(os.Getenv("DRIVE_LOGIN"), "admin"), "account of a dispatcher")
	secret := flag.String("password", os.Getenv("DRIVE_PASSWORD"), "its password; DRIVE_PASSWORD, or the one the API wrote down")
	only := flag.String("route", "", "drive this route only")
	speed := flag.Float64("speed", 60, "seconds of the route per real second")
	failing := flag.Float64("fail", 0, "share of visits that fail, 0 to 1")
	flag.Parse()
	if *speed <= 0 {
		return errors.New("-speed must be positive")
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	jar, err := cookiejar.New(nil)
	if err != nil {
		return err
	}
	c := client{*api, &http.Client{Timeout: 30 * time.Second, Jar: jar}}
	account := map[string]string{"login": *login, "password": cmp.Or(*secret, password())}
	if err := c.call(ctx, "POST", "/auth/login", account, nil); err != nil {
		return fmt.Errorf("log in as %s: %w", *login, err)
	}

	var routes []domain.Route
	if *only != "" {
		var r domain.Route
		if err := c.call(ctx, "GET", "/routes/"+*only, nil, &r); err != nil {
			return err
		}
		routes = []domain.Route{r}
	} else {
		var all []domain.Route
		if err := c.call(ctx, "GET", "/routes", nil, &all); err != nil {
			return err
		}
		today := time.Now().Format(time.DateOnly)
		for _, r := range all {
			if r.Date == today && r.DispatchedAt != nil && r.Status != domain.Completed {
				routes = append(routes, r)
			}
		}
	}
	if len(routes) == 0 {
		return errors.New("no dispatched route of today to drive: dispatch one, or name it with -route")
	}
	fmt.Printf("driving %d routes, %.0f times faster than life; Ctrl+C stops\n", len(routes), *speed)
	var wait sync.WaitGroup
	failures := make([]error, len(routes))
	for i, r := range routes {
		wait.Go(func() { failures[i] = c.drive(ctx, r, *speed, *failing) })
	}
	wait.Wait()
	if ctx.Err() != nil {
		return nil
	}
	return errors.Join(failures...)
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
