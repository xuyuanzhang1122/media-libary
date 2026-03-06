package handlers

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"media-server/config"
	"media-server/db"
	"media-server/services"

	"github.com/go-chi/chi/v5"
	"github.com/google/uuid"
)

var validVideoExts = map[string]bool{
	".mp4": true, ".mkv": true, ".avi": true, ".mov": true, ".webm": true,
	".flv": true, ".wmv": true, ".m4v": true, ".ts": true, ".rmvb": true,
}
var validImageExts = map[string]bool{
	".jpg": true, ".jpeg": true, ".png": true, ".gif": true, ".webp": true,
}
var validNovelExts = map[string]bool{".txt": true, ".md": true}

func InitUpload(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Filename    string `json:"filename"`
		TotalChunks int    `json:"totalChunks"`
		FileType    string `json:"fileType"` // video | image | novel
		Category    string `json:"category"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Filename == "" {
		ErrJSON(w, 400, "filename required")
		return
	}

	ext := strings.ToLower(filepath.Ext(body.Filename))
	switch body.FileType {
	case "video":
		if !validVideoExts[ext] {
			ErrJSON(w, 400, "invalid video extension")
			return
		}
	case "image":
		if !validImageExts[ext] {
			ErrJSON(w, 400, "invalid image extension")
			return
		}
	case "novel":
		if !validNovelExts[ext] {
			ErrJSON(w, 400, "invalid novel extension")
			return
		}
	default:
		ErrJSON(w, 400, "fileType must be video|image|novel")
		return
	}

	id := uuid.New().String()
	tmpDir := filepath.Join(config.C.UploadTmpDir, id)
	os.MkdirAll(tmpDir, 0755)

	db.DB.Exec(`INSERT INTO upload_sessions(id,filename,total_chunks,file_type,category) VALUES(?,?,?,?,?)`,
		id, body.Filename, body.TotalChunks, body.FileType, body.Category)

	JSON(w, 200, map[string]string{"uploadId": id})
}

func UploadChunk(w http.ResponseWriter, r *http.Request) {
	r.ParseMultipartForm(20 << 20) // 20 MB
	uploadID := r.FormValue("uploadId")
	chunkIndex := r.FormValue("chunkIndex")

	if uploadID == "" || chunkIndex == "" {
		ErrJSON(w, 400, "uploadId and chunkIndex required")
		return
	}

	file, _, err := r.FormFile("chunk")
	if err != nil {
		ErrJSON(w, 400, "chunk file required")
		return
	}
	defer file.Close()

	idx, _ := strconv.Atoi(chunkIndex)
	tmpDir := filepath.Join(config.C.UploadTmpDir, uploadID)
	chunkPath := filepath.Join(tmpDir, fmt.Sprintf("chunk_%d", idx))

	out, err := os.Create(chunkPath)
	if err != nil {
		ErrJSON(w, 500, err.Error())
		return
	}
	defer out.Close()
	io.Copy(out, file)

	// Update uploaded list in DB
	var uploaded string
	db.DB.QueryRow("SELECT uploaded FROM upload_sessions WHERE id=?", uploadID).Scan(&uploaded)
	var indices []int
	json.Unmarshal([]byte(uploaded), &indices)
	indices = append(indices, idx)
	b, _ := json.Marshal(indices)
	db.DB.Exec("UPDATE upload_sessions SET uploaded=? WHERE id=?", string(b), uploadID)

	JSON(w, 200, map[string]bool{"ok": true})
}

func UploadStatus(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "uploadId")
	var filename, uploaded string
	var total int
	err := db.DB.QueryRow("SELECT filename, total_chunks, uploaded FROM upload_sessions WHERE id=?", id).
		Scan(&filename, &total, &uploaded)
	if err != nil {
		ErrJSON(w, 404, "not found")
		return
	}
	var indices []int
	json.Unmarshal([]byte(uploaded), &indices)
	progress := 0
	if total > 0 {
		progress = len(indices) * 100 / total
	}
	JSON(w, 200, map[string]any{
		"filename":       filename,
		"totalChunks":    total,
		"uploadedChunks": indices,
		"progress":       progress,
	})
}

func CompleteUpload(w http.ResponseWriter, r *http.Request) {
	var body struct {
		UploadID string `json:"uploadId"`
	}
	json.NewDecoder(r.Body).Decode(&body)
	if body.UploadID == "" {
		ErrJSON(w, 400, "uploadId required")
		return
	}

	var filename, fileType, category string
	var total int
	err := db.DB.QueryRow("SELECT filename, total_chunks, file_type, category FROM upload_sessions WHERE id=?", body.UploadID).
		Scan(&filename, &total, &fileType, &category)
	if err != nil {
		ErrJSON(w, 404, "upload session not found")
		return
	}

	// Determine destination directory
	var destDir string
	switch fileType {
	case "novel":
		destDir = config.C.NovelRoot
	default:
		destDir = filepath.Join(config.C.ContentRoot, category)
	}
	os.MkdirAll(destDir, 0755)

	destPath := filepath.Join(destDir, filename)
	// Avoid collision
	if _, err := os.Stat(destPath); err == nil {
		base := strings.TrimSuffix(filename, filepath.Ext(filename))
		ext := filepath.Ext(filename)
		for i := 1; ; i++ {
			destPath = filepath.Join(destDir, fmt.Sprintf("%s_%d%s", base, i, ext))
			if _, err := os.Stat(destPath); err != nil {
				break
			}
		}
	}

	// Merge chunks
	out, err := os.Create(destPath)
	if err != nil {
		ErrJSON(w, 500, "create dest: "+err.Error())
		return
	}
	defer out.Close()

	for i := 0; i < total; i++ {
		chunkPath := filepath.Join(config.C.UploadTmpDir, body.UploadID, fmt.Sprintf("chunk_%d", i))
		chunk, err := os.Open(chunkPath)
		if err != nil {
			ErrJSON(w, 500, fmt.Sprintf("chunk %d missing", i))
			return
		}
		io.Copy(out, chunk)
		chunk.Close()
	}
	out.Close()

	// Cleanup temp
	os.RemoveAll(filepath.Join(config.C.UploadTmpDir, body.UploadID))
	db.DB.Exec("DELETE FROM upload_sessions WHERE id=?", body.UploadID)

	// Post-process
	if fileType == "video" || fileType == "image" {
		go func() {
			services.ScanContent() // rescan to pick up new file
			if fileType == "video" {
				// Compute ID for new file
				rel, _ := filepath.Rel(config.C.ContentRoot, destPath)
				id := services.MediaID(rel)
				services.EnsureThumbnails(id, destPath)
				// Trigger AI classification
				services.ClassifyMedia(id)
			}
		}()
	}

	JSON(w, 200, map[string]any{"ok": true, "path": destPath, "filename": filepath.Base(destPath)})
}

func CancelUpload(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "uploadId")
	os.RemoveAll(filepath.Join(config.C.UploadTmpDir, id))
	db.DB.Exec("DELETE FROM upload_sessions WHERE id=?", id)
	JSON(w, 200, map[string]bool{"ok": true})
}

// FixThumbnails regenerates all video thumbnails.
func FixThumbnails(w http.ResponseWriter, r *http.Request) {
	go services.RegenerateAllThumbnails()
	JSON(w, 200, map[string]bool{"ok": true})
}

// helper for CompleteUpload timestamp
func init() {
	_ = time.Now() // ensure time import used
}
