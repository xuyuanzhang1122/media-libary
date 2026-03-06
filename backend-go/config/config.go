package config

import (
	"database/sql"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
)

type Config struct {
	Port         string
	ContentRoot  string
	NovelRoot    string
	DataDir      string
	ThumbnailDir string
	UploadTmpDir string
	HLSCacheDir  string

	GrokAPIKey      string
	GrokAPIBase     string
	GrokModel       string
	NovelSummaryModel string
	Categories      []string
}

var C Config

func Load(db *sql.DB) {
	C.Port = env("PORT", "7588")
	C.ContentRoot = env("CONTENT_ROOT", "../contents")
	C.NovelRoot = env("NOVEL_ROOT", "../novel")
	C.DataDir = env("DATA_DIR", "./data")

	C.ThumbnailDir = filepath.Join(C.DataDir, "thumbnails")
	C.UploadTmpDir = filepath.Join(C.DataDir, "uploads_tmp")
	C.HLSCacheDir = filepath.Join(C.DataDir, "hls_cache")

	for _, d := range []string{C.ThumbnailDir, C.UploadTmpDir, C.HLSCacheDir} {
		if err := os.MkdirAll(d, 0755); err != nil {
			slog.Warn("mkdir failed", "dir", d, "err", err)
		}
	}

	// Load overrides from SQLite config table
	if db != nil {
		rows, err := db.Query("SELECT key, value FROM config")
		if err == nil {
			defer rows.Close()
			for rows.Next() {
				var k, v string
				if rows.Scan(&k, &v) == nil {
					applyDBKey(k, v)
				}
			}
		}
	}

	// Env vars take priority over DB
	if v := os.Getenv("GROK_API_KEY"); v != "" {
		C.GrokAPIKey = v
	}
	if v := os.Getenv("XAI_API_KEY"); v != "" && C.GrokAPIKey == "" {
		C.GrokAPIKey = v
	}
	if v := os.Getenv("GROK_API_BASE"); v != "" {
		C.GrokAPIBase = v
	}
	if v := os.Getenv("GROK_MODEL"); v != "" {
		C.GrokModel = v
	}

	if C.GrokAPIBase == "" {
		C.GrokAPIBase = "https://api.x.ai/v1/chat/completions"
	}
	if C.GrokModel == "" {
		C.GrokModel = "grok-2-vision-1212"
	}
	if C.NovelSummaryModel == "" {
		C.NovelSummaryModel = "google/gemini-2.5-flash-lite"
	}

	// Default categories
	if len(C.Categories) == 0 {
		cats := env("CATEGORIES", "私人,18+,未分类")
		C.Categories = strings.Split(cats, ",")
	}

	// Ensure default categories exist in DB
	if db != nil {
		for _, cat := range C.Categories {
			db.Exec("INSERT OR IGNORE INTO categories(name) VALUES(?)", strings.TrimSpace(cat))
		}
	}
}

func applyDBKey(k, v string) {
	switch k {
	case "grokApiKey":
		C.GrokAPIKey = v
	case "grokApiBase":
		C.GrokAPIBase = v
	case "grokModel":
		C.GrokModel = v
	case "novelSummaryModel":
		C.NovelSummaryModel = v
	}
}

func SaveDBKey(db *sql.DB, k, v string) {
	db.Exec("INSERT OR REPLACE INTO config(key,value) VALUES(?,?)", k, v)
	applyDBKey(k, v)
}

func env(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

// EnvOrDefault is the exported version used by main.go before Load().
func EnvOrDefault(key, def string) string { return env(key, def) }
