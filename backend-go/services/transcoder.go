package services

import (
	"log/slog"
	"os"
	"os/exec"
	"path/filepath"
	"sync"
	"time"

	"media-server/config"
	"media-server/db"
)

// nativeFormats can be served directly without transcoding
var nativeFormats = map[string]bool{
	".mp4": true, ".m4v": true, ".mov": true, ".webm": true,
}

func IsNativeFormat(ext string) bool {
	return nativeFormats[ext]
}

type HLSStatus struct {
	Status   string `json:"status"` // pending | transcoding | ready | error
	M3U8Path string `json:"m3u8Path,omitempty"`
}

var mu sync.Mutex
var inProgress = map[string]bool{}

// GetHLSStatus returns current HLS job status from DB.
func GetHLSStatus(videoID string) HLSStatus {
	var status, m3u8Path string
	err := db.DB.QueryRow("SELECT status, m3u8_path FROM hls_jobs WHERE video_id=?", videoID).
		Scan(&status, &m3u8Path)
	if err != nil {
		return HLSStatus{Status: "none"}
	}
	return HLSStatus{Status: status, M3U8Path: m3u8Path}
}

// StartHLS kicks off a background transcode job if not already running.
func StartHLS(videoID, absInputPath string) {
	mu.Lock()
	if inProgress[videoID] {
		mu.Unlock()
		return
	}
	inProgress[videoID] = true
	mu.Unlock()

	db.DB.Exec(`INSERT OR REPLACE INTO hls_jobs(video_id, status, updated_at)
		VALUES(?, 'transcoding', ?)`, videoID, time.Now().Format(time.RFC3339))

	go func() {
		defer func() {
			mu.Lock()
			delete(inProgress, videoID)
			mu.Unlock()
		}()

		outDir := filepath.Join(config.C.HLSCacheDir, videoID)
		os.MkdirAll(outDir, 0755)
		m3u8 := filepath.Join(outDir, "index.m3u8")
		segPattern := filepath.Join(outDir, "seg_%03d.ts")

		cmd := exec.Command("ffmpeg",
			"-i", absInputPath,
			"-c:v", "libx264", "-preset", "fast", "-crf", "23",
			"-c:a", "aac", "-ar", "44100", "-b:a", "128k",
			"-hls_time", "10",
			"-hls_list_size", "0",
			"-hls_segment_filename", segPattern,
			"-f", "hls",
			"-y", m3u8,
		)
		if err := cmd.Run(); err != nil {
			slog.Warn("HLS transcode failed", "id", videoID, "err", err)
			db.DB.Exec("UPDATE hls_jobs SET status='error', updated_at=? WHERE video_id=?",
				time.Now().Format(time.RFC3339), videoID)
			return
		}

		// Store URL path, not filesystem path
		m3u8URL := "/hls/" + videoID + "/index.m3u8"
		db.DB.Exec("UPDATE hls_jobs SET status='ready', m3u8_path=?, updated_at=? WHERE video_id=?",
			m3u8URL, time.Now().Format(time.RFC3339), videoID)
		slog.Info("HLS ready", "id", videoID)
	}()
}
