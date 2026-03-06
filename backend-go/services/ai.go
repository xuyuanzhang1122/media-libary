package services

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	"media-server/config"
	"media-server/db"
)

type aiRequest struct {
	Model    string      `json:"model"`
	Messages []aiMessage `json:"messages"`
}
type aiMessage struct {
	Role    string    `json:"role"`
	Content []aiPart  `json:"content"`
}
type aiPart struct {
	Type     string    `json:"type"`
	Text     string    `json:"text,omitempty"`
	ImageURL *imageURL `json:"image_url,omitempty"`
}
type imageURL struct {
	URL string `json:"url"`
}
type aiResponse struct {
	Choices []struct {
		Message struct {
			Content string `json:"content"`
		} `json:"message"`
	} `json:"choices"`
}

func callAI(model, systemPrompt, userText string, images []string) (string, error) {
	if config.C.GrokAPIKey == "" {
		return "", fmt.Errorf("no API key configured")
	}

	parts := []aiPart{{Type: "text", Text: userText}}
	for _, img := range images {
		parts = append(parts, aiPart{Type: "image_url", ImageURL: &imageURL{URL: img}})
	}

	req := aiRequest{
		Model: model,
		Messages: []aiMessage{
			{Role: "system", Content: []aiPart{{Type: "text", Text: systemPrompt}}},
			{Role: "user", Content: parts},
		},
	}

	body, _ := json.Marshal(req)
	httpReq, _ := http.NewRequest("POST", config.C.GrokAPIBase, bytes.NewReader(body))
	httpReq.Header.Set("Authorization", "Bearer "+config.C.GrokAPIKey)
	httpReq.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 60 * time.Second}
	resp, err := client.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	data, _ := io.ReadAll(resp.Body)

	var res aiResponse
	if err := json.Unmarshal(data, &res); err != nil || len(res.Choices) == 0 {
		return "", fmt.Errorf("bad AI response: %s", string(data))
	}
	return res.Choices[0].Message.Content, nil
}

type ClassifyResult struct {
	Category string `json:"category"`
	Reason   string `json:"reason"`
	Summary  string `json:"summary"`
}

func classifyImages(imageURLs []string, customPrompt string) (*ClassifyResult, error) {
	if len(imageURLs) == 0 {
		return nil, fmt.Errorf("no images provided for classification")
	}

	// Build categories list
	rows, _ := db.DB.Query("SELECT name FROM categories")
	var cats []string
	if rows != nil {
		defer rows.Close()
		for rows.Next() {
			var n string
			rows.Scan(&n)
			cats = append(cats, n)
		}
	}
	if len(cats) == 0 {
		cats = config.C.Categories
	}

	// Fetch recent feedback examples
	fbRows, _ := db.DB.Query("SELECT video_id, category FROM feedback ORDER BY updated_at DESC LIMIT 6")
	var fbExamples []string
	if fbRows != nil {
		defer fbRows.Close()
		for fbRows.Next() {
			var vid, cat string
			fbRows.Scan(&vid, &cat)
			fbExamples = append(fbExamples, fmt.Sprintf("- %s → %s", vid, cat))
		}
	}

	systemPrompt := fmt.Sprintf(`You are a media classification assistant.
Allowed categories: %s
Respond ONLY with valid JSON: {"category":"...","reason":"...","summary":"..."}
Rules:
- Prioritize "18+" for any explicit/sexual/adult content
- Use exactly one of the allowed categories
- summary should be 1-2 sentences in Chinese
%s`,
		strings.Join(cats, ", "),
		func() string {
			if len(fbExamples) > 0 {
				return "User feedback examples:\n" + strings.Join(fbExamples, "\n")
			}
			return ""
		}(),
	)

	userText := "Please classify this media."
	if customPrompt != "" {
		userText = customPrompt
	}

	raw, err := callAI(config.C.GrokModel, systemPrompt, userText, imageURLs)
	if err != nil {
		return nil, err
	}

	// Parse JSON from response
	start := strings.Index(raw, "{")
	end := strings.LastIndex(raw, "}") + 1
	if start >= 0 && end > start {
		raw = raw[start:end]
	}

	var result ClassifyResult
	if err := json.Unmarshal([]byte(raw), &result); err != nil {
		return &ClassifyResult{Category: cats[len(cats)-1], Reason: raw, Summary: ""}, nil
	}
	return &result, nil
}

