package handlers

import (
	"encoding/json"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"time"

	"media-server/config"
	"media-server/db"
	"media-server/services"

	"github.com/go-chi/chi/v5"
)

var novelExts = map[string]bool{
	".txt": true, ".md": true, ".rtf": true, ".rtfd": true,
}

func ListNovels(w http.ResponseWriter, r *http.Request) {
	root := config.C.NovelRoot
	var novels []map[string]any
	summaryCache := map[string]string{}

	rows, err := db.DB.Query("SELECT filename, summary FROM novel_summaries")
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var filename, summary string
			if rows.Scan(&filename, &summary) == nil {
				summaryCache[filename] = summary
			}
		}
	}

	filepath.Walk(root, func(p string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() {
			return nil
		}
		ext := strings.ToLower(filepath.Ext(p))
		if !novelExts[ext] {
			return nil
		}
		rel, _ := filepath.Rel(root, p)
		novels = append(novels, map[string]any{
			"filename": rel,
			"size":     info.Size(),
			"modified": info.ModTime().Format(time.RFC3339),
			"summary":  summaryCache[rel],
		})
		return nil
	})

	if novels == nil {
		novels = []map[string]any{}
	}
	JSON(w, 200, novels)
}

func ReadNovel(w http.ResponseWriter, r *http.Request) {
	filename := chi.URLParam(r, "filename")
	if strings.Contains(filename, "..") || strings.Contains(filename, "/") {
		// chi captures single segment; handle multi-segment via query param fallback
		filename = r.URL.Query().Get("filename")
	}
	if filename == "" {
		filename = chi.URLParam(r, "*")
	}

	// Security: no path traversal
	clean := filepath.Clean(filename)
	if strings.HasPrefix(clean, "..") {
		ErrJSON(w, 400, "invalid path")
		return
	}

	absPath := filepath.Join(config.C.NovelRoot, clean)
	ext := strings.ToLower(filepath.Ext(absPath))

	var content string
	switch ext {
	case ".rtf", ".rtfd":
		// Use unrtf on Linux/Debian; textutil on macOS
		var out []byte
		var err error
		if _, e := exec.LookPath("textutil"); e == nil {
			out, err = exec.Command("textutil", "-convert", "txt", "-stdout", absPath).Output()
		} else {
			out, err = exec.Command("unrtf", "--text", absPath).Output()
		}
		if err != nil {
			ErrJSON(w, 500, "rtf convert failed: "+err.Error())
			return
		}
		content = string(out)
	default:
		data, err := os.ReadFile(absPath)
		if err != nil {
			ErrJSON(w, 404, "file not found")
			return
		}
		content = string(data)
	}

	JSON(w, 200, map[string]string{"content": content, "filename": filename})
}

func SummarizeNovel(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Filename     string `json:"filename"`
		ForceRefresh bool   `json:"forceRefresh"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Filename == "" {
		ErrJSON(w, 400, "filename required")
		return
	}

	if !body.ForceRefresh {
		var cached string
		err := db.DB.QueryRow("SELECT summary FROM novel_summaries WHERE filename=?", body.Filename).Scan(&cached)
		if err == nil && cached != "" {
			JSON(w, 200, map[string]string{"summary": cached, "filename": body.Filename})
			return
		}
	}

	// Read content (max 15k chars)
	absPath := filepath.Join(config.C.NovelRoot, filepath.Clean(body.Filename))
	data, err := os.ReadFile(absPath)
	if err != nil {
		ErrJSON(w, 404, "file not found")
		return
	}
	text := string(data)
	if len(text) > 15000 {
		text = text[:15000]
	}

	summary, err := services.SummarizeText(body.Filename, text)
	if err != nil {
		ErrJSON(w, 500, "AI error: "+err.Error())
		return
	}

	db.DB.Exec(`INSERT OR REPLACE INTO novel_summaries(filename,summary,updated_at) VALUES(?,?,?)`,
		body.Filename, summary, time.Now().Format(time.RFC3339))
	JSON(w, 200, map[string]string{"summary": summary, "filename": body.Filename})
}
