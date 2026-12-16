import { defineAction, z, type ActionsModule } from "@hatch/space-sdk";
import { desc, eq } from "drizzle-orm";
import * as schema from "./schema";

// Arquitetura da transcrição: a ação não alcança o motor OMR local
// (sandbox), então ela guarda a foto como blob temporário e dispara uma
// tarefa do agente (ctx.agent.spawnTask), que roda o homr na VM e devolve
// o MusicXML chamando concluirTranscricao. A tela consulta
// statusTranscricao até ficar pronta. A foto é apagada ao concluir.

const partituraResponse = z.object({
  id: z.number(),
  titulo: z.string(),
  musicxml: z.string(),
  origem: z.enum(["foto", "exemplo"]),
  updatedAt: z.string(),
});

function tituloDoXml(musicxml: string, fallback: string): string {
  const titulo = musicxml
    .match(/<work-title>([^<]*)<\/work-title>/)?.[1]
    ?.trim();
  return titulo && titulo.length > 0 ? titulo : fallback;
}

function instrucoesMotor(
  trabalhoId: number,
  blobKey: string,
  extensao: string,
): string {
  return [
    `Transcreva uma foto de partitura impressa com o motor OMR local (homr) para o aplicativo "Transcrição de Partitura" (slug transcricao-de-partitura). É o trabalho de transcrição nº ${trabalhoId}.`,
    ``,
    `1. A foto enviada pelo usuário está guardada como blob temporário do aplicativo, chave "${blobKey}". Para localizar o arquivo: consulte o índice com sqlite3 ~/workspace/ts-spaces/transcricao-de-partitura/blobs/index.sqlite "SELECT object_id FROM blobs WHERE key='${blobKey}';" — o arquivo é ~/workspace/ts-spaces/transcricao-de-partitura/blobs/objects/<dois primeiros caracteres do object_id>/<object_id>. Copie esse arquivo para ~/workspace/omr-app/tmp/foto-trabalho-${trabalhoId}.${extensao}. Não exiba a foto, não a copie para nenhum outro lugar e não guarde cópias além dessa temporária.`,
    ``,
    `2. Rode o motor (leva de 1 a 2 minutos; aguarde terminar, sem interromper):`,
    `~/workspace/omr-app/venv-homr/bin/python ~/workspace/omr-app/transcrever.py ~/workspace/omr-app/tmp/foto-trabalho-${trabalhoId}.${extensao} ~/workspace/omr-app/tmp/saida-trabalho-${trabalhoId}.musicxml --apagar`,
    `A saída é um JSON. Com o arquivo de saída informado, o JSON traz {"ok": true, "titulo": "...", "arquivo": "..."} sem o MusicXML no corpo.`,
    ``,
    `3. Se ok for true, chame a ação concluirTranscricao do aplicativo com os argumentos: {"trabalhoId": ${trabalhoId}, "ok": true, "titulo": <titulo do JSON>, "musicxmlBase64": {"$file": "/home/hatch/workspace/omr-app/tmp/saida-trabalho-${trabalhoId}.musicxml"}}. Passe o arquivo com $file exatamente assim, sem ler nem reescrever o MusicXML você mesmo. Depois da chamada, apague o arquivo saida-trabalho-${trabalhoId}.musicxml.`,
    ``,
    `4. Se ok for false, ou qualquer etapa falhar, chame concluirTranscricao com {"trabalhoId": ${trabalhoId}, "ok": false, "erro": "<mensagem curta e clara em português para o usuário>"}.`,
    ``,
    `Não invente, não corrija e não complete notas: entregue exatamente o que o motor leu. Se não conseguir localizar a foto nos blobs, conclua com ok false explicando isso no erro.`,
  ].join("\n");
}