func fileToDataURL(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}

	contentType := mime.TypeByExtension(strings.ToLower(filepath.Ext(path)))
	if contentType == "" {
		contentType = "image/jpeg"
	}

	return "data:" + contentType + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

func mediaImageInputs(videoID string) ([]string, error) {
	var inputs []string
	for _, label := range []string{"mid", "front", "back", "custom"} {
		path := filepath.Join(config.C.ThumbnailDir, videoID+"_"+label+".jpg")
		if _, err := os.Stat(path); err == nil {
			dataURL, err := fileToDataURL(path)
			if err != nil {
				return nil, err
			}
			inputs = append(inputs, dataURL)
		}
	}
	return inputs, nil
}

// ClassifyMedia runs AI classification for a media item and updates DB.
func ClassifyMedia(id string) (*ClassifyResult, error) {
	var locked int
	db.DB.QueryRow("SELECT locked FROM media WHERE id=?", id).Scan(&locked)
	if locked == 1 {
		return nil, fmt.Errorf("media locked")
	}

	thumbs, err := mediaImageInputs(id)
	if err != nil {
		return nil, err
	}

	result, err := classifyImages(thumbs, "")
	if err != nil {
		slog.Warn("classify failed", "id", id, "err", err)
		return nil, err
	}

	tagsJSON, _ := json.Marshal([]string{})
	db.DB.Exec(`UPDATE media SET category=?, description=?, summary=?, tags=?, updated_at=? WHERE id=?`,
		result.Category, result.Reason, result.Summary, string(tagsJSON), time.Now().Format(time.RFC3339), id)
	return result, nil
}

// GenerateSummaryFromImage calls AI to generate a summary given a base64 image.
func GenerateSummaryFromImage(imageDataURL, filename string) (string, error) {
	prompt := fmt.Sprintf("为这个媒体文件「%s」生成一段简短的中文摘要，2-3句话。", filename)
	return callAI(config.C.GrokModel, "You are a media summary assistant.", prompt, []string{imageDataURL})
}

// ClassifyFromImages is the public API for the /api/classify endpoint.
func ClassifyFromImages(imageURLs []string, prompt, videoID string) (*ClassifyResult, error) {
	if len(imageURLs) == 0 && videoID != "" {
		var err error
		imageURLs, err = mediaImageInputs(videoID)
		if err != nil {
			return nil, err
		}
	}

	result, err := classifyImages(imageURLs, prompt)
	if err != nil {
		return nil, err
	}
	if videoID != "" {
		db.DB.Exec("UPDATE media SET category=?, description=?, summary=?, updated_at=? WHERE id=?",
			result.Category, result.Reason, result.Summary, time.Now().Format(time.RFC3339), videoID)
	}
	return result, nil
}

// ReclassifyAll re-classifies all unlocked media items.
func ReclassifyAll() (success, fail, skipped int) {
	rows, err := db.DB.Query("SELECT id FROM media WHERE locked=0")
	if err != nil {
		return
	}
	defer rows.Close()

	var ids []string
	for rows.Next() {
		var id string
		rows.Scan(&id)
		ids = append(ids, id)
	}

	for _, id := range ids {
		if _, err := ClassifyMedia(id); err != nil {
			fail++
			continue
		}
		success++
	}
	return
}

// SummarizeText generates a marketing-style novel summary via AI.
func SummarizeText(filename, text string) (string, error) {
	systemPrompt := "你是一个小说摘要助手，用有趣的中文写营销风格的简介，包含精彩引用。"
	userText := fmt.Sprintf("请为以下小说「%s」写一段引人入胜的简介（3-5句话）：\n\n%s", filename, text)
	return callAI(config.C.NovelSummaryModel, systemPrompt, userText, nil)
}
