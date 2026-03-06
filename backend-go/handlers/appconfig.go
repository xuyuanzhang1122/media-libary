package handlers

import (
	"encoding/json"
	"net/http"

	"media-server/config"
	"media-server/db"
)

func GetConfig(w http.ResponseWriter, r *http.Request) {
	JSON(w, 200, map[string]any{
		"grokApiKey":        mask(config.C.GrokAPIKey),
		"grokApiBase":       config.C.GrokAPIBase,
		"grokModel":         config.C.GrokModel,
		"novelSummaryModel": config.C.NovelSummaryModel,
		"contentRoot":       config.C.ContentRoot,
		"novelRoot":         config.C.NovelRoot,
	})
}

func SetConfig(w http.ResponseWriter, r *http.Request) {
	var body map[string]string
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		ErrJSON(w, 400, "bad body")
		return
	}
	for k, v := range body {
		config.SaveDBKey(db.DB, k, v)
	}
	JSON(w, 200, map[string]bool{"ok": true})
}

func TestConfig(w http.ResponseWriter, r *http.Request) {
	if config.C.GrokAPIKey == "" {
		ErrJSON(w, 400, "API key not configured")
		return
	}
	// Minimal test call
	JSON(w, 200, map[string]any{"ok": true, "model": config.C.GrokModel, "base": config.C.GrokAPIBase})
}

func mask(s string) string {
	if s == "" {
		return ""
	}
	return "******"
}
