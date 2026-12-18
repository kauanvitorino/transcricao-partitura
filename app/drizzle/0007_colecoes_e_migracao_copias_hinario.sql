CREATE TABLE colecoes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nome TEXT NOT NULL,
  tipo TEXT NOT NULL DEFAULT 'usuario',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE partituras ADD COLUMN colecao_id INTEGER;
--> statement-breakpoint
ALTER TABLE trabalhos ADD COLUMN colecao_id INTEGER;
--> statement-breakpoint
INSERT INTO colecoes (nome, tipo, created_at, updated_at)
VALUES ('Hinário 5', 'hinario', CAST(strftime('%s', 'now') AS INTEGER) * 1000, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
--> statement-breakpoint
UPDATE partituras
SET colecao_id = (SELECT id FROM colecoes WHERE tipo = 'hinario' LIMIT 1)
WHERE origem = 'hinario';
