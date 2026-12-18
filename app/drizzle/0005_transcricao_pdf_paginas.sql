ALTER TABLE trabalhos ADD COLUMN tipo TEXT NOT NULL DEFAULT 'foto';
--> statement-breakpoint
ALTER TABLE trabalhos ADD COLUMN nome_arquivo TEXT;
--> statement-breakpoint
ALTER TABLE trabalhos ADD COLUMN total_paginas INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE paginas_trabalho (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  trabalho_id INTEGER NOT NULL,
  ordem INTEGER NOT NULL,
  pagina INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'aguardando',
  blob_key TEXT,
  extensao TEXT NOT NULL DEFAULT 'jpg',
  musicxml TEXT,
  titulo TEXT,
  erro TEXT,
  updated_at INTEGER NOT NULL
);
