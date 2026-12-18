import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Coleções de partituras (ex.: "Vivaldi"). A coleção do Hinário 5 é
// permanente (tipo "hinario", criada na migração): as cópias editáveis
// dos hinos moram nela e nunca aparecem em Minhas transcrições.
// Excluir uma coleção do usuário não apaga as peças: elas voltam a
// avulsas (colecao_id null).
export const colecoes = sqliteTable("colecoes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  nome: text("nome").notNull(),
  tipo: text("tipo", { enum: ["usuario", "hinario"] })
    .notNull()
    .$defaultFn(() => "usuario" as const),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Partituras transcritas (foto ou exemplo) com o MusicXML editável.
// A foto enviada NÃO é guardada: só o resultado da transcrição.
// colecaoId null = peça avulsa (Minhas transcrições); com coleção, a
// peça aparece somente dentro dela.
export const partituras = sqliteTable("partituras", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  titulo: text("titulo").notNull(),
  musicxml: text("musicxml").notNull(),
  origem: text("origem", { enum: ["foto", "exemplo", "pdf", "hinario", "importado", "criada"] }).notNull(),
  colecaoId: integer("colecao_id"),
  // Quando a partitura é a cópia editável de uma peça do Hinário 5,
  // guarda o número dela ("1".."480", "C-1".."C-6") para reabrir a
  // mesma cópia com as edições do usuário, sem tocar na principal.
  hinarioNumero: text("hinario_numero"),
  // Cópia editável de uma variante nomeada do hino (outra tonalidade,
  // arranjo etc.): null = cópia da principal. Variante nunca vira a
  // principal; editar a cópia dela atualiza só a variante.
  hinarioVarianteId: integer("hinario_variante_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Diário de estudo: sessões registradas pelo usuário.
export const sessoesEstudo = sqliteTable("sessoes_estudo", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  partituraId: integer("partitura_id"),
  titulo: text("titulo").notNull(),
  trecho: text("trecho").notNull(),
  minutos: integer("minutos").notNull(),
  bpmAlcancado: integer("bpm_alcancado"),
  nota: text("nota"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Trechos marcados como difíceis, para revisão.
export const trechosDificeis = sqliteTable("trechos_dificeis", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  partituraId: integer("partitura_id"),
  titulo: text("titulo").notNull(),
  compassoInicio: integer("compasso_inicio").notNull(),
  compassoFim: integer("compasso_fim").notNull(),
  nota: text("nota"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Trabalho de transcrição em andamento: a foto fica como blob temporário
// (apagada ao concluir) enquanto o agente roda o motor OMR local.
// No PDF, as páginas escolhidas são renderizadas no aparelho e enviadas
// uma a uma (status "recebendo"); depois o motor transcreve página a
// página e o cliente junta o resultado numa partitura só.
export const trabalhos = sqliteTable("trabalhos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  status: text("status", {
    enum: ["recebendo", "aguardando", "pronta", "erro"],
  }).notNull(),
  tipo: text("tipo", { enum: ["foto", "pdf"] })
    .notNull()
    .$defaultFn(() => "foto" as const),
  nomeArquivo: text("nome_arquivo"),
  // Coleção de destino escolhida antes de transcrever (null = avulsa).
  colecaoId: integer("colecao_id"),
  totalPaginas: integer("total_paginas")
    .notNull()
    .$defaultFn(() => 1),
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

// Página de um trabalho de PDF: imagem temporária (blob apagado ao
// concluir a página) e o MusicXML lido pelo motor, até o cliente juntar
// as páginas e finalizar o trabalho (aí estas linhas são apagadas).
export const paginasTrabalho = sqliteTable("paginas_trabalho", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  trabalhoId: integer("trabalho_id").notNull(),
  ordem: integer("ordem").notNull(),
  pagina: integer("pagina").notNull(),
  status: text("status", { enum: ["aguardando", "pronta", "erro"] })
    .notNull()
    .$defaultFn(() => "aguardando" as const),
  blobKey: text("blob_key"),
  extensao: text("extensao")
    .notNull()
    .$defaultFn(() => "jpg"),
  musicxml: text("musicxml"),
  titulo: text("titulo"),
  erro: text("erro"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Biblioteca pessoal do Hinário 5 (480 hinos + 6 coros), importada em
// lotes a partir das fontes estruturadas do Guia Musical. Guarda o
// MusicXML principal de cada peça (4 vozes de cordas) e os metadados;
// abrir uma peça cria/reaproveita a cópia editável em `partituras`.
// Ao corrigir uma incerteza, o usuário salva a cópia como principal
// (substitui esta linha, retira a marca de revisão e registra
// baseAtualizadaEm). Variante nomeada é outra versão do hino e
// nunca substitui esta principal.
export const hinario = sqliteTable("hinario", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  numero: text("numero").notNull().unique(),
  ordem: integer("ordem").notNull(),
  titulo: text("titulo").notNull(),
  compositor: text("compositor").notNull(),
  bpmFaixa: text("bpm_faixa").notNull(),
  bpm: integer("bpm"),
  tonalidade: text("tonalidade").notNull(),
  ocasiao: text("ocasiao").notNull(),
  expressao: text("expressao").notNull(),
  compassos: integer("compassos").notNull(),
  musicxml: text("musicxml").notNull(),
  // Marca de revisão da base corrigida pelo Cordas impresso, para o
  // usuário conferir/arrumar: "divergencia" (soprano divergente sem
  // chute: 231, 233, 235, 248, 342, 393) ou "incerteza" (âncora,
  // tamanho de vírgula ou atribuição de voz registrada). O texto é o
  // registro do relatório da leitura nota a nota.
  revisaoNivel: text("revisao_nivel", {
    enum: ["divergencia", "incerteza"],
  }),
  revisaoNota: text("revisao_nota"),
  // Quando o usuário salvou uma correção como partitura principal:
  // histórico mínimo da base por peça. Variante nunca grava aqui.
  // Peça com esta data não é sobrescrita pela reimportação da base
  // corrigida, para a incerteza já resolvida não voltar.
  baseAtualizadaEm: integer("base_atualizada_em", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Variantes nomeadas de uma peça do Hinário 5: outra versão do
// mesmo hino (outra tonalidade, arranjo etc.), guardada junto a ele.
// Variante nunca vira a principal e não toca na marca de incerteza
// dela; abre numa cópia editável própria (partituras com
// hinario_variante_id), tocável e exportável como qualquer partitura.
export const hinarioVariantes = sqliteTable("hinario_variantes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  numero: text("numero").notNull(),
  nome: text("nome").notNull(),
  titulo: text("titulo").notNull(),
  compassos: integer("compassos").notNull(),
  musicxml: text("musicxml").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
