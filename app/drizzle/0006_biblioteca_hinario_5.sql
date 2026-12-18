CREATE TABLE hinario (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero TEXT NOT NULL UNIQUE,
  ordem INTEGER NOT NULL,
  titulo TEXT NOT NULL,
  compositor TEXT NOT NULL,
  bpm_faixa TEXT NOT NULL,
  bpm INTEGER,
  tonalidade TEXT NOT NULL,
  ocasiao TEXT NOT NULL,
  expressao TEXT NOT NULL,
  compassos INTEGER NOT NULL,
  musicxml TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE partituras ADD COLUMN hinario_numero TEXT;
