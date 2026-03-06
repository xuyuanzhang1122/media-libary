package handlers

import (
	"encoding/json"
	"net/http"

	"media-server/db"

	"github.com/go-chi/chi/v5"
)

func ListCategories(w http.ResponseWriter, r *http.Request) {
	rows, err := db.DB.Query("SELECT name FROM categories ORDER BY created_at")
	if err != nil {
		ErrJSON(w, 500, err.Error())
		return
	}
	defer rows.Close()
	items := []string{}
	for rows.Next() {
		var n string
		rows.Scan(&n)
		items = append(items, n)
	}
	JSON(w, 200, map[string]any{"items": items})
}

func AddCategory(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" {
		ErrJSON(w, 400, "name required")
		return
	}
	_, err := db.DB.Exec("INSERT OR IGNORE INTO categories(name) VALUES(?)", body.Name)
	if err != nil {
		ErrJSON(w, 500, err.Error())
		return
	}
	JSON(w, 200, map[string]bool{"ok": true})
}

func DeleteCategory(w http.ResponseWriter, r *http.Request) {
	name := chi.URLParam(r, "name")
	db.DB.Exec("DELETE FROM categories WHERE name=?", name)
	JSON(w, 200, map[string]bool{"ok": true})
}
