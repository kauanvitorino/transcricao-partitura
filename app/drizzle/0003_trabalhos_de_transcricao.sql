CREATE TABLE trabalhos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  status TEXT NOT NULL,
  blob_key TEXT,
  extensao TEXT NOT NULL,
  partitura_id INTEGER,
  erro TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
