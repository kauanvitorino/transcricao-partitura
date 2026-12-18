ALTER TABLE hinario ADD COLUMN base_atualizada_em INTEGER;
--> statement-breakpoint
CREATE TABLE hinario_variantes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  numero TEXT NOT NULL,
  nome TEXT NOT NULL,
  titulo TEXT NOT NULL,
  compassos INTEGER NOT NULL,
  musicxml TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX hinario_variantes_numero_idx ON hinario_variantes (numero);
--> statement-breakpoint
ALTER TABLE partituras ADD COLUMN hinario_variante_id INTEGER;
