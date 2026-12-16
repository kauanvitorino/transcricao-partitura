import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Partituras transcritas (foto ou exemplo) com o MusicXML editável.
// A foto enviada NÃO é guardada: só o resultado da transcrição.
export const partituras = sqliteTable("partituras", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  titulo: text("titulo").notNull(),
  musicxml: text("musicxml").notNull(),
  origem: text("origem", { enum: ["foto", "exemplo"] }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Trabalho de transcrição em andamento: a foto fica como blob temporário
// (apagada ao concluir) enquanto o agente roda o motor OMR local.
export const trabalhos = sqliteTable("trabalhos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  status: text("status", { enum: ["aguardando", "pronta", "erro"] }).notNull(),
  blobKey: text("blob_key"),
  extensao: text("extensao").notNull(),
  partituraId: integer("partitura_id"),
  erro: text("erro"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
