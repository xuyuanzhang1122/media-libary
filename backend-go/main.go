package main

import (
	"log/slog"
	"net/http"
	"os"
	"path/filepath"

	"media-server/config"
	"media-server/db"
	"media-server/handlers"
	mw "media-server/middleware"
	"media-server/services"

	"github.com/go-chi/chi/v5"
	chimw "github.com/go-chi/chi/v5/middleware"
)

func main() {
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo})))

	// Init SQLite
	dataDir := config.EnvOrDefault("DATA_DIR", "./data")
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		slog.Error("mkdir data", "err", err)
		os.Exit(1)
	}
	dbPath := filepath.Join(dataDir, "media.db")
	if err := db.Init(dbPath); err != nil {
		slog.Error("db init", "err", err)
		os.Exit(1)
	}

	// Load config (env + DB overrides)
	config.Load(db.DB)

	r := chi.NewRouter()
	r.Use(chimw.Logger)
	r.Use(chimw.Recoverer)
	r.Use(mw.CORS)

	// Static files
	fileServer(r, "/thumbnails", config.C.ThumbnailDir)
	fileServer(r, "/contents", config.C.ContentRoot)
	fileServer(r, "/hls", config.C.HLSCacheDir)

	// API routes
	r.Route("/api", func(r chi.Router) {
		r.Get("/health", handlers.Health)

		// Config
		r.Get("/config", handlers.GetConfig)
		r.Post("/config", handlers.SetConfig)
		r.Post("/config/test", handlers.TestConfig)

		// Videos
		r.Get("/videos", handlers.ListVideos)
		r.Patch("/videos/{id}", handlers.UpdateVideo)
		r.Post("/videos/{id}/unlock", handlers.UnlockVideo)
		r.Post("/videos/{id}/rename", handlers.RenameVideo)
		r.Post("/videos/{id}/thumbnail", handlers.UploadThumbnail)
		r.Post("/videos/{id}/summary", handlers.SaveSummary)

		// Stream
		r.Get("/stream/{id}", handlers.StreamVideo)

		// Categories
		r.Get("/categories", handlers.ListCategories)
		r.Post("/categories", handlers.AddCategory)
		r.Delete("/categories/{name}", handlers.DeleteCategory)

		// Feedback
		r.Post("/feedback", handlers.SubmitFeedback)

		// AI
		r.Post("/classify", handlers.ClassifyHandler)
		r.Post("/reclassify-all", handlers.ReclassifyAll)

		// Novels
		r.Get("/novels", handlers.ListNovels)
		r.Get("/novels/{filename}", handlers.ReadNovel)
		r.Get("/novels/*", handlers.ReadNovel) // multi-segment paths
		r.Post("/novels/summarize", handlers.SummarizeNovel)

		// Upload
		r.Post("/upload/init", handlers.InitUpload)
		r.Post("/upload/chunk", handlers.UploadChunk)
		r.Get("/upload/status/{uploadId}", handlers.UploadStatus)
		r.Post("/upload/complete", handlers.CompleteUpload)
		r.Delete("/upload/{uploadId}", handlers.CancelUpload)

		// Maintenance
		r.Post("/fix-thumbnails", handlers.FixThumbnails)
	})

	// Background startup tasks
	go func() {
		services.ScanContent()
		// Generate thumbnails for any videos missing them
		rows, err := db.DB.Query("SELECT id, path FROM media WHERE type='video' AND thumbnail=''")
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var id, urlPath string
				rows.Scan(&id, &urlPath)
				absPath := filepath.Join(config.C.ContentRoot,
					filepath.FromSlash(urlPath[len("/contents/"):]))
				services.EnsureThumbnails(id, absPath)
			}
		}
	}()

	addr := ":" + config.C.Port
	slog.Info("media-server starting", "addr", addr)
	if err := http.ListenAndServe(addr, r); err != nil {
		slog.Error("server error", "err", err)
		os.Exit(1)
	}
}

func fileServer(r chi.Router, urlPrefix, dir string) {
	fs := http.StripPrefix(urlPrefix, http.FileServer(http.Dir(dir)))
	r.Get(urlPrefix+"/*", func(w http.ResponseWriter, req *http.Request) {
		fs.ServeHTTP(w, req)
	})
}
