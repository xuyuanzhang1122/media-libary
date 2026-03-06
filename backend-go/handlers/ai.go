package handlers

import (
	"encoding/json"
	"net/http"

	"media-server/services"
)

func ClassifyHandler(w http.ResponseWriter, r *http.Request) {
	var body struct {
		ImageURLs []string `json:"imageUrl"`
		Prompt    string   `json:"prompt"`
		VideoID   string   `json:"videoId"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		ErrJSON(w, 400, "bad body")
		return
	}
	result, err := services.ClassifyFromImages(body.ImageURLs, body.Prompt, body.VideoID)
	if err != nil {
		ErrJSON(w, 500, err.Error())
		return
	}
	JSON(w, 200, result)
}

func ReclassifyAll(w http.ResponseWriter, r *http.Request) {
	success, fail, skipped := services.ReclassifyAll()
	JSON(w, 200, map[string]any{
		"ok":           true,
		"successCount": success,
		"failCount":    fail,
		"skippedCount": skipped,
	})
}
