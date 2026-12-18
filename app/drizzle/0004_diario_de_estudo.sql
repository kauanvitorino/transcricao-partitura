CREATE TABLE sessoes_estudo (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partitura_id INTEGER,
  titulo TEXT NOT NULL,
  trecho TEXT NOT NULL,
  minutos INTEGER NOT NULL,
  bpm_alcancado INTEGER,
  nota TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE trechos_dificeis (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  partitura_id INTEGER,
  titulo TEXT NOT NULL,
  compasso_inicio INTEGER NOT NULL,
  compasso_fim INTEGER NOT NULL,
  nota TEXT,
  created_at INTEGER NOT NULL
);