export const Actions = {
  iniciarTranscricao: defineAction({
    description:
      "Recebe a foto da partitura, guarda temporariamente e dispara a transcrição com o motor OMR local; devolve o id do trabalho para acompanhar o status.",
    request: z.object({
      imagemBase64: z.string().min(100).max(16_000_000),
      extensao: z.enum(["jpg", "png", "webp"]),
    }),
    response: z.object({ trabalhoId: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const blobKey = `foto-pendente/${crypto.randomUUID()}.${args.extensao}`;
      const bytes = Uint8Array.from(atob(args.imagemBase64), (c) =>
        c.charCodeAt(0),
      );
      await ctx.blobs.put(blobKey, bytes, {
        contentType:
          args.extensao === "png"
            ? "image/png"
            : args.extensao === "webp"
              ? "image/webp"
              : "image/jpeg",
      });
      const [trabalho] = await db
        .insert(schema.trabalhos)
        .values({ status: "aguardando", blobKey, extensao: args.extensao })
        .returning();
      if (!trabalho) throw new Error("Não consegui iniciar a transcrição.");
      const tarefa = await ctx.agent.spawnTask(
        instrucoesMotor(trabalho.id, blobKey, args.extensao),
        {
          expectsAction: "concluirTranscricao",
          dedupeKey: `transcricao-${trabalho.id}`,
        },
      );
      if (!tarefa.ok) {
        await db
          .update(schema.trabalhos)
          .set({
            status: "erro",
            erro: "Não consegui acionar o motor de transcrição. Tente de novo.",
            updatedAt: new Date(),
          })
          .where(eq(schema.trabalhos.id, trabalho.id));
        await ctx.blobs.delete(blobKey).catch(() => undefined);
        throw new Error(
          `Não consegui acionar o motor de transcrição. Tente de novo. (detalhe: ${tarefa.error})`,
        );
      }
      return { trabalhoId: trabalho.id };
    },
  }),

  statusTranscricao: defineAction({
    description:
      "Consulta o andamento de um trabalho de transcrição; quando pronto, devolve a partitura transcrita.",
    request: z.object({ trabalhoId: z.number().int().positive() }),
    response: z.object({
      status: z.enum(["aguardando", "pronta", "erro"]),
      erro: z.string().nullable(),
      partitura: partituraResponse.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [trabalho] = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.id, args.trabalhoId))
        .limit(1);
      if (!trabalho) {
        return {
          status: "erro" as const,
          erro: "Trabalho de transcrição não encontrado.",
          partitura: null,
        };
      }
      if (trabalho.status === "pronta" && trabalho.partituraId) {
        const [row] = await db
          .select()
          .from(schema.partituras)
          .where(eq(schema.partituras.id, trabalho.partituraId))
          .limit(1);
        if (row) {
          return {
            status: "pronta" as const,
            erro: null,
            partitura: {
              id: row.id,
              titulo: row.titulo,
              musicxml: row.musicxml,
              origem: row.origem,
              updatedAt: row.updatedAt.toISOString(),
            },
          };
        }
      }
      return {
        status: trabalho.status,
        erro: trabalho.erro,
        partitura: null,
      };
    },
  }),

  concluirTranscricao: defineAction({
    description:
      "Recebe o resultado do motor OMR (MusicXML em base64 via arquivo, ou erro), salva a partitura transcrita e apaga a foto temporária.",
    request: z.object({
      trabalhoId: z.number().int().positive(),
      ok: z.boolean(),
      titulo: z.string().max(300).optional(),
      musicxmlBase64: z.string().max(4_000_000).optional(),
      musicxmlTexto: z.string().max(2_000_000).optional(),
      erro: z.string().max(1000).optional(),
    }),
    response: z.object({
      status: z.enum(["pronta", "erro"]),
      partituraId: z.number().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [trabalho] = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.id, args.trabalhoId))
        .limit(1);
      if (!trabalho) throw new Error("Trabalho de transcrição não encontrado.");
      if (trabalho.status === "pronta") {
        return { status: "pronta" as const, partituraId: trabalho.partituraId };
      }

      let musicxml: string | null = null;
      if (args.ok && args.musicxmlTexto) {
        musicxml = args.musicxmlTexto;
      } else if (args.ok && args.musicxmlBase64) {
        const binario = atob(args.musicxmlBase64);
        const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
        musicxml = new TextDecoder("utf-8").decode(bytes);
      }

      if (trabalho.blobKey) {
        await ctx.blobs.delete(trabalho.blobKey).catch(() => undefined);
      }

      if (!args.ok || !musicxml || !musicxml.includes("<score-partwise")) {
        await db
          .update(schema.trabalhos)
          .set({
            status: "erro",
            blobKey: null,
            erro:
              args.erro?.trim() ||
              "O motor não conseguiu ler esta imagem. Tente foto reta, bem iluminada, só da partitura impressa.",
            updatedAt: new Date(),
          })
          .where(eq(schema.trabalhos.id, trabalho.id));
        ctx.invalidateQueries();
        return { status: "erro" as const, partituraId: null };
      }

      const titulo = tituloDoXml(
        musicxml,
        args.titulo?.trim() || "Partitura transcrita",
      );
      const [row] = await db
        .insert(schema.partituras)
        .values({ titulo, musicxml, origem: "foto" })
        .returning();
      if (!row) throw new Error("Não consegui salvar a transcrição.");
      await db
        .update(schema.trabalhos)
        .set({
          status: "pronta",
          blobKey: null,
          partituraId: row.id,
          erro: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.trabalhos.id, trabalho.id));
      ctx.invalidateQueries();
      return { status: "pronta" as const, partituraId: row.id };
    },
  }),

  criarPartitura: defineAction({
    description:
      "Cria (ou reaproveita, no caso do exemplo) uma partitura a partir de um MusicXML já pronto, como a transcrição de exemplo embutida no aplicativo.",
    request: z.object({
      titulo: z.string().trim().min(1).max(200),
      musicxml: z.string().min(50).max(2_000_000),
      origem: z.enum(["foto", "exemplo"]),
    }),
    response: partituraResponse.extend({ reaproveitado: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      if (args.origem === "exemplo") {
        const [existente] = await db
          .select()
          .from(schema.partituras)
          .where(eq(schema.partituras.origem, "exemplo"))
          .orderBy(desc(schema.partituras.updatedAt))
          .limit(1);
        if (existente) {
          return {
            id: existente.id,
            titulo: existente.titulo,
            musicxml: existente.musicxml,
            origem: existente.origem,
            updatedAt: existente.updatedAt.toISOString(),
            reaproveitado: true,
          };
        }
      }
      const [row] = await db
        .insert(schema.partituras)
        .values({
          titulo: args.titulo,
          musicxml: args.musicxml,
          origem: args.origem,
        })
        .returning();
      if (!row) throw new Error("Não consegui salvar a partitura.");
      ctx.invalidateQueries();
      return {
        id: row.id,
        titulo: row.titulo,
        musicxml: row.musicxml,
        origem: row.origem,
        updatedAt: row.updatedAt.toISOString(),
        reaproveitado: false,
      };
    },
  }),

  listarPartituras: defineAction({
    description: "Lista as transcrições salvas, da mais recente para a mais antiga.",
    request: z.object({}),
    response: z.object({
      partituras: z.array(
        z.object({
          id: z.number(),
          titulo: z.string(),
          origem: z.enum(["foto", "exemplo"]),
          updatedAt: z.string(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({
          id: schema.partituras.id,
          titulo: schema.partituras.titulo,
          origem: schema.partituras.origem,
          updatedAt: schema.partituras.updatedAt,
        })
        .from(schema.partituras)
        .orderBy(desc(schema.partituras.updatedAt));
      return {
        partituras: rows.map((r) => ({
          id: r.id,
          titulo: r.titulo,
          origem: r.origem,
          updatedAt: r.updatedAt.toISOString(),
        })),
      };
    },
  }),

  obterPartitura: defineAction({
    description: "Abre uma transcrição salva pelo id.",
    request: z.object({ id: z.number().int().positive() }),
    response: partituraResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.id, args.id))
        .limit(1);
      if (!row) throw new Error("Transcrição não encontrada.");
      return {
        id: row.id,
        titulo: row.titulo,
        musicxml: row.musicxml,
        origem: row.origem,
        updatedAt: row.updatedAt.toISOString(),
      };
    },
  }),

  salvarPartitura: defineAction({
    description:
      "Salva as edições (título e MusicXML) de uma transcrição existente.",
    request: z.object({
      id: z.number().int().positive(),
      titulo: z.string().trim().min(1).max(200),
      musicxml: z.string().min(50).max(2_000_000),
    }),
    response: z.object({ id: z.number(), updatedAt: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db
        .update(schema.partituras)
        .set({ titulo: args.titulo, musicxml: args.musicxml, updatedAt: new Date() })
        .where(eq(schema.partituras.id, args.id))
        .returning();
      if (!row) throw new Error("Transcrição não encontrada para salvar.");
      ctx.invalidateQueries();
      return { id: row.id, updatedAt: row.updatedAt.toISOString() };
    },
  }),

  excluirPartitura: defineAction({
    description: "Exclui uma transcrição salva.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.partituras)
        .where(eq(schema.partituras.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),
} satisfies ActionsModule;
