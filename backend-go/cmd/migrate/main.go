// migrate reads the old Node.js JSON data files and imports them into SQLite.
// Usage: ./migrate --data <old-data-dir> --db <media.db>
package main

import (
	"database/sql"
	"encoding/json"
	"flag"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"
)

func main() {
	oldDataDir := flag.String("data", "./data", "Path to old Node.js data/ directory (containing categories.json, feedback.json, config.json, novel_summaries.json)")
	dbPath := flag.String("db", "./data/media.db", "Path to target SQLite database")
	flag.Parse()

	db, err := sql.Open("sqlite", *dbPath+"?_journal=WAL")
	if err != nil {
		log.Fatal("open db:", err)
	}
	defer db.Close()

	migratCategories(db, *oldDataDir)
	migrateFeedback(db, *oldDataDir)
	migrateConfig(db, *oldDataDir)
	migrateNovelSummaries(db, *oldDataDir)
	fmt.Println("Migration complete.")
}

func readJSON(dir, name string, v any) error {
	data, err := os.ReadFile(filepath.Join(dir, name))
	if err != nil {
		return err
	}
	return json.Unmarshal(data, v)
}

func migratCategories(db *sql.DB, dir string) {
	var cats []string
	if err := readJSON(dir, "categories.json", &cats); err != nil {
		fmt.Println("categories.json:", err)
		return
	}
	now := time.Now().Format(time.RFC3339)
	for _, c := range cats {
		db.Exec("INSERT OR IGNORE INTO categories(name,created_at) VALUES(?,?)", c, now)
	}
	fmt.Printf("Imported %d categories\n", len(cats))
}

func migrateFeedback(db *sql.DB, dir string) {
	var feedbacks map[string]struct {
		Category  string `json:"category"`
		Note      string `json:"note"`
		Title     string `json:"title"`
		Summary   string `json:"summary"`
		UpdatedAt string `json:"updatedAt"`
	}
	if err := readJSON(dir, "feedback.json", &feedbacks); err != nil {
		fmt.Println("feedback.json:", err)
		return
	}
	count := 0
	for id, fb := range feedbacks {
		db.Exec(`INSERT OR REPLACE INTO feedback(video_id,category,note,title,summary,updated_at) VALUES(?,?,?,?,?,?)`,
			id, fb.Category, fb.Note, fb.Title, fb.Summary, fb.UpdatedAt)
		// Lock the corresponding media item
		db.Exec("UPDATE media SET locked=1, category=? WHERE id=?", fb.Category, id)
		count++
	}
	fmt.Printf("Imported %d feedback entries\n", count)
}

func migrateConfig(db *sql.DB, dir string) {
	var cfg map[string]string
	if err := readJSON(dir, "config.json", &cfg); err != nil {
		fmt.Println("config.json:", err)
		return
	}
	keyMap := map[string]string{
		"grokApiKey":        "grokApiKey",
		"grokApiBase":       "grokApiBase",
		"grokModel":         "grokModel",
		"novelSummaryModel": "novelSummaryModel",
	}
	count := 0
	for oldKey, newKey := range keyMap {
		if v, ok := cfg[oldKey]; ok && v != "" {
			db.Exec("INSERT OR REPLACE INTO config(key,value) VALUES(?,?)", newKey, v)
			count++
		}
	}
	fmt.Printf("Imported %d config keys\n", count)
}

func migrateNovelSummaries(db *sql.DB, dir string) {
	var summaries map[string]string
	if err := readJSON(dir, "novel_summaries.json", &summaries); err != nil {
		fmt.Println("novel_summaries.json:", err)
		return
	}
	now := time.Now().Format(time.RFC3339)
	count := 0
	for filename, summary := range summaries {
		db.Exec("INSERT OR REPLACE INTO novel_summaries(filename,summary,updated_at) VALUES(?,?,?)",
			filename, summary, now)
		count++
	}
	fmt.Printf("Imported %d novel summaries\n", count)
}
