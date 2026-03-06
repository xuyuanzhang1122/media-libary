package handlers

import (
	"net/http"
	"path/filepath"
	"strings"

	"media-server/config"
	"media-server/db"
	"media-server/services"

	"github.com/go-chi/chi/v5"
)

func StreamVideo(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")

	var urlPath string
	err := db.DB.QueryRow("SELECT path FROM media WHERE id=?", id).Scan(&urlPath)
	if err != nil {
		ErrJSON(w, 404, "not found")
		return
	}

	ext := strings.ToLower(filepath.Ext(urlPath))

	// Native formats: redirect to static file (browser / AVPlayer uses Range requests)
	if services.IsNativeFormat(ext) {
		http.Redirect(w, r, urlPath, http.StatusFound)
		return
	}

	// Non-native: use HLS
	status := services.GetHLSStatus(id)
	switch status.Status {
	case "ready":
		http.Redirect(w, r, status.M3U8Path, http.StatusFound)
	case "transcoding":
		JSON(w, http.StatusAccepted, map[string]string{"status": "transcoding"})
	default:
		// Start transcode
		rel := strings.TrimPrefix(urlPath, "/contents/")
		absPath := filepath.Join(config.C.ContentRoot, filepath.FromSlash(rel))
		services.StartHLS(id, absPath)
		JSON(w, http.StatusAccepted, map[string]string{"status": "pending"})
	}
}
