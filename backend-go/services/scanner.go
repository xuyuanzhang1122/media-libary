package services

import (
	"encoding/base64"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"time"

	"media-server/config"
	"media-server/db"
)

var videoExts = map[string]bool{
	".mp4": true, ".mkv": true, ".avi": true, ".mov": true, ".webm": true,
	".flv": true, ".wmv": true, ".m4v": true, ".ts": true, ".rmvb": true,
	".rm": true, ".3gp": true, ".mpg": true, ".mpeg": true,
}
var imageExts = map[string]bool{
	".jpg": true, ".jpeg": true, ".png": true, ".gif": true,
	".webp": true, ".bmp": true, ".heic": true, ".heif": true,
}

func MediaID(relPath string) string {
	return base64.URLEncoding.EncodeToString([]byte(relPath))
}

func ScanContent() {
	root := config.C.ContentRoot
	slog.Info("scanning content", "root", root)

	count := 0
	err := filepath.Walk(root, func(absPath string, info os.FileInfo, err error) error {
		if err != nil || info.IsDir() {
			return nil
		}
		ext := strings.ToLower(filepath.Ext(absPath))
		mediaType := ""
		if videoExts[ext] {
			mediaType = "video"
		} else if imageExts[ext] {
			mediaType = "image"
		}
		if mediaType == "" {
			return nil
		}

		relPath, _ := filepath.Rel(root, absPath)
		id := MediaID(relPath)
		title := filepath.Base(absPath)
		urlPath := "/contents/" + strings.ReplaceAll(relPath, string(filepath.Separator), "/")
		thumbnail := "/thumbnails/" + id + "_mid.jpg"

		// Determine category from directory structure
		category := "未分类"
		dir := filepath.Dir(relPath)
		if dir != "." {
			parts := strings.Split(dir, string(filepath.Separator))
			category = parts[0]
		}

		_, err2 := db.DB.Exec(`
			INSERT INTO media(id, title, path, rel_path, type, category, thumbnail, updated_at)
			VALUES(?,?,?,?,?,?,?,?)
			ON CONFLICT(id) DO UPDATE SET
				path=excluded.path,
				rel_path=excluded.rel_path,
				title=excluded.title,
				updated_at=excluded.updated_at
		`, id, title, urlPath, relPath, mediaType, category, thumbnail, time.Now().Format(time.RFC3339))
		if err2 != nil {
			slog.Warn("insert media", "err", err2)
		}
		count++
		return nil
	})
	if err != nil {
		slog.Warn("walk error", "err", err)
	}
	slog.Info("scan complete", "count", count)
}
