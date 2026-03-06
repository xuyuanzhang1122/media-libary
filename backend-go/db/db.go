package db

import (
	"database/sql"
	_ "embed"
	"fmt"
	"log/slog"

	_ "modernc.org/sqlite"
)

//go:embed schema.sql
var schema string

var DB *sql.DB

func Init(path string) error {
	var err error
	DB, err = sql.Open("sqlite", path+"?_journal=WAL&_timeout=5000&_fk=true")
	if err != nil {
		return fmt.Errorf("open sqlite: %w", err)
	}
	DB.SetMaxOpenConns(1) // SQLite single-writer
	if _, err = DB.Exec(schema); err != nil {
		return fmt.Errorf("migrate schema: %w", err)
	}
	slog.Info("SQLite ready", "path", path)
	return nil
}
