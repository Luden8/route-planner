// Command api wires the layers together and serves the HTTP API.
package main

import (
	"cmp"
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"syscall"
	"time"

	"routeplanner/internal/adapter/httpapi"
	"routeplanner/internal/adapter/nominatim"
	"routeplanner/internal/adapter/osrm"
	"routeplanner/internal/adapter/postgres"
	"routeplanner/internal/adapter/vroom"
	"routeplanner/internal/demo"
	"routeplanner/internal/domain"
	"routeplanner/internal/usecase"
)

func main() {
	if err := run(); err != nil {
		slog.Error("api stopped", "error", err)
		os.Exit(1)
	}
}

func run() error {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	// Defaults are for a local run next to compose.yaml. Without a login the API must stay on loopback.
	databaseURL := cmp.Or(os.Getenv("DATABASE_URL"), "postgres://routes:routes@127.0.0.1:54329/routes?sslmode=disable")
	addr := cmp.Or(os.Getenv("ADDR"), "127.0.0.1:8080")
	seed, err := strconv.Atoi(cmp.Or(os.Getenv("SEED_ROUTES"), "1010"))
	if err != nil {
		return err
	}

	repo, err := postgres.Open(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer repo.Close()

	// Road distances; scripts/roads.sh starts the server. Without it they are estimated.
	roads := osrm.New(cmp.Or(os.Getenv("ROUTER_URL"), "http://127.0.0.1:54380"))
	// Address search; scripts/geocoder.sh starts the server. Without it only coordinates work.
	addresses := nominatim.New(cmp.Or(os.Getenv("GEOCODER_URL"), "http://127.0.0.1:54381"))
	// Sharing a list between drivers; `docker compose --profile solver up -d` starts it.
	solver := vroom.New(cmp.Or(os.Getenv("SOLVER_URL"), "http://127.0.0.1:54382"))
	routes := usecase.NewRoutes(repo, time.Now, demo.Depot(), usecase.Services{Router: roads, Geocoder: addresses, Solver: solver})
	// Also for a database made before there were lists.
	if seed > 0 {
		if err := routes.SeedDirectory(ctx, demo.Directory()); err != nil {
			return err
		}
	}
	var demoRoutes []domain.Route
	if seed > 0 {
		data := demo.Seed(time.Now().Format(time.DateOnly), seed)
		demo.AddHistory(data)
		seeded, err := routes.Seed(ctx, data)
		if err != nil {
			return err
		}
		if seeded {
			slog.Info("seeded demo data", "routes", seed)
			demoRoutes = data
		}
	}

	go func() {
		filled, err := routes.FillRoads(ctx)
		switch {
		case err != nil:
			slog.Warn("no road data, distances are estimated", "error", err)
		case filled > 0:
			slog.Info("added road data", "routes", filled)
		}
		// After the roads, so that the demo drivers keep to the streets.
		if err := addDemoTracks(ctx, routes, demoRoutes); err != nil && ctx.Err() == nil {
			slog.Warn("demo tracks", "error", err)
		}
	}()

	handler, err := httpapi.NewHandler(routes)
	if err != nil {
		return err
	}
	server := &http.Server{Addr: addr, Handler: handler, ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 30 * time.Second}
	go func() {
		<-ctx.Done()
		timeout, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		_ = server.Shutdown(timeout)
	}()
	slog.Info("listening", "addr", addr)
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

// addDemoTracks invents where the drivers of the demo routes have been.
func addDemoTracks(ctx context.Context, routes *usecase.Routes, data []domain.Route) error {
	for _, r := range data {
		if r.Status == domain.Planned {
			continue
		}
		line, err := routes.Geometry(ctx, r.ID)
		if errors.Is(err, domain.ErrNoRoute) {
			continue // removed in the meantime
		}
		if err != nil {
			return err
		}
		if err := routes.AddTrack(ctx, r.ID, demo.Track(r, line)); err != nil {
			return err
		}
	}
	return nil
}
