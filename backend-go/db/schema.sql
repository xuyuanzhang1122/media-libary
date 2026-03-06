CREATE TABLE IF NOT EXISTS media (
    id          TEXT PRIMARY KEY,
    title       TEXT NOT NULL,
    path        TEXT NOT NULL,
    rel_path    TEXT NOT NULL,
    type        TEXT NOT NULL,
    category    TEXT DEFAULT '未分类',
    tags        TEXT DEFAULT '[]',
    description TEXT DEFAULT '',
    summary     TEXT DEFAULT '',
    thumbnail   TEXT DEFAULT '',
    locked      INTEGER DEFAULT 0,
    created_at  TEXT DEFAULT (datetime('now')),
    updated_at  TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS categories (
    name       TEXT PRIMARY KEY,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS feedback (
    video_id   TEXT PRIMARY KEY,
    category   TEXT,
    note       TEXT,
    title      TEXT,
    summary    TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS novel_summaries (
    filename   TEXT PRIMARY KEY,
    summary    TEXT,
    updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS config (
    key   TEXT PRIMARY KEY,
    value TEXT
);

CREATE TABLE IF NOT EXISTS upload_sessions (
    id           TEXT PRIMARY KEY,
    filename     TEXT,
    total_chunks INTEGER,
    uploaded     TEXT DEFAULT '[]',
    file_type    TEXT,
    category     TEXT,
    created_at   TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS hls_jobs (
    video_id   TEXT PRIMARY KEY,
    status     TEXT DEFAULT 'pending',
    m3u8_path  TEXT DEFAULT '',
    updated_at TEXT DEFAULT (datetime('now'))
);
