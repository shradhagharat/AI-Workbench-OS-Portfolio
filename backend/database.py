import sqlite3
from contextlib import contextmanager
from pathlib import Path


@contextmanager
def connect(path: Path):
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def initialize(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with connect(path) as connection:
        connection.execute("""
            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                filename TEXT NOT NULL,
                file_type TEXT NOT NULL,
                size_bytes INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                content BLOB NOT NULL
            )
        """)
        connection.execute("""
            CREATE TABLE IF NOT EXISTS provider_preferences (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                provider TEXT NOT NULL,
                model TEXT NOT NULL
            )
        """)
        connection.executescript("""
            CREATE TABLE IF NOT EXISTS document_passages (
                id INTEGER PRIMARY KEY,
                document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
                ordinal INTEGER NOT NULL,
                page_number INTEGER,
                section INTEGER NOT NULL,
                text TEXT NOT NULL,
                UNIQUE(document_id, ordinal)
            );
            CREATE VIRTUAL TABLE IF NOT EXISTS passage_search USING fts5(
                text, content='document_passages', content_rowid='id', tokenize='porter unicode61'
            );
            CREATE TRIGGER IF NOT EXISTS passage_insert AFTER INSERT ON document_passages BEGIN
                INSERT INTO passage_search(rowid, text) VALUES (new.id, new.text);
            END;
            CREATE TRIGGER IF NOT EXISTS passage_delete AFTER DELETE ON document_passages BEGIN
                INSERT INTO passage_search(passage_search, rowid, text) VALUES ('delete', old.id, old.text);
            END;
            CREATE TABLE IF NOT EXISTS knowledge_answers (
                id TEXT PRIMARY KEY,
                question TEXT NOT NULL,
                answer TEXT NOT NULL,
                sufficient INTEGER NOT NULL,
                citations TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS creator_drafts (
                id TEXT PRIMARY KEY,
                topic TEXT NOT NULL,
                content_type TEXT NOT NULL,
                instructions TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS automation_runs (
                id TEXT PRIMARY KEY,
                document_id TEXT NOT NULL,
                filename TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
                created_at TEXT NOT NULL,
                started_at TEXT,
                finished_at TEXT,
                result TEXT,
                partial_context INTEGER NOT NULL DEFAULT 0,
                error TEXT
            );
            CREATE UNIQUE INDEX IF NOT EXISTS automation_active_document
            ON automation_runs(document_id) WHERE status IN ('pending', 'running');
            CREATE TABLE IF NOT EXISTS agent_runs (
                id TEXT PRIMARY KEY,
                task TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
                created_at TEXT NOT NULL,
                finished_at TEXT,
                activity TEXT NOT NULL DEFAULT '[]',
                citations TEXT NOT NULL DEFAULT '[]',
                answer TEXT,
                error TEXT,
                error_status INTEGER
            );
            CREATE TABLE IF NOT EXISTS agent_approvals (
                id TEXT PRIMARY KEY,
                run_id TEXT NOT NULL UNIQUE REFERENCES agent_runs(id),
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
                created_at TEXT NOT NULL,
                decided_at TEXT,
                draft_id TEXT UNIQUE REFERENCES creator_drafts(id)
            );
            CREATE TABLE IF NOT EXISTS voice_turns (
                id TEXT PRIMARY KEY,
                transcript TEXT NOT NULL,
                reply TEXT NOT NULL,
                created_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS voice_state (
                id INTEGER PRIMARY KEY CHECK (id = 1),
                revision INTEGER NOT NULL
            );
            INSERT OR IGNORE INTO voice_state (id, revision) VALUES (1, 0);
        """)


def selected_model(path: Path) -> str:
    from gemini import DEFAULT_MODEL

    with connect(path) as connection:
        row = connection.execute("SELECT model FROM provider_preferences WHERE id = 1").fetchone()
    return row["model"] if row else DEFAULT_MODEL
