package handlers

import (
	"encoding/json"
	"net/http"
	"time"

	"media-server/db"
)

func SubmitFeedback(w http.ResponseWriter, r *http.Request) {
	var body struct {
		VideoID  string `json:"videoId"`
		Category string `json:"category"`
		Note     string `json:"note"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.VideoID == "" {
		ErrJSON(w, 400, "videoId required")
		return
	}

	now := time.Now().Format(time.RFC3339)
	db.DB.Exec(`INSERT INTO feedback(video_id, category, note, updated_at)
		VALUES(?,?,?,?)
		ON CONFLICT(video_id) DO UPDATE SET category=excluded.category, note=excluded.note, updated_at=excluded.updated_at`,
		body.VideoID, body.Category, body.Note, now)

	// Lock the media item from AI reclassification
	db.DB.Exec("UPDATE media SET category=?, locked=1, updated_at=? WHERE id=?",
		body.Category, now, body.VideoID)

	JSON(w, 200, map[string]bool{"ok": true})
}
