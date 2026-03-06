package handlers

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"media-server/config"
	"media-server/db"
	"media-server/services"

	"github.com/go-chi/chi/v5"
)

type Video struct {
	ID          string   `json:"id"`
	Title       string   `json:"title"`
	Path        string   `json:"path"`
	Type        string   `json:"type"`
	Category    string   `json:"category"`
	Tags        []string `json:"tags"`
	Description string   `json:"description"`
	Summary     string   `json:"summary"`
	Thumbnail   string   `json:"thumbnail"`
	Locked      bool     `json:"locked"`
}

func origin(r *http.Request) string {
	return r.URL.Scheme + "://" + r.Host
}

func publicOrigin(r *http.Request) string {
	// When behind proxy or direct, build origin from request
	scheme := "http"
	if r.TLS != nil {
		scheme = "https"
	}
	if fwd := r.Header.Get("X-Forwarded-Proto"); fwd != "" {
		scheme = fwd
	}
	host := r.Host
	return scheme + "://" + host
}

func ListVideos(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query().Get("q")
	cat := r.URL.Query().Get("category")

	query := `SELECT id, title, path, type, category, tags, description, summary, thumbnail, locked FROM media WHERE 1=1`
	args := []any{}

	if cat != "" && cat != "全部" {
		query += " AND category=?"
		args = append(args, cat)
	}
	query += " ORDER BY updated_at DESC"

	rows, err := db.DB.Query(query, args...)
	if err != nil {
		ErrJSON(w, 500, err.Error())
		return
	}
	defer rows.Close()

	base := publicOrigin(r)
	var videos []Video
	for rows.Next() {
		var v Video
		var tagsJSON string
		var locked int
		rows.Scan(&v.ID, &v.Title, &v.Path, &v.Type, &v.Category, &tagsJSON, &v.Description, &v.Summary, &v.Thumbnail, &locked)
		json.Unmarshal([]byte(tagsJSON), &v.Tags)
		if v.Tags == nil {
			v.Tags = []string{}
		}
		v.Locked = locked == 1

		// Rewrite paths to absolute URLs
		if v.Path != "" && !strings.HasPrefix(v.Path, "http") {
			v.Path = base + v.Path
		}
		if v.Thumbnail != "" && !strings.HasPrefix(v.Thumbnail, "http") {
			v.Thumbnail = base + v.Thumbnail
		}

		// Filter by search query
		if q != "" {
			qLow := strings.ToLower(q)
			if !strings.Contains(strings.ToLower(v.Title), qLow) &&
				!strings.Contains(strings.ToLower(v.Description), qLow) {
				continue
			}
		}
		videos = append(videos, v)
	}
	if videos == nil {
		videos = []Video{}
	}
	JSON(w, 200, videos)
}

func UpdateVideo(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		Category string `json:"category"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		ErrJSON(w, 400, "bad body")
		return
	}
	db.DB.Exec("UPDATE media SET category=?, updated_at=? WHERE id=?", body.Category, time.Now().Format(time.RFC3339), id)
	JSON(w, 200, map[string]bool{"ok": true})
}

func UnlockVideo(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	db.DB.Exec("UPDATE media SET locked=0, updated_at=? WHERE id=?", time.Now().Format(time.RFC3339), id)
	db.DB.Exec("DELETE FROM feedback WHERE video_id=?", id)
	JSON(w, 200, map[string]bool{"ok": true})
}

func RenameVideo(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		NewName string `json:"newName"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.NewName == "" {
		ErrJSON(w, 400, "newName required")
		return
	}

	// Fetch current path
	var oldPath, relPath string
	err := db.DB.QueryRow("SELECT path, rel_path FROM media WHERE id=?", id).Scan(&oldPath, &relPath)
	if err != nil {
		ErrJSON(w, 404, "not found")
		return
	}

	dir := filepath.Dir(oldPath)
	ext := filepath.Ext(oldPath)
	newName := body.NewName
	if !strings.HasSuffix(newName, ext) {
		newName += ext
	}
	newPath := filepath.Join(dir, newName)

	if err := os.Rename(oldPath, newPath); err != nil {
		ErrJSON(w, 500, err.Error())
		return
	}

	// Compute new rel_path and new id
	newRel := filepath.Join(filepath.Dir(relPath), newName)
	newID := base64.URLEncoding.EncodeToString([]byte(newRel))
	newURLPath := "/contents/" + strings.ReplaceAll(newRel, string(filepath.Separator), "/")

	// Move thumbnails
	for _, label := range []string{"front", "mid", "back", "custom"} {
		oldThumb := filepath.Join(config.C.ThumbnailDir, id+"_"+label+".jpg")
		newThumb := filepath.Join(config.C.ThumbnailDir, newID+"_"+label+".jpg")
		os.Rename(oldThumb, newThumb)
	}

	thumbnail := "/thumbnails/" + newID + "_mid.jpg"

	db.DB.Exec(`UPDATE media SET id=?, title=?, path=?, rel_path=?, thumbnail=?, updated_at=? WHERE id=?`,
		newID, newName, newPath, newRel, thumbnail, time.Now().Format(time.RFC3339), id)
	db.DB.Exec("UPDATE feedback SET video_id=? WHERE video_id=?", newID, id)

	base := publicOrigin(r)
	JSON(w, 200, map[string]any{
		"ok":    true,
		"newId": newID,
		"title": newName,
		"path":  base + newURLPath,
	})
}

func UploadThumbnail(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	r.ParseMultipartForm(20 << 20)
	file, hdr, err := r.FormFile("thumbnail")
	if err != nil {
		ErrJSON(w, 400, "thumbnail file required")
		return
	}
	defer file.Close()

	ext := filepath.Ext(hdr.Filename)
	if ext == "" {
		ext = ".jpg"
	}
	destPath := filepath.Join(config.C.ThumbnailDir, id+"_custom"+ext)
	out, err := os.Create(destPath)
	if err != nil {
		ErrJSON(w, 500, err.Error())
		return
	}
	defer out.Close()
	io.Copy(out, file)

	thumbURL := "/thumbnails/" + id + "_custom" + ext
	db.DB.Exec("UPDATE media SET thumbnail=?, updated_at=? WHERE id=?", thumbURL, time.Now().Format(time.RFC3339), id)
	JSON(w, 200, map[string]any{"ok": true, "thumbnail": publicOrigin(r) + thumbURL})
}

func SaveSummary(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var body struct {
		Summary  string `json:"summary"`
		Filename string `json:"filename"`
		Image    string `json:"image"` // base64 data URL — handled by AI handler if no summary
	}
	json.NewDecoder(r.Body).Decode(&body)

	if body.Summary == "" && body.Image != "" {
		// Generate summary via AI
		summary, err := services.GenerateSummaryFromImage(body.Image, body.Filename)
		if err != nil {
			ErrJSON(w, 500, "AI error: "+err.Error())
			return
		}
		body.Summary = summary
	}

	db.DB.Exec("UPDATE media SET summary=?, updated_at=? WHERE id=?", body.Summary, time.Now().Format(time.RFC3339), id)
	db.DB.Exec(`INSERT INTO feedback(video_id, summary, updated_at)
		VALUES(?,?,?)
		ON CONFLICT(video_id) DO UPDATE SET summary=excluded.summary, updated_at=excluded.updated_at`,
		id, body.Summary, time.Now().Format(time.RFC3339))
	JSON(w, 200, map[string]any{"ok": true, "summary": body.Summary})
}
