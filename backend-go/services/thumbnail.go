package services

import (
	"fmt"
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"

	"media-server/config"
	"media-server/db"
)

// GetVideoDuration returns duration in seconds via ffprobe.
func GetVideoDuration(path string) (float64, error) {
	out, err := exec.Command("ffprobe",
		"-v", "error",
		"-show_entries", "format=duration",
		"-of", "default=noprint_wrappers=1:nokey=1",
		path,
	).Output()
	if err != nil {
		return 0, err
	}
	s := strings.TrimSpace(string(out))
	return strconv.ParseFloat(s, 64)
}

func isBlackFrame(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Size() <= 3000
}

func captureFrame(videoPath, outPath string, offsetSec float64) error {
	return exec.Command("ffmpeg",
		"-ss", fmt.Sprintf("%.2f", offsetSec),
		"-i", videoPath,
		"-vframes", "1",
		"-vf", "scale=400:-1",
		"-q:v", "3",
		"-y", outPath,
	).Run()
}

// EnsureThumbnails generates 3 frames for a video if not already present.
func EnsureThumbnails(id, absPath string) error {
	labels := []struct {
		name   string
		factor float64
	}{
		{"front", 0.05},
		{"mid", 0.50},
		{"back", 0.90},
	}

	dur, err := GetVideoDuration(absPath)
	if err != nil || dur <= 0 {
		dur = 60 // fallback
	}

	fallbackOffsets := []float64{0, 2, 5, -2, 8, 10, -5, 15}

	for _, l := range labels {
		destPath := filepath.Join(config.C.ThumbnailDir, id+"_"+l.name+".jpg")
		if _, err := os.Stat(destPath); err == nil {
			continue // already exists
		}

		targetSec := dur * l.factor
		if err := captureFrame(absPath, destPath, targetSec); err != nil || isBlackFrame(destPath) {
			for _, off := range fallbackOffsets {
				t := targetSec + off
				if t < 0 {
					t = 0
				}
				if err := captureFrame(absPath, destPath, t); err == nil && !isBlackFrame(destPath) {
					break
				}
			}
		}
	}

	// Pick best thumbnail (mid > front > back)
	for _, label := range []string{"mid", "front", "back"} {
		p := filepath.Join(config.C.ThumbnailDir, id+"_"+label+".jpg")
		if _, err := os.Stat(p); err == nil && !isBlackFrame(p) {
			db.DB.Exec("UPDATE media SET thumbnail=? WHERE id=?", "/thumbnails/"+id+"_"+label+".jpg", id)
			return nil
		}
	}
	return nil
}

func RegenerateAllThumbnails() {
	rows, err := db.DB.Query("SELECT id, path FROM media WHERE type='video'")
	if err != nil {
		return
	}
	defer rows.Close()

	type entry struct{ id, path string }
	var items []entry
	for rows.Next() {
		var e entry
		rows.Scan(&e.id, &e.path)
		items = append(items, e)
	}

	for _, e := range items {
		// Resolve absolute path
		absPath := resolveContentPath(e.path)
		// Delete existing thumbnails
		for _, label := range []string{"front", "mid", "back"} {
			os.Remove(filepath.Join(config.C.ThumbnailDir, e.id+"_"+label+".jpg"))
		}
		if err := EnsureThumbnails(e.id, absPath); err != nil {
			slog.Warn("thumbnail regen failed", "id", e.id, "err", err)
		}
	}
}

func resolveContentPath(urlPath string) string {
	// urlPath is like /contents/cat/file.mp4 — resolve to absolute
	rel := strings.TrimPrefix(urlPath, "/contents/")
	return filepath.Join(config.C.ContentRoot, filepath.FromSlash(rel))
}
