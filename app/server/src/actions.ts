import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import * as schema from "./schema";

// Arquitetura da transcrição: a ação não alcança o motor OMR local
// (sandbox), então ela guarda a foto como blob temporário e dispara uma
// tarefa do agente (ctx.agent.spawnTask), que roda o homr na VM e devolve
// o MusicXML chamando concluirTranscricao. A tela consulta
// statusTranscricao até ficar pronta. A foto é apagada ao concluir.
//
// PDF: o cliente renderiza as páginas escolhidas em imagens (pdf.js),
// envia uma a uma (iniciarTranscricaoPdf + enviarPaginaPdf) e dispara o
// motor (comecarMotorPdf). O agente transcreve página a página chamando
// concluirPaginaPdf; com todas prontas, o cliente junta os MusicXML numa
// partitura só (ou uma por página, se as vozes não baterem) e fecha com
// finalizarTrabalhoPdf, que salva e apaga os temporários.

/** Limite prático de páginas por PDF (1 a 2 minutos de motor por página). */
const LIMITE_PAGINAS_PDF = 10;

/** Metadados da peça do Hinário 5, quando a partitura é cópia dela. */
const hinarioMetaResponse = z.object({
  numero: z.string(),
  compositor: z.string(),
  bpmFaixa: z.string(),
  bpm: z.number().nullable(),
  tonalidade: z.string(),
  ocasiao: z.string(),
  expressao: z.string(),
  // Marca de revisão da base (divergência de soprano / incerteza
  // registrada na leitura pelo impresso), para conferir e arrumar.
  revisaoNivel: z.enum(["divergencia", "incerteza"]).nullable(),
  revisaoNota: z.string().nullable(),
  // Data em que o usuário salvou uma correção como principal;
  // null = principal ainda é a da importação.
  baseAtualizadaEm: z.string().nullable(),
});

/** Variante nomeada de uma peça do Hinário 5 (sem o MusicXML). */
const varianteResponse = z.object({
  id: z.number(),
  numero: z.string(),
  nome: z.string(),
  titulo: z.string(),
  compassos: z.number(),
  criadaEm: z.string(),
  atualizadaEm: z.string(),
});

const colecaoResponse = z.object({
  id: z.number(),
  nome: z.string(),
  tipo: z.enum(["usuario", "hinario"]),
});

const partituraResponse = z.object({
  id: z.number(),
  titulo: z.string(),
  musicxml: z.string(),
  origem: z.enum(["foto", "exemplo", "pdf", "hinario", "importado", "criada"]),
  updatedAt: z.string(),
  hinario: hinarioMetaResponse.nullable(),
  // Coleção onde a peça mora (null = avulsa, em Minhas transcrições).
  colecao: colecaoResponse.nullable(),
  // Cópia da principal diferente dela (✎ Editado). Variante não
  // carrega este selo nem a marca de incerteza da principal.
  editadoHinario: z.boolean(),
  // Variante nomeada aberta (null = cópia da principal ou peça comum).
  variante: z.object({ id: z.number(), nome: z.string() }).nullable(),
});

type HinarioMeta = z.infer<typeof hinarioMetaResponse>;

/**
 * MusicXML válido começa com a declaração XML e traz <score-partwise>.
 * Já aconteceu de uma transcrição ser gravada com o MusicXML codificado
 * em base64 (o arquivo passou pelo campo de texto sem decodificar): a
 * peça existia, mas a edição abria vazia. Aqui a gente reconhece esse
 * caso e decodifica, tanto ao gravar quanto ao abrir uma já gravada
 * assim — sem apagar nem reescrever a linha guardada.
 */
function normalizarMusicxml(musicxml: string): string {
  const texto = musicxml.trim();
  if (texto.includes("<score-partwise")) return musicxml;
  // base64 puro (com ou sem quebras de linha) que decodifica para MusicXML
  if (/^[A-Za-z0-9+/=\s]+$/.test(texto) && texto.length >= 100) {
    try {
      const binario = atob(texto.replace(/\s/g, ""));
      const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
      const decodificado = new TextDecoder("utf-8").decode(bytes);
      if (decodificado.includes("<score-partwise")) return decodificado;
    } catch {
      // não era base64 válido; devolve como veio
    }
  }
  return musicxml;
}

/**
 * Arcada de ponta-cabeça na saída do motor (caso Marcha Imperial,
 * 18/12/2026): a arcada para cima ∨ impressa acima da haste volta
 * do homr como trinado (tr.), staccatissimo (cunhazinha ∨) ou
 * marcato ∧ — este último sempre junto do acento > verdadeiro
 * embaixo, formando um "acento duplo" que não existe na escrita.
 * A conferência visual do agente (instruções do motor) é quem
 * acerta arcada por arcada contra o impresso, incluindo arco para
 * baixo ⊓ e arcada que o motor nem viu; esta rede determinística
 * só converte o que a própria saída denuncia, para a importação
 * não depender só do agente:
 * - strong-accent + accent na mesma nota vira up-bow acima da
 *   haste e o acento > fica (marcato verdadeiro, sozinho, fica);
 * - trill-mark/staccatissimo só viram up-bow quando a assinatura
 *   da confusão está presente em força (≥3 acentos duplos e ≥8
 *   sinais candidatos): trinado/staccatissimo de verdade, numa
 *   partitura sem essa assinatura, não é tocado.
 * Acento > nunca é removido aqui. Nota que já tem arcada não
 * ganha segunda. Só roda na conclusão da transcrição (foto/PDF),
 * nunca ao salvar edição do usuário.
 */
function corrigirArcadasDePontaCabeca(musicxml: string): string {
  const notas = musicxml.match(/<note>[\s\S]*?<\/note>/g) ?? [];
  const tem = (nota: string, tag: string) =>
    new RegExp(`<${tag}(\\s|>|/>)`).test(nota);
  let acentosDuplos = 0;
  let candidatos = 0;
  for (const nota of notas) {
    const duplo = tem(nota, "accent") && tem(nota, "strong-accent");
    if (duplo) acentosDuplos += 1;
    if (duplo || tem(nota, "trill-mark") || tem(nota, "staccatissimo")) {
      candidatos += 1;
    }
  }
  const assinatura = acentosDuplos >= 3 && candidatos >= 8;
  if (acentosDuplos === 0) return musicxml;
  const removerTag = (nota: string, tag: string) =>
    nota
      .replace(new RegExp(`<${tag}(\\s[^>]*)?/>`, "g"), "")
      .replace(new RegExp(`<${tag}(\\s[^>]*)?>[\\s\\S]*?</${tag}>`, "g"), "");
  return musicxml.replace(/<note>[\s\S]*?<\/note>/g, (notaOriginal) => {
    let nota = notaOriginal;
    const duplo = tem(nota, "accent") && tem(nota, "strong-accent");
    const falsoTrinado = assinatura && tem(nota, "trill-mark");
    const falsoStaccatissimo = assinatura && tem(nota, "staccatissimo");
    if (!duplo && !falsoTrinado && !falsoStaccatissimo) return nota;
    if (duplo) nota = removerTag(nota, "strong-accent");
    if (falsoTrinado) nota = removerTag(nota, "trill-mark");
    if (falsoStaccatissimo) nota = removerTag(nota, "staccatissimo");
    if (!tem(nota, "up-bow") && !tem(nota, "down-bow")) {
      const arcada = `<up-bow placement="above"/>`;
      if (nota.includes("</articulations>")) {
        nota = nota.replace("</articulations>", `${arcada}</articulations>`);
      } else if (nota.includes("</notations>")) {
        nota = nota.replace(
          "</notations>",
          `<articulations>${arcada}</articulations></notations>`,
        );
      } else {
        nota = nota.replace(
          "</note>",
          `<notations><articulations>${arcada}</articulations></notations></note>`,
        );
      }
    }
    // recipientes que ficaram vazios depois da conversão saem
    nota = nota
      .replace(/<ornaments>\s*<\/ornaments>/g, "")
      .replace(/<articulations>\s*<\/articulations>/g, "")
      .replace(/<notations>\s*<\/notations>/g, "");
    return nota;
  });
}

/** Remove uma tag (auto-fechada ou com conteúdo) de dentro da nota. */
function removerTagDaNota(nota: string, tag: string): string {
  return nota
    .replace(new RegExp(`<${tag}(\\s[^>]*)?/>`, "g"), "")
    .replace(new RegExp(`<${tag}(\\s[^>]*)?>[\\s\\S]*?</${tag}>`, "g"), "");
}

/** Acrescenta articulação à nota, criando notations/articulations se faltar. */
function adicionarArticulacao(nota: string, trecho: string): string {
  if (nota.includes("</articulations>")) {
    return nota.replace("</articulations>", `${trecho}</articulations>`);
  }
  if (nota.includes("</notations>")) {
    return nota.replace(
      "</notations>",
      `<articulations>${trecho}</articulations></notations>`,
    );
  }
  return nota.replace(
    "</note>",
    `<notations><articulations>${trecho}</articulations></notations></note>`,
  );
}

type SinalMapa = ["U" | "D" | "-", boolean] | null;

/**
 * Aplica o mapa de arcadas/acentos conferido contra o impresso
 * (compasso → sinal por nota: U = ∨, D = ⊓, "-" = sem arcada,
 * segundo item = acento >, null = pausa/sem sinal) sobre um
 * MusicXML já transcrito, sem tocar em altura, valor ou dinâmica.
 * É o caminho para substituir uma importação errada pela versão
 * reimportada e verificada sem embutir a partitura no código: as
 * notas vêm da transcrição guardada e só os sinais são refeitos.
 * Saltos e casas pedidos só entram se ainda não estiverem lá;
 * vírgula de respiração duplicada na primeira nota do compasso
 * seguinte sai (a do fim da frase fica).
 */
function aplicarMapaDeArcadas(
  musicxml: string,
  mapa: Record<string, SinalMapa[]>,
  casas: { compasso: number; numero: string }[],
  saltos: { compasso: number; tipo: string; texto?: string }[],
): string {
  const somDoSalto: Record<string, [string, string]> = {
    segno: ["segno", "segno"],
    coda: ["coda", "coda"],
    tocoda: ["tocoda", "coda"],
    dalsegno: ["dalsegno", "segno"],
    dacapo: ["dacapo", "yes"],
    fine: ["fine", "yes"],
  };
  let numeroCompasso = 0;
  let respiroNoFimAnterior = false;
  return musicxml.replace(
    /<measure\b[^>]*>[\s\S]*?<\/measure>/g,
    (compassoOriginal) => {
      numeroCompasso += 1;
      const mi = numeroCompasso;
      let compasso = compassoOriginal;
      const padrao = mapa[String(mi)];
      const notasOriginais = compasso.match(/<note>[\s\S]*?<\/note>/g) ?? [];
      const ultimaOriginal = notasOriginais[notasOriginais.length - 1] ?? "";
      const respiroNoFim = /<breath-mark(\s|>|\/>)/.test(ultimaOriginal);
      if (padrao) {
        let indiceNota = 0;
        compasso = compasso.replace(/<note>[\s\S]*?<\/note>/g, (notaOriginal) => {
          const spec = padrao[indiceNota];
          const primeira = indiceNota === 0;
          indiceNota += 1;
          let nota = notaOriginal;
          for (const tag of [
            "accent",
            "strong-accent",
            "staccatissimo",
            "trill-mark",
            "up-bow",
            "down-bow",
          ]) {
            nota = removerTagDaNota(nota, tag);
          }
          if (primeira && respiroNoFimAnterior) {
            nota = removerTagDaNota(nota, "breath-mark");
          }
          nota = nota
            .replace(/<ornaments>\s*<\/ornaments>/g, "")
            .replace(/<articulations>\s*<\/articulations>/g, "")
            .replace(/<notations>\s*<\/notations>/g, "");
          if (!spec) return nota;
          const [arcada, acento] = spec;
          let trecho = "";
          if (arcada === "U") trecho += `<up-bow placement="above"/>`;
          if (arcada === "D") trecho += `<down-bow placement="above"/>`;
          if (acento) trecho += `<accent/>`;
          return trecho ? adicionarArticulacao(nota, trecho) : nota;
        });
      }
      for (const casa of casas) {
        if (casa.compasso !== mi) continue;
        if (new RegExp(`<ending[^>]*number="${casa.numero}"`).test(compasso)) {
          continue;
        }
        const abertura = compasso.match(/^<measure\b[^>]*>/)?.[0] ?? "";
        compasso =
          abertura +
          `<barline location="left"><ending number="${casa.numero}" type="start">${casa.numero}.</ending></barline>` +
          compasso.slice(abertura.length);
        const tipoFecha = casa.numero === "1" ? "stop" : "discontinue";
        const fecha = `<ending number="${casa.numero}" type="${tipoFecha}">${casa.numero}.</ending>`;
        if (/<barline location="right">[\s\S]*?<\/barline>/.test(compasso)) {
          compasso = compasso.replace(
            /(<barline location="right">[\s\S]*?)(<\/barline>)/,
            `$1${fecha}$2`,
          );
        } else {
          compasso = compasso.replace(
            "</measure>",
            `<barline location="right">${fecha}</barline></measure>`,
          );
        }
      }
      for (const salto of saltos) {
        if (salto.compasso !== mi) continue;
        const som = somDoSalto[salto.tipo];
        if (!som) continue;
        if (musicxml.includes(`${som[0]}="${som[1]}"`)) continue;
        const miolo =
          salto.tipo === "segno" || salto.tipo === "coda"
            ? `<${salto.tipo}/>`
            : `<words font-style="italic" font-weight="bold">${salto.texto ?? ""}</words>`;
        const direcao =
          `<direction placement="above" id="salto-${salto.tipo}">` +
          `<direction-type>${miolo}</direction-type>` +
          `<sound ${som[0]}="${som[1]}"/></direction>`;
        compasso = compasso.replace("<note>", `${direcao}<note>`);
      }
      respiroNoFimAnterior = respiroNoFim;
      return compasso;
    },
  );
}

/**
 * Metadados persistentes da cópia do Hinário 5 (autor, BPM/faixa,
 * tonalidade, ocasião, expressão), para a Edição e o Estudo mostrarem
 * sempre — abrindo da biblioteca ou de Minhas transcrições.
 * Coro sem faixa confirmada vem com bpmFaixa "Não confirmado" e bpm
 * null; nada é inventado.
 */
async function metaHinarioDaPartitura(
  ctx: Ctx,
  row: { origem: string; hinarioNumero: string | null },
): Promise<HinarioMeta | null> {
  if (row.origem !== "hinario" || !row.hinarioNumero) return null;
  const db = ctx.db<typeof schema>();
  const [peca] = await db
    .select()
    .from(schema.hinario)
    .where(eq(schema.hinario.numero, row.hinarioNumero))
    .limit(1);
  if (!peca) return null;
  return {
    numero: peca.numero,
    compositor: peca.compositor,
    bpmFaixa: peca.bpmFaixa,
    bpm: peca.bpm,
    tonalidade: peca.tonalidade,
    ocasiao: peca.ocasiao,
    expressao: peca.expressao,
    revisaoNivel: peca.revisaoNivel,
    revisaoNota: peca.revisaoNota,
    baseAtualizadaEm: peca.baseAtualizadaEm?.toISOString() ?? null,
  };
}

/** Título padrão da cópia de uma peça do Hinário 5. */
function tituloPadraoHinario(peca: { numero: string; titulo: string }): string {
  const rotulo = peca.numero.startsWith("C-")
    ? `Coro ${peca.numero.slice(2)}`
    : `Hino ${peca.numero}`;
  return `${rotulo} — ${peca.titulo}`.slice(0, 200);
}

/**
 * A cópia conta como editada (✎) só quando difere do original da
 * biblioteca — abrir um hino sem mexer não marca nada.
 */
function copiaHinarioEditada(
  copia: { titulo: string; musicxml: string },
  original: { numero: string; titulo: string; musicxml: string },
): boolean {
  return (
    copia.musicxml !== original.musicxml ||
    copia.titulo !== tituloPadraoHinario(original)
  );
}

/** Coleção permanente do Hinário 5 (criada na migração; recria se faltar). */
async function colecaoHinario(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const [existente] = await db
    .select()
    .from(schema.colecoes)
    .where(eq(schema.colecoes.tipo, "hinario"))
    .limit(1);
  if (existente) return existente;
  const [criada] = await db
    .insert(schema.colecoes)
    .values({ nome: "Hinário 5", tipo: "hinario" })
    .returning();
  if (!criada) throw new Error("Não consegui preparar a coleção Hinário 5.");
  return criada;
}

/**
 * Valida a coleção de destino de uma peça comum: null = avulsa.
 * A coleção Hinário 5 é só das cópias da biblioteca.
 */
async function validarColecaoDestino(
  ctx: Ctx,
  colecaoId: number | null | undefined,
): Promise<number | null> {
  if (colecaoId === null || colecaoId === undefined) return null;
  const db = ctx.db<typeof schema>();
  const [colecao] = await db
    .select()
    .from(schema.colecoes)
    .where(eq(schema.colecoes.id, colecaoId))
    .limit(1);
  if (!colecao) throw new Error("Coleção não encontrada.");
  if (colecao.tipo === "hinario") {
    throw new Error(
      "A coleção Hinário 5 é só das peças da biblioteca. Escolha outra coleção ou deixe a peça avulsa.",
    );
  }
  return colecao.id;
}

/** Monta a resposta de uma partitura com coleção e marca de editado. */
async function montarPartitura(
  ctx: Ctx,
  row: typeof schema.partituras.$inferSelect,
): Promise<z.infer<typeof partituraResponse>> {
  const db = ctx.db<typeof schema>();
  let colecao: z.infer<typeof colecaoResponse> | null = null;
  if (row.colecaoId !== null) {
    const [linha] = await db
      .select()
      .from(schema.colecoes)
      .where(eq(schema.colecoes.id, row.colecaoId))
      .limit(1);
    if (linha) colecao = { id: linha.id, nome: linha.nome, tipo: linha.tipo };
  }
  let editadoHinario = false;
  if (
    row.origem === "hinario" &&
    row.hinarioNumero &&
    row.hinarioVarianteId === null
  ) {
    const [original] = await db
      .select()
      .from(schema.hinario)
      .where(eq(schema.hinario.numero, row.hinarioNumero))
      .limit(1);
    if (original) editadoHinario = copiaHinarioEditada(row, original);
  }
  let variante: { id: number; nome: string } | null = null;
  if (row.hinarioVarianteId !== null) {
    const [linha] = await db
      .select({
        id: schema.hinarioVariantes.id,
        nome: schema.hinarioVariantes.nome,
      })
      .from(schema.hinarioVariantes)
      .where(eq(schema.hinarioVariantes.id, row.hinarioVarianteId))
      .limit(1);
    if (linha) variante = linha;
  }
  return {
    id: row.id,
    titulo: row.titulo,
    musicxml: normalizarMusicxml(row.musicxml),
    origem: row.origem,
    updatedAt: row.updatedAt.toISOString(),
    hinario: await metaHinarioDaPartitura(ctx, row),
    colecao,
    editadoHinario,
    variante,
  };
}

/** Números das peças cuja cópia da principal difere dela (✎). */
async function numerosHinarioEditados(ctx: Ctx): Promise<Set<string>> {
  const db = ctx.db<typeof schema>();
  const copias = await db
    .select()
    .from(schema.partituras)
    .where(
      and(
        eq(schema.partituras.origem, "hinario"),
        isNull(schema.partituras.hinarioVarianteId),
      ),
    );
  const editados = new Set<string>();
  const numeros = copias
    .map((c) => c.hinarioNumero)
    .filter((n): n is string => Boolean(n));
  if (numeros.length === 0) return editados;
  const originais = await db
    .select()
    .from(schema.hinario)
    .where(inArray(schema.hinario.numero, numeros));
  const porNumero = new Map(originais.map((o) => [o.numero, o]));
  for (const copia of copias) {
    if (!copia.hinarioNumero) continue;
    const original = porNumero.get(copia.hinarioNumero);
    if (original && copiaHinarioEditada(copia, original)) {
      editados.add(copia.hinarioNumero);
    }
  }
  return editados;
}

/**
 * Título da peça na base a partir do título da cópia aberta: a cópia
 * se chama "Hino 231 — <título>", a base guarda só "<título>". Se o
 * usuário renomeou a cópia sem o prefixo, o nome inteiro vira o
 * título da base e a cópia volta ao formato padrão.
 */
function tituloBaseDaCopia(tituloCopia: string, tituloAtual: string): string {
  const titulo = tituloCopia
    .trim()
    .replace(/\s*·\s*Variante:.*$/, "")
    .trim();
  const comPrefixo = titulo.match(/^(?:Hino|Coro)\s+\S+\s*[—–-]\s*(.+)$/);
  const base = (comPrefixo?.[1] ?? titulo).trim();
  return (base || tituloAtual).slice(0, 200);
}

/** Título da cópia editável de uma variante nomeada. */
function tituloCopiaVariante(
  principal: { numero: string; titulo: string },
  nomeVariante: string,
): string {
  return `${tituloPadraoHinario(principal)} · Variante: ${nomeVariante}`.slice(0, 200);
}

/** Compassos da primeira pauta do MusicXML (para a ficha da base). */
function contarCompassos(musicxml: string, fallback: number): number {
  const inicioPartes = musicxml.indexOf("</part-list>");
  const resto = inicioPartes >= 0 ? musicxml.slice(inicioPartes) : musicxml;
  const primeiraParte = resto.match(/<part[\s>][\s\S]*?(?=<part[\s>]|<\/score-partwise>)/);
  const trecho = primeiraParte?.[0] ?? resto;
  const total = trecho.match(/<measure[\s>]/g)?.length ?? 0;
  return total > 0 ? total : fallback;
}

/** Mantém o <work-title> coerente com o título guardado na base. */
function musicxmlComTitulo(musicxml: string, titulo: string): string {
  if (!/<work-title>[\s\S]*?<\/work-title>/.test(musicxml)) return musicxml;
  const escapado = titulo
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  return musicxml.replace(
    /<work-title>[\s\S]*?<\/work-title>/,
    `<work-title>${escapado}</work-title>`,
  );
}

type LinhaVariante = typeof schema.hinarioVariantes.$inferSelect;
type LinhaHinario = typeof schema.hinario.$inferSelect;

function montarVariante(
  variante: LinhaVariante,
): z.infer<typeof varianteResponse> {
  return {
    id: variante.id,
    numero: variante.numero,
    nome: variante.nome,
    titulo: variante.titulo,
    compassos: variante.compassos,
    criadaEm: variante.createdAt.toISOString(),
    atualizadaEm: variante.updatedAt.toISOString(),
  };
}

/** Variantes de uma peça, da mais antiga para a mais nova. */
async function variantesDaPeca(
  ctx: Ctx,
  principal: LinhaHinario,
): Promise<z.infer<typeof varianteResponse>[]> {
  const db = ctx.db<typeof schema>();
  const linhas = await db
    .select()
    .from(schema.hinarioVariantes)
    .where(eq(schema.hinarioVariantes.numero, principal.numero))
    .orderBy(asc(schema.hinarioVariantes.createdAt), asc(schema.hinarioVariantes.id));
  return linhas.map((v) => montarVariante(v));
}

/**
 * Torna a cópia corrigida a partitura principal da base: substitui
 * a anterior, retira a marca de incerteza/divergência, registra a
 * data e alinha a cópia aberta a ela — assim o selo ✎ Editado
 * também sai. Variante nunca passa por aqui.
 */
async function aplicarComoPrincipal(
  ctx: Ctx,
  principal: LinhaHinario,
  copiaId: number,
  versao: { titulo: string; musicxml: string; compassos: number },
): Promise<{ copia: typeof schema.partituras.$inferSelect; baseAtualizadaEm: string }> {
  const db = ctx.db<typeof schema>();
  const agora = new Date();
  const destino = await colecaoHinario(ctx);
  await db
    .update(schema.hinario)
    .set({
      titulo: versao.titulo,
      musicxml: versao.musicxml,
      compassos: versao.compassos,
      revisaoNivel: null,
      revisaoNota: null,
      baseAtualizadaEm: agora,
      updatedAt: agora,
    })
    .where(eq(schema.hinario.id, principal.id));
  const [copia] = await db
    .update(schema.partituras)
    .set({
      titulo: tituloPadraoHinario({ numero: principal.numero, titulo: versao.titulo }),
      musicxml: versao.musicxml,
      colecaoId: destino.id,
      updatedAt: agora,
    })
    .where(eq(schema.partituras.id, copiaId))
    .returning();
  if (!copia) throw new Error("Não consegui atualizar a cópia aberta.");
  return { copia, baseAtualizadaEm: agora.toISOString() };
}

function tituloDoXml(musicxml: string, fallback: string): string {
  const titulo = musicxml
    .match(/<work-title>([^<]*)<\/work-title>/)?.[1]
    ?.trim();
  return titulo && titulo.length > 0 ? titulo : fallback;
}


/**
 * Conferência visual depois do motor: o homr não lê sinais de
 * salto (segno/coda/To Coda/D.S./D.C./Fine) e lê arcada de
 * ponta-cabeça (caso Marcha Imperial, 18/12/2026: ∨ impresso
 * acima da haste voltou como trinado tr., staccatissimo ∨ e
 * marcato ∧ junto do acento > verdadeiro embaixo; ⊓ voltou só
 * como acento e parte das arcadas nem voltou). O agente olha a
 * imagem e acerta, contra o impresso, só os saltos e as
 * arcadas/acentos claramente legíveis — sem tocar em altura,
 * valor, pausa ou dinâmica. A rede determinística
 * corrigirArcadasDePontaCabeca cobre a assinatura óbvia se algo
 * escapar; sinal ilegível fica como o motor leu, sem chute.
 */
function conferenciaSaltosEArcadas(
  imagemTmp: string,
  saidaTmp: string,
): string {
  return [
    `CONFERÊNCIA DE SALTOS E ARCADAS (antes de concluir): abra a imagem temporária ${imagemTmp} com a ferramenta de leitura de imagem (recorte/amplie sistemas densos se precisar) e confira o impresso contra o arquivo ${saidaTmp}, editando-o com um script (Python + xml.etree, preservando os comentários imgpos). Conte os compassos do MusicXML na ordem e localize cada sinal contando os compassos impressos sistema a sistema (os comentários <!-- imgpos: x, y --> das notas dizem a linha e a posição de cada nota).`,
    `SALTOS: o motor não lê segno 𝄋, seção CODA com 𝄌, "To Coda", "D.S. al Coda"/"D.S. al Fine"/"D.S.", "D.C. al Coda"/"D.C. al Fine"/"D.C." nem "Fine". Os claramente legíveis entram como <direction placement="above" id="salto-<tipo>"> antes da primeira nota do compasso do sinal, com <direction-type> contendo <segno/> ou <coda/> (segno/coda) ou <words font-style="italic" font-weight="bold"> com o texto impresso, e <sound> com o atributo certo: segno="segno", coda="coda", dalsegno="segno" (D.S.), dacapo="yes" (D.C.), tocoda="coda" (só To Coda, no compasso da primeira nota DEPOIS do sinal impresso), fine="yes" (só Fine). Confira também as casas 1ª/2ª vez: casa impressa que o motor não trouxe entra como <ending number="N" type="start">N.</ending> na barline esquerda do compasso dela e type="stop" (casa 1) ou "discontinue" (demais) na direita do último compasso dela, sem remover ritornelo nenhum.`,
    `ARCADAS E ACENTOS: se o impresso tem arcadas de cordas — ⊓ arco para baixo (colchete) e ∨ arco para cima (V aberto), sempre acima da haste/cabeça — acerte nota a nota, compasso a compasso: cada nota fica com a arcada impressa dela (<down-bow placement="above"/> ou <up-bow placement="above"/> dentro de <notations><articulations>), ou nenhuma se o impresso não marca; e com acento <accent/> (sem placement, para desenhar do lado da cabeça: embaixo com haste para cima, em cima com haste para baixo) só onde o impresso tem > do lado da cabeça. O motor confunde: ∨ volta como <trill-mark/> (desenha tr.), <staccatissimo/> (cunhazinha ∨) ou <strong-accent/> (∧) junto do acento verdadeiro; ⊓ volta muitas vezes só como <accent/>; e há arcada que ele nem vê. Esses sinais falsos saem e viram a arcada impressa; acento > verdadeiro fica, e acento que falta onde o impresso tem > entra. Marcato ∧, trinado tr. ou staccatissimo de verdade — impressos como tais, sem arcada naquela nota — ficam como estão: quem decide é o desenho impresso, não a tag do motor. Vírgula de respiração fica onde está (sem duplicar na nota seguinte). Não altere altura, valor, pausa, ligadura, barra (fora casa que falta) nem dinâmica.`,
    `FECHO: valide o XML bem-formado e conte antes de concluir — nº de ⊓/∨ impressos = down-bow/up-bow no arquivo, nº de > impressos = accent, e nenhum trill-mark/strong-accent/staccatissimo sobrando sem correspondente impresso. Sinal que não der para ler com certeza fica como o motor leu (o usuário arruma no editor); nunca chute arcada, acento ou salto. Se não houver salto nem arcada no impresso, não mexa no MusicXML.`,
  ].join("\n");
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
    `~/workspace/omr-app/venv-homr/bin/python ~/workspace/omr-app/transcrever.py ~/workspace/omr-app/tmp/foto-trabalho-${trabalhoId}.${extensao} ~/workspace/omr-app/tmp/saida-trabalho-${trabalhoId}.musicxml`,
    `A saída é um JSON. Com o arquivo de saída informado, o JSON traz {"ok": true, "titulo": "...", "arquivo": "..."} sem o MusicXML no corpo.`,
    ``,
    `2b. Com ok true, faça a conferência de saltos e arcadas abaixo olhando a foto temporária; terminada a conferência (ou se ok for false), apague a foto temporária foto-trabalho-${trabalhoId}.${extensao} — ela não fica guardada.`,
    conferenciaSaltosEArcadas(
      `~/workspace/omr-app/tmp/foto-trabalho-${trabalhoId}.${extensao}`,
      `~/workspace/omr-app/tmp/saida-trabalho-${trabalhoId}.musicxml`,
    ),
    ``,
    `3. Se ok for true, chame a ação concluirTranscricao do aplicativo com os argumentos: {"trabalhoId": ${trabalhoId}, "ok": true, "titulo": <titulo do JSON>, "musicxmlBase64": {"$file": "/home/hatch/workspace/omr-app/tmp/saida-trabalho-${trabalhoId}.musicxml"}}. Passe o arquivo com $file exatamente assim, sem ler nem reescrever o MusicXML você mesmo. Depois da chamada, apague o arquivo saida-trabalho-${trabalhoId}.musicxml.`,
    ``,
    `4. Se ok for false, ou qualquer etapa falhar, chame concluirTranscricao com {"trabalhoId": ${trabalhoId}, "ok": false, "erro": "<mensagem curta e clara em português para o usuário>"}.`,
    ``,
    `Não invente, não corrija e não complete notas: entregue o que o motor leu, incluindo <barline>, <repeat> e <ending> se o motor os trouxer (ritornelo e casas) — não remova barras nem acrescente barra nova (casa impressa que falta é a exceção da conferência). As ÚNICAS exceções são os sinais de salto e as arcadas/acentos da conferência acima, quando claramente legíveis na foto. Se não conseguir localizar a foto nos blobs, conclua com ok false explicando isso no erro.`,
  ].join("\n");
}

function instrucoesMotorPdf(
  trabalhoId: number,
  nomeArquivo: string,
  paginas: { ordem: number; pagina: number; blobKey: string; extensao: string }[],
): string {
  const lista = paginas
    .map(
      (p) =>
        `- ordem ${p.ordem} (página ${p.pagina} do PDF): blob "${p.blobKey}", extensão ${p.extensao}`,
    )
    .join("\n");
  return [
    `Transcreva as páginas de um PDF de partitura impressa com o motor OMR local (homr) para o aplicativo "Transcrição de Partitura" (slug transcricao-de-partitura). É o trabalho de transcrição nº ${trabalhoId}, do arquivo "${nomeArquivo}", com ${paginas.length} página(s) escolhida(s) pelo usuário, já renderizadas em imagens guardadas como blobs temporários do aplicativo:`,
    lista,
    ``,
    `Trabalhe página a página, na ordem indicada. Para CADA página, nesta sequência:`,
    ``,
    `1. Localize o arquivo do blob da página: consulte o índice com sqlite3 ~/workspace/ts-spaces/transcricao-de-partitura/blobs/index.sqlite "SELECT object_id FROM blobs WHERE key='<chave do blob>';" — o arquivo é ~/workspace/ts-spaces/transcricao-de-partitura/blobs/objects/<dois primeiros caracteres do object_id>/<object_id>. Copie esse arquivo para ~/workspace/omr-app/tmp/pagina-pdf-${trabalhoId}-<ordem>.<extensão>. Não exiba as páginas, não as copie para nenhum outro lugar e não guarde cópias além dessa temporária.`,
    ``,
    `2. Rode o motor (leva de 1 a 2 minutos por página; aguarde terminar, sem interromper):`,
    `~/workspace/omr-app/venv-homr/bin/python ~/workspace/omr-app/transcrever.py ~/workspace/omr-app/tmp/pagina-pdf-${trabalhoId}-<ordem>.<extensão> ~/workspace/omr-app/tmp/saida-pdf-${trabalhoId}-<ordem>.musicxml`,
    `A saída é um JSON. Com o arquivo de saída informado, o JSON traz {"ok": true, "titulo": "...", "arquivo": "..."} sem o MusicXML no corpo.`,
    ``,
    `2b. Com ok true, faça a conferência de saltos e arcadas abaixo olhando a imagem temporária da página; terminada a conferência (ou se ok for false), apague a imagem temporária da página — ela não fica guardada. O compasso contado é o da página, não o da peça inteira.`,
    conferenciaSaltosEArcadas(
      `~/workspace/omr-app/tmp/pagina-pdf-${trabalhoId}-<ordem>.<extensão>`,
      `~/workspace/omr-app/tmp/saida-pdf-${trabalhoId}-<ordem>.musicxml`,
    ),
    ``,
    `3. Se ok for true, chame a ação concluirPaginaPdf do aplicativo com os argumentos: {"trabalhoId": ${trabalhoId}, "ordem": <ordem>, "ok": true, "titulo": <titulo do JSON>, "musicxmlBase64": {"$file": "/home/hatch/workspace/omr-app/tmp/saida-pdf-${trabalhoId}-<ordem>.musicxml"}}. Passe o arquivo com $file exatamente assim, sem ler nem reescrever o MusicXML você mesmo. Depois da chamada, apague o arquivo saida-pdf-${trabalhoId}-<ordem>.musicxml.`,
    ``,
    `4. Se ok for false, ou qualquer etapa da página falhar, chame concluirPaginaPdf com {"trabalhoId": ${trabalhoId}, "ordem": <ordem>, "ok": false, "erro": "<mensagem curta e clara em português para o usuário>"} e CONTINUE para a próxima página: uma página que falha não cancela as outras.`,
    ``,
    `Chame concluirPaginaPdf uma vez para cada página da lista, mesmo em caso de erro, para o aplicativo mostrar o progresso e fechar o trabalho. Não invente, não corrija e não complete notas: entregue o que o motor leu em cada página, incluindo <barline>, <repeat> e <ending> se o motor os trouxer (ritornelo e casas) — não remova barras nem acrescente barra nova (casa impressa que falta é a exceção da conferência). As ÚNICAS exceções são os sinais de salto e as arcadas/acentos da conferência acima, quando claramente legíveis na página.`,
  ].join("\n");
}

export const Actions = {
  iniciarTranscricao: defineAction({
    description:
      "Recebe a foto da partitura, guarda temporariamente e dispara a transcrição com o motor OMR local; devolve o id do trabalho para acompanhar o status.",
    request: z.object({
      imagemBase64: z.string().min(100).max(16_000_000),
      extensao: z.enum(["jpg", "png", "webp"]),
      colecaoId: z.number().int().positive().nullable().optional(),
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
      const colecaoId = await validarColecaoDestino(ctx, args.colecaoId);
      const [trabalho] = await db
        .insert(schema.trabalhos)
        .values({ status: "aguardando", blobKey, extensao: args.extensao, colecaoId })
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
      "Consulta o andamento de um trabalho de transcrição (foto ou PDF, com o progresso por página); quando pronto, devolve a partitura ou as páginas lidas para o cliente juntar.",
    request: z.object({ trabalhoId: z.number().int().positive() }),
    response: z.object({
      status: z.enum(["recebendo", "aguardando", "pronta", "erro"]),
      tipo: z.enum(["foto", "pdf"]),
      nomeArquivo: z.string().nullable(),
      totalPaginas: z.number(),
      erro: z.string().nullable(),
      partitura: partituraResponse.nullable(),
      paginas: z.array(
        z.object({
          ordem: z.number(),
          pagina: z.number(),
          status: z.enum(["aguardando", "pronta", "erro"]),
          erro: z.string().nullable(),
        }),
      ),
      paginasProntas: z.array(
        z.object({
          ordem: z.number(),
          pagina: z.number(),
          titulo: z.string().nullable(),
          musicxml: z.string(),
        }),
      ),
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
          tipo: "foto" as const,
          nomeArquivo: null,
          totalPaginas: 1,
          erro: "Trabalho de transcrição não encontrado.",
          partitura: null,
          paginas: [],
          paginasProntas: [],
        };
      }
      const base = {
        status: trabalho.status,
        tipo: trabalho.tipo,
        nomeArquivo: trabalho.nomeArquivo,
        totalPaginas: trabalho.totalPaginas,
        erro: trabalho.erro,
        partitura: null,
        paginas: [] as {
          ordem: number;
          pagina: number;
          status: "aguardando" | "pronta" | "erro";
          erro: string | null;
        }[],
        paginasProntas: [] as {
          ordem: number;
          pagina: number;
          titulo: string | null;
          musicxml: string;
        }[],
      };
      if (trabalho.tipo === "pdf") {
        const linhas = await db
          .select()
          .from(schema.paginasTrabalho)
          .where(eq(schema.paginasTrabalho.trabalhoId, trabalho.id))
          .orderBy(asc(schema.paginasTrabalho.ordem));
        base.paginas = linhas.map((p) => ({
          ordem: p.ordem,
          pagina: p.pagina,
          status: p.status,
          erro: p.erro,
        }));
        // As páginas lidas só viajam quando o motor terminou e o cliente
        // ainda vai juntá-las (depois de finalizar, vale a partitura).
        if (trabalho.status === "pronta" && !trabalho.partituraId) {
          base.paginasProntas = linhas
            .filter((p) => p.status === "pronta" && p.musicxml)
            .map((p) => ({
              ordem: p.ordem,
              pagina: p.pagina,
              titulo: p.titulo,
              musicxml: p.musicxml ?? "",
            }));
        }
      }
      if (trabalho.status === "pronta" && trabalho.partituraId) {
        const [row] = await db
          .select()
          .from(schema.partituras)
          .where(eq(schema.partituras.id, trabalho.partituraId))
          .limit(1);
        if (row) {
          return {
            ...base,
            status: "pronta" as const,
            erro: null,
            partitura: await montarPartitura(ctx, row),
          };
        }
      }
      return base;
    },
  }),

  trabalhoPendente: defineAction({
    description:
      "Devolve a transcrição que ficou pendente (PDF já lido esperando juntar e salvar, ou trabalho ainda rodando), para a tela retomar mesmo se ela resetou ou o aplicativo foi reaberto.",
    request: z.object({}),
    response: z.object({
      trabalho: z
        .object({
          trabalhoId: z.number(),
          status: z.enum(["recebendo", "aguardando", "pronta"]),
          tipo: z.enum(["foto", "pdf"]),
          nomeArquivo: z.string().nullable(),
        })
        .nullable(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const todos = await db
        .select()
        .from(schema.trabalhos)
        .orderBy(asc(schema.trabalhos.id));
      // PDF com todas as páginas lidas mas ainda não juntado/salvo:
      // é resultado esperando, retoma o mais antigo primeiro.
      const prontoParaJuntar = todos.find(
        (t) => t.tipo === "pdf" && t.status === "pronta" && !t.partituraId,
      );
      if (prontoParaJuntar) {
        return {
          trabalho: {
            trabalhoId: prontoParaJuntar.id,
            status: "pronta" as const,
            tipo: prontoParaJuntar.tipo,
            nomeArquivo: prontoParaJuntar.nomeArquivo,
          },
        };
      }
      // Trabalho ainda rodando (ou recebendo páginas): retoma o mais
      // recente, se for das últimas 3 horas — mais velho que isso o
      // motor já não está rodando e retomar só prenderia a tela.
      const limite = Date.now() - 3 * 60 * 60 * 1000;
      const rodando = [...todos]
        .reverse()
        .find(
          (t) =>
            (t.status === "aguardando" || t.status === "recebendo") &&
            t.updatedAt.getTime() >= limite,
        );
      if (rodando) {
        return {
          trabalho: {
            trabalhoId: rodando.id,
            status: rodando.status as "recebendo" | "aguardando",
            tipo: rodando.tipo,
            nomeArquivo: rodando.nomeArquivo,
          },
        };
      }
      return { trabalho: null };
    },
  }),

  descartarTrabalho: defineAction({
    description:
      "Descarta uma transcrição pendente ou em andamento (apaga o trabalho, as páginas e os temporários; partitura já salva não é tocada). Usado pelo aviso discreto ao abrir e pelo botão Cancelar — abrir o app nunca retoma sozinho.",
    request: z.object({ trabalhoId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      const [trabalho] = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.id, args.trabalhoId))
        .limit(1);
      if (!trabalho) return { ok: true as const };
      const paginas = await db
        .select()
        .from(schema.paginasTrabalho)
        .where(eq(schema.paginasTrabalho.trabalhoId, trabalho.id));
      for (const pagina of paginas) {
        if (pagina.blobKey) {
          await ctx.blobs.delete(pagina.blobKey).catch(() => undefined);
        }
      }
      if (trabalho.blobKey) {
        await ctx.blobs.delete(trabalho.blobKey).catch(() => undefined);
      }
      await db
        .delete(schema.paginasTrabalho)
        .where(eq(schema.paginasTrabalho.trabalhoId, trabalho.id));
      await db
        .delete(schema.trabalhos)
        .where(eq(schema.trabalhos.id, trabalho.id));
      ctx.invalidateQueries();
      return { ok: true as const };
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
        musicxml = corrigirArcadasDePontaCabeca(normalizarMusicxml(args.musicxmlTexto));
      } else if (args.ok && args.musicxmlBase64) {
        const binario = atob(args.musicxmlBase64);
        const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
        musicxml = corrigirArcadasDePontaCabeca(
          normalizarMusicxml(new TextDecoder("utf-8").decode(bytes)),
        );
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
        .values({ titulo, musicxml, origem: "foto", colecaoId: trabalho.colecaoId })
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

  iniciarTranscricaoPdf: defineAction({
    description:
      "Abre um trabalho de transcrição de PDF com as páginas escolhidas (até 10); as imagens das páginas são enviadas em seguida, uma a uma.",
    request: z.object({
      nomeArquivo: z.string().trim().min(1).max(200),
      colecaoId: z.number().int().positive().nullable().optional(),
      paginas: z
        .array(z.number().int().min(1).max(10000))
        .min(1)
        .max(LIMITE_PAGINAS_PDF),
    }),
    response: z.object({ trabalhoId: z.number(), totalPaginas: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const paginas = [...new Set(args.paginas)].sort((a, b) => a - b);
      const colecaoId = await validarColecaoDestino(ctx, args.colecaoId);
      const [trabalho] = await db
        .insert(schema.trabalhos)
        .values({
          status: "recebendo",
          tipo: "pdf",
          nomeArquivo: args.nomeArquivo,
          colecaoId,
          totalPaginas: paginas.length,
          extensao: "jpg",
        })
        .returning();
      if (!trabalho) throw new Error("Não consegui iniciar a transcrição do PDF.");
      for (const [indice, pagina] of paginas.entries()) {
        await db.insert(schema.paginasTrabalho).values({
          trabalhoId: trabalho.id,
          ordem: indice + 1,
          pagina,
          status: "aguardando",
          extensao: "jpg",
        });
      }
      return { trabalhoId: trabalho.id, totalPaginas: paginas.length };
    },
  }),

  enviarPaginaPdf: defineAction({
    description:
      "Recebe a imagem renderizada de uma página do PDF e guarda como blob temporário até o motor transcrevê-la.",
    request: z.object({
      trabalhoId: z.number().int().positive(),
      ordem: z.number().int().min(1).max(LIMITE_PAGINAS_PDF),
      imagemBase64: z.string().min(100).max(16_000_000),
      extensao: z.enum(["jpg", "png", "webp"]),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [trabalho] = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.id, args.trabalhoId))
        .limit(1);
      if (!trabalho || trabalho.tipo !== "pdf") {
        throw new Error("Trabalho de PDF não encontrado.");
      }
      if (trabalho.status !== "recebendo") {
        throw new Error("Este PDF já saiu da etapa de envio das páginas.");
      }
      const [pagina] = await db
        .select()
        .from(schema.paginasTrabalho)
        .where(
          and(
            eq(schema.paginasTrabalho.trabalhoId, args.trabalhoId),
            eq(schema.paginasTrabalho.ordem, args.ordem),
          ),
        )
        .limit(1);
      if (!pagina) throw new Error("Página não encontrada neste trabalho.");
      const blobKey = `pagina-pendente/${crypto.randomUUID()}.${args.extensao}`;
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
      if (pagina.blobKey) {
        await ctx.blobs.delete(pagina.blobKey).catch(() => undefined);
      }
      await db
        .update(schema.paginasTrabalho)
        .set({ blobKey, extensao: args.extensao, updatedAt: new Date() })
        .where(eq(schema.paginasTrabalho.id, pagina.id));
      return { ok: true };
    },
  }),

  comecarMotorPdf: defineAction({
    description:
      "Com todas as páginas do PDF enviadas, dispara o motor OMR para transcrevê-las uma a uma.",
    request: z.object({ trabalhoId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [trabalho] = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.id, args.trabalhoId))
        .limit(1);
      if (!trabalho || trabalho.tipo !== "pdf") {
        throw new Error("Trabalho de PDF não encontrado.");
      }
      if (trabalho.status === "aguardando") return { ok: true };
      if (trabalho.status !== "recebendo" && trabalho.status !== "erro") {
        throw new Error("Este PDF já foi transcrito.");
      }
      const paginas = await db
        .select()
        .from(schema.paginasTrabalho)
        .where(eq(schema.paginasTrabalho.trabalhoId, trabalho.id))
        .orderBy(asc(schema.paginasTrabalho.ordem));
      const prontasParaMotor = paginas.filter(
        (p): p is typeof p & { blobKey: string } => Boolean(p.blobKey),
      );
      if (prontasParaMotor.length !== paginas.length || paginas.length === 0) {
        throw new Error(
          "Ainda faltam páginas do PDF para enviar. Tente de novo.",
        );
      }
      const tarefa = await ctx.agent.spawnTask(
        instrucoesMotorPdf(
          trabalho.id,
          trabalho.nomeArquivo ?? "partitura.pdf",
          prontasParaMotor.map((p) => ({
            ordem: p.ordem,
            pagina: p.pagina,
            blobKey: p.blobKey,
            extensao: p.extensao,
          })),
        ),
        {
          expectsAction: "concluirPaginaPdf",
          dedupeKey: `transcricao-pdf-${trabalho.id}`,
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
        throw new Error(
          `Não consegui acionar o motor de transcrição. Tente de novo. (detalhe: ${tarefa.error})`,
        );
      }
      await db
        .update(schema.trabalhos)
        .set({ status: "aguardando", erro: null, updatedAt: new Date() })
        .where(eq(schema.trabalhos.id, trabalho.id));
      return { ok: true };
    },
  }),

  concluirPaginaPdf: defineAction({
    description:
      "Recebe o resultado do motor para uma página do PDF (MusicXML em base64 via arquivo, ou erro), apaga a imagem temporária da página e fecha o trabalho quando todas terminam.",
    request: z.object({
      trabalhoId: z.number().int().positive(),
      ordem: z.number().int().min(1).max(LIMITE_PAGINAS_PDF),
      ok: z.boolean(),
      titulo: z.string().max(300).optional(),
      musicxmlBase64: z.string().max(4_000_000).optional(),
      musicxmlTexto: z.string().max(2_000_000).optional(),
      erro: z.string().max(1000).optional(),
    }),
    response: z.object({
      status: z.enum(["aguardando", "pronta", "erro"]),
      concluidas: z.number(),
      totalPaginas: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [trabalho] = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.id, args.trabalhoId))
        .limit(1);
      if (!trabalho || trabalho.tipo !== "pdf") {
        throw new Error("Trabalho de PDF não encontrado.");
      }
      const [pagina] = await db
        .select()
        .from(schema.paginasTrabalho)
        .where(
          and(
            eq(schema.paginasTrabalho.trabalhoId, args.trabalhoId),
            eq(schema.paginasTrabalho.ordem, args.ordem),
          ),
        )
        .limit(1);
      if (!pagina) {
        // Trabalho duplicado já limpo (ou página já finalizada e
        // apagada): o motor pode concluir sem erro, o resultado
        // válido já está salvo a partir da outra tentativa.
        return {
          status: trabalho.status === "pronta" ? ("pronta" as const) : ("erro" as const),
          concluidas: trabalho.totalPaginas,
          totalPaginas: trabalho.totalPaginas,
        };
      }

      if (pagina.status === "aguardando") {
        let musicxml: string | null = null;
        if (args.ok && args.musicxmlTexto) {
          musicxml = corrigirArcadasDePontaCabeca(normalizarMusicxml(args.musicxmlTexto));
        } else if (args.ok && args.musicxmlBase64) {
          const binario = atob(args.musicxmlBase64);
          const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
          musicxml = corrigirArcadasDePontaCabeca(
            normalizarMusicxml(new TextDecoder("utf-8").decode(bytes)),
          );
        }
        if (pagina.blobKey) {
          await ctx.blobs.delete(pagina.blobKey).catch(() => undefined);
        }
        if (!args.ok || !musicxml || !musicxml.includes("<score-partwise")) {
          await db
            .update(schema.paginasTrabalho)
            .set({
              status: "erro",
              blobKey: null,
              erro:
                args.erro?.trim() ||
                "O motor não conseguiu ler esta página do PDF.",
              updatedAt: new Date(),
            })
            .where(eq(schema.paginasTrabalho.id, pagina.id));
        } else {
          await db
            .update(schema.paginasTrabalho)
            .set({
              status: "pronta",
              blobKey: null,
              musicxml,
              titulo: tituloDoXml(musicxml, args.titulo?.trim() || "") || null,
              erro: null,
              updatedAt: new Date(),
            })
            .where(eq(schema.paginasTrabalho.id, pagina.id));
        }
      }

      const paginas = await db
        .select()
        .from(schema.paginasTrabalho)
        .where(eq(schema.paginasTrabalho.trabalhoId, trabalho.id));
      const concluidas = paginas.filter((p) => p.status !== "aguardando").length;
      const algumaPronta = paginas.some((p) => p.status === "pronta");
      let status: "aguardando" | "pronta" | "erro" = "aguardando";
      if (concluidas === paginas.length) {
        status = algumaPronta ? "pronta" : "erro";
        await db
          .update(schema.trabalhos)
          .set({
            status,
            erro: algumaPronta
              ? null
              : "O motor não conseguiu ler nenhuma página deste PDF. Confira se é partitura impressa e tente de novo.",
            updatedAt: new Date(),
          })
          .where(eq(schema.trabalhos.id, trabalho.id));
      }
      ctx.invalidateQueries();
      return { status, concluidas, totalPaginas: paginas.length };
    },
  }),

  finalizarTrabalhoPdf: defineAction({
    description:
      "Salva o resultado do PDF já juntado pelo cliente (uma partitura, ou uma por página quando a junção não é possível), liga ao trabalho e apaga os temporários das páginas.",
    request: z.object({
      trabalhoId: z.number().int().positive(),
      partituras: z
        .array(
          z.object({
            titulo: z.string().trim().min(1).max(200),
            musicxml: z.string().min(50).max(4_000_000),
          }),
        )
        .min(1)
        .max(LIMITE_PAGINAS_PDF),
    }),
    response: z.object({
      partitura: partituraResponse,
      totalCriadas: z.number(),
      duplicadosLimpos: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [trabalho] = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.id, args.trabalhoId))
        .limit(1);
      if (!trabalho || trabalho.tipo !== "pdf") {
        throw new Error("Trabalho de PDF não encontrado.");
      }
      if (trabalho.partituraId) {
        const [existente] = await db
          .select()
          .from(schema.partituras)
          .where(eq(schema.partituras.id, trabalho.partituraId))
          .limit(1);
        if (existente) {
          return {
            partitura: await montarPartitura(ctx, existente),
            totalCriadas: 0,
            duplicadosLimpos: 0,
          };
        }
      }
      if (trabalho.status !== "pronta") {
        throw new Error("As páginas deste PDF ainda não terminaram de transcrever.");
      }
      const partituras = args.partituras.map((p) => ({
        titulo: p.titulo,
        musicxml: normalizarMusicxml(p.musicxml),
      }));
      for (const p of partituras) {
        if (!p.musicxml.includes("<score-partwise")) {
          throw new Error("MusicXML inválido ao finalizar o PDF.");
        }
      }
      let primeira: typeof schema.partituras.$inferSelect | null = null;
      for (const p of partituras) {
        const [row] = await db
          .insert(schema.partituras)
          .values({ titulo: p.titulo, musicxml: p.musicxml, origem: "pdf", colecaoId: trabalho.colecaoId })
          .returning();
        if (!row) throw new Error("Não consegui salvar a transcrição do PDF.");
        if (!primeira) primeira = row;
      }
      if (!primeira) throw new Error("Não consegui salvar a transcrição do PDF.");
      const paginas = await db
        .select()
        .from(schema.paginasTrabalho)
        .where(eq(schema.paginasTrabalho.trabalhoId, trabalho.id));
      for (const p of paginas) {
        if (p.blobKey) {
          await ctx.blobs.delete(p.blobKey).catch(() => undefined);
        }
      }
      await db
        .delete(schema.paginasTrabalho)
        .where(eq(schema.paginasTrabalho.trabalhoId, trabalho.id));
      await db
        .update(schema.trabalhos)
        .set({ partituraId: primeira.id, updatedAt: new Date() })
        .where(eq(schema.trabalhos.id, trabalho.id));
      // Se a tela resetou no meio e o usuário mandou transcrever o
      // mesmo PDF de novo (mesmas páginas, mesmo destino), os trabalhos
      // duplicados ainda pendentes são descartados aqui: o resultado
      // que acabou de salvar é o deles também, sem cópias repetidas.
      let duplicadosLimpos = 0;
      const paginasDeste = paginas.map((p) => p.pagina).sort((a, b) => a - b);
      const outros = await db
        .select()
        .from(schema.trabalhos)
        .where(eq(schema.trabalhos.tipo, "pdf"));
      for (const outro of outros) {
        if (
          outro.id === trabalho.id ||
          outro.partituraId ||
          outro.nomeArquivo !== trabalho.nomeArquivo ||
          outro.colecaoId !== trabalho.colecaoId ||
          outro.totalPaginas !== trabalho.totalPaginas ||
          (outro.status !== "aguardando" &&
            outro.status !== "pronta" &&
            outro.status !== "recebendo")
        ) {
          continue;
        }
        const paginasOutro = await db
          .select()
          .from(schema.paginasTrabalho)
          .where(eq(schema.paginasTrabalho.trabalhoId, outro.id));
        const numerosOutro = paginasOutro
          .map((p) => p.pagina)
          .sort((a, b) => a - b);
        if (
          numerosOutro.length !== paginasDeste.length ||
          numerosOutro.some((n, i) => n !== paginasDeste[i])
        ) {
          continue;
        }
        for (const p of paginasOutro) {
          if (p.blobKey) {
            await ctx.blobs.delete(p.blobKey).catch(() => undefined);
          }
        }
        await db
          .delete(schema.paginasTrabalho)
          .where(eq(schema.paginasTrabalho.trabalhoId, outro.id));
        await db
          .update(schema.trabalhos)
          .set({
            status: "erro",
            erro: "Transcrição duplicada do mesmo PDF: o resultado já foi salvo a partir da outra tentativa.",
            updatedAt: new Date(),
          })
          .where(eq(schema.trabalhos.id, outro.id));
        duplicadosLimpos += 1;
      }
      ctx.invalidateQueries();
      return {
        partitura: await montarPartitura(ctx, primeira),
        totalCriadas: partituras.length,
        duplicadosLimpos,
      };
    },
  }),

  criarPartitura: defineAction({
    description:
      "Cria (ou reaproveita, no caso do exemplo) uma partitura a partir de um MusicXML já pronto, como a transcrição de exemplo embutida no aplicativo.",
    request: z.object({
      titulo: z.string().trim().min(1).max(200),
      musicxml: z.string().min(50).max(2_000_000),
      origem: z.enum(["foto", "exemplo", "pdf", "hinario", "importado", "criada"]),
      colecaoId: z.number().int().positive().nullable().optional(),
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
            ...(await montarPartitura(ctx, existente)),
            reaproveitado: true,
          };
        }
      }
      const musicxml = normalizarMusicxml(args.musicxml);
      if (!musicxml.includes("<score-partwise")) {
        throw new Error(
          "Não consegui ler o MusicXML desta partitura (arquivo inválido ou codificado). Nada foi salvo.",
        );
      }
      const colecaoId =
        args.origem === "exemplo"
          ? null
          : await validarColecaoDestino(ctx, args.colecaoId);
      const [row] = await db
        .insert(schema.partituras)
        .values({
          titulo: args.titulo,
          musicxml,
          origem: args.origem,
          colecaoId,
        })
        .returning();
      if (!row) throw new Error("Não consegui salvar a partitura.");
      ctx.invalidateQueries();
      return {
        ...(await montarPartitura(ctx, row)),
        reaproveitado: false,
      };
    },
  }),

  listarPartituras: defineAction({
    description:
      "Lista transcrições salvas, da mais recente para a mais antiga: sem colecaoId, só as avulsas de Minhas transcrições; com colecaoId, só as peças daquela coleção.",
    request: z.object({
      colecaoId: z.number().int().positive().nullable().optional(),
    }),
    response: z.object({
      partituras: z.array(
        z.object({
          id: z.number(),
          titulo: z.string(),
          origem: z.enum(["foto", "exemplo", "pdf", "hinario", "importado", "criada"]),
          colecaoId: z.number().nullable(),
          updatedAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select({
          id: schema.partituras.id,
          titulo: schema.partituras.titulo,
          origem: schema.partituras.origem,
          colecaoId: schema.partituras.colecaoId,
          updatedAt: schema.partituras.updatedAt,
        })
        .from(schema.partituras)
        .where(
          args.colecaoId
            ? eq(schema.partituras.colecaoId, args.colecaoId)
            : isNull(schema.partituras.colecaoId),
        )
        .orderBy(desc(schema.partituras.updatedAt));
      return {
        partituras: rows.map((r) => ({
          id: r.id,
          titulo: r.titulo,
          origem: r.origem,
          colecaoId: r.colecaoId,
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
      return montarPartitura(ctx, row);
    },
  }),

  obterParaImpressao: defineAction({
    description:
      "Devolve título, MusicXML e cabeçalho (autor, andamento e detalhes) de uma peça só para imprimir/salvar em PDF direto do cartão da lista, sem abrir a partitura e sem criar cópia: partituraId para peça salva (Minhas transcrições/coleção), numeroHinario para a principal do Hinário 5 (a cópia editada, se houver, senão a principal da base) ou varianteId para uma variante nomeada (a cópia dela, se houver). Informe exatamente um dos três.",
    request: z.object({
      partituraId: z.number().int().positive().optional(),
      numeroHinario: z.string().trim().min(1).max(10).optional(),
      varianteId: z.number().int().positive().optional(),
    }),
    response: z.object({
      titulo: z.string(),
      musicxml: z.string(),
      autor: z.string().nullable(),
      andamento: z.string().nullable(),
      detalhes: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const pedidos = [args.partituraId, args.numeroHinario, args.varianteId].filter(
        (v) => v !== undefined,
      );
      if (pedidos.length !== 1) {
        throw new Error("Informe uma única peça para imprimir.");
      }
      const db = ctx.db<typeof schema>();
      const cabecalhoHinario = (meta: {
        numero: string;
        compositor: string;
        bpmFaixa: string;
        tonalidade: string;
        ocasiao: string;
        expressao: string;
      }) => ({
        autor: meta.compositor,
        andamento:
          meta.bpmFaixa === "Não confirmado"
            ? "BPM não confirmado"
            : `BPM ${meta.bpmFaixa}`,
        detalhes: `${
          meta.numero.startsWith("C-")
            ? `Coro ${meta.numero.slice(2)}`
            : `Hino ${meta.numero}`
        } do Hinário 5 · ${meta.tonalidade} · ${meta.ocasiao} · ${meta.expressao}`,
      });
      const semCabecalho = { autor: null, andamento: null, detalhes: null };

      if (args.partituraId !== undefined) {
        const [row] = await db
          .select()
          .from(schema.partituras)
          .where(eq(schema.partituras.id, args.partituraId))
          .limit(1);
        if (!row) throw new Error("Transcrição não encontrada.");
        const meta = await metaHinarioDaPartitura(ctx, row);
        return {
          titulo: row.titulo,
          musicxml: normalizarMusicxml(row.musicxml),
          ...(meta ? cabecalhoHinario(meta) : semCabecalho),
        };
      }

      if (args.numeroHinario !== undefined) {
        const [peca] = await db
          .select()
          .from(schema.hinario)
          .where(eq(schema.hinario.numero, args.numeroHinario))
          .limit(1);
        if (!peca) {
          throw new Error("Peça não encontrada na biblioteca do Hinário 5.");
        }
        // Imprime o que o cartão abre: a cópia com as edições do
        // usuário, se houver; senão a principal — sem criar cópia.
        const [copia] = await db
          .select()
          .from(schema.partituras)
          .where(
            and(
              eq(schema.partituras.origem, "hinario"),
              eq(schema.partituras.hinarioNumero, peca.numero),
              isNull(schema.partituras.hinarioVarianteId),
            ),
          )
          .orderBy(desc(schema.partituras.updatedAt))
          .limit(1);
        return {
          titulo: copia?.titulo ?? tituloPadraoHinario(peca),
          musicxml: normalizarMusicxml(copia?.musicxml ?? peca.musicxml),
          ...cabecalhoHinario(peca),
        };
      }

      const [variante] = await db
        .select()
        .from(schema.hinarioVariantes)
        .where(eq(schema.hinarioVariantes.id, args.varianteId ?? 0))
        .limit(1);
      if (!variante) throw new Error("Variante não encontrada.");
      const [copia] = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.hinarioVarianteId, variante.id))
        .orderBy(desc(schema.partituras.updatedAt))
        .limit(1);
      const [principal] = await db
        .select()
        .from(schema.hinario)
        .where(eq(schema.hinario.numero, variante.numero))
        .limit(1);
      return {
        titulo:
          copia?.titulo ??
          tituloCopiaVariante(
            { numero: variante.numero, titulo: variante.titulo },
            variante.nome,
          ),
        musicxml: normalizarMusicxml(copia?.musicxml ?? variante.musicxml),
        ...(principal ? cabecalhoHinario(principal) : semCabecalho),
      };
    },
  }),

  salvarPartitura: defineAction({
    description:
      "Salva as edições (título e MusicXML) de uma transcrição existente. Na cópia de uma variante do Hinário 5, atualiza só a variante — a principal e a marca de incerteza dela não mudam.",
    request: z.object({
      id: z.number().int().positive(),
      titulo: z.string().trim().min(1).max(200),
      musicxml: z.string().min(50).max(2_000_000),
    }),
    response: z.object({
      id: z.number(),
      updatedAt: z.string(),
      editadoHinario: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const musicxml = normalizarMusicxml(args.musicxml);
      if (!musicxml.includes("<score-partwise")) {
        throw new Error("MusicXML inválido: nada foi salvo.");
      }
      const [row] = await db
        .update(schema.partituras)
        .set({ titulo: args.titulo, musicxml, updatedAt: new Date() })
        .where(eq(schema.partituras.id, args.id))
        .returning();
      if (!row) throw new Error("Transcrição não encontrada para salvar.");
      if (row.hinarioVarianteId !== null) {
        const [variante] = await db
          .select()
          .from(schema.hinarioVariantes)
          .where(eq(schema.hinarioVariantes.id, row.hinarioVarianteId))
          .limit(1);
        if (variante) {
          await db
            .update(schema.hinarioVariantes)
            .set({
              titulo: tituloBaseDaCopia(args.titulo, variante.titulo),
              musicxml,
              compassos: contarCompassos(musicxml, variante.compassos),
              updatedAt: new Date(),
            })
            .where(eq(schema.hinarioVariantes.id, variante.id));
        }
      }
      ctx.invalidateQueries();
      const montada = await montarPartitura(ctx, row);
      return {
        id: row.id,
        updatedAt: row.updatedAt.toISOString(),
        editadoHinario: montada.editadoHinario,
      };
    },
  }),

  listarEstudo: defineAction({
    description: "Lista o diário de estudo e os trechos difíceis marcados.",
    request: z.object({}),
    response: z.object({
      sessoes: z.array(z.object({
        id: z.number(), partituraId: z.number().nullable(), titulo: z.string(),
        trecho: z.string(), minutos: z.number(), bpmAlcancado: z.number().nullable(),
        nota: z.string().nullable(), createdAt: z.string(),
      })),
      trechos: z.array(z.object({
        id: z.number(), partituraId: z.number().nullable(), titulo: z.string(),
        compassoInicio: z.number(), compassoFim: z.number(),
        nota: z.string().nullable(), createdAt: z.string(),
      })),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const sessoes = await db.select().from(schema.sessoesEstudo)
        .orderBy(desc(schema.sessoesEstudo.createdAt)).limit(200);
      const trechos = await db.select().from(schema.trechosDificeis)
        .orderBy(desc(schema.trechosDificeis.createdAt)).limit(200);
      return {
        sessoes: sessoes.map((s) => ({ ...s, createdAt: s.createdAt.toISOString() })),
        trechos: trechos.map((t) => ({ ...t, createdAt: t.createdAt.toISOString() })),
      };
    },
  }),

  registrarSessao: defineAction({
    description: "Registra uma sessão de estudo no diário.",
    request: z.object({
      partituraId: z.number().int().positive().nullable(),
      titulo: z.string().trim().min(1).max(200),
      trecho: z.string().trim().min(1).max(120),
      minutos: z.number().int().min(1).max(1440),
      bpmAlcancado: z.number().int().min(20).max(300).nullable(),
      nota: z.string().trim().max(500).nullable(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.sessoesEstudo).values(args).returning();
      if (!row) throw new Error("Não consegui registrar a sessão.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  excluirSessao: defineAction({
    description: "Exclui uma sessão do diário de estudo.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.sessoesEstudo).where(eq(schema.sessoesEstudo.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  marcarTrechoDificil: defineAction({
    description: "Marca um trecho de compassos como difícil para revisão.",
    request: z.object({
      partituraId: z.number().int().positive().nullable(),
      titulo: z.string().trim().min(1).max(200),
      compassoInicio: z.number().int().min(1).max(10000),
      compassoFim: z.number().int().min(1).max(10000),
      nota: z.string().trim().max(500).nullable(),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [row] = await db.insert(schema.trechosDificeis).values({
        ...args,
        compassoInicio: Math.min(args.compassoInicio, args.compassoFim),
        compassoFim: Math.max(args.compassoInicio, args.compassoFim),
      }).returning();
      if (!row) throw new Error("Não consegui marcar o trecho.");
      ctx.invalidateQueries();
      return { id: row.id };
    },
  }),

  excluirTrechoDificil: defineAction({
    description: "Remove a marcação de trecho difícil.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.trechosDificeis).where(eq(schema.trechosDificeis.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  importarHinario: defineAction({
    description:
      "Importa um lote de peças do Hinário 5 (metadados + MusicXML + marca de revisão) para a biblioteca pessoal; idempotente por número, pode repetir sem duplicar. A reimportação da base corrigida atualiza a biblioteca e as cópias ainda sem edição do usuário; cópia editada (✎) nunca é tocada e peça cuja principal o usuário já corrigiu (Salvar na base) é preservada, sem a incerteza voltar.",
    request: z.object({
      pecas: z
        .array(
          z.object({
            numero: z.string().trim().min(1).max(10),
            ordem: z.number().int().min(1).max(1000),
            titulo: z.string().trim().min(1).max(200),
            compositor: z.string().trim().min(1).max(300),
            bpmFaixa: z.string().trim().min(1).max(40),
            bpm: z.number().int().min(20).max(300).nullable(),
            tonalidade: z.string().trim().min(1).max(60),
            ocasiao: z.string().trim().min(1).max(120),
            expressao: z.string().trim().min(1).max(60),
            compassos: z.number().int().min(1).max(10000),
            revisaoNivel: z
              .enum(["divergencia", "incerteza"])
              .nullable()
              .default(null),
            revisaoNota: z.string().max(2000).nullable().default(null),
            musicxml: z.string().min(50).max(2_000_000).optional(),
            musicxmlBase64: z.string().max(4_000_000).optional(),
          }),
        )
        .min(1)
        .max(60),
    }),
    response: z.object({
      importadas: z.number(),
      total: z.number(),
      copiasAtualizadas: z.number(),
      copiasEditadasPreservadas: z.number(),
      principaisCorrigidasPreservadas: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      let copiasAtualizadas = 0;
      let copiasEditadasPreservadas = 0;
      let principaisCorrigidasPreservadas = 0;
      for (const entrada of args.pecas) {
        const { musicxmlBase64, ...resto } = entrada;
        let musicxml = entrada.musicxml ?? "";
        if (!musicxml && musicxmlBase64) {
          const binario = atob(musicxmlBase64);
          const bytes = Uint8Array.from(binario, (c) => c.charCodeAt(0));
          musicxml = normalizarMusicxml(new TextDecoder("utf-8").decode(bytes));
        }
        const peca = { ...resto, musicxml };
        if (!peca.musicxml.includes("<score-partwise")) {
          throw new Error(`MusicXML inválido na peça ${peca.numero}.`);
        }
        const [existente] = await db
          .select()
          .from(schema.hinario)
          .where(eq(schema.hinario.numero, peca.numero))
          .limit(1);
        if (existente) {
          // Principal já corrigida pelo usuário (Salvar na base):
          // a reimportação não a sobrescreve nem traz a incerteza
          // de volta. Variantes também ficam como estão.
          if (existente.baseAtualizadaEm) {
            principaisCorrigidasPreservadas++;
            continue;
          }
          // Antes de trocar a principal: cópia idêntica à principal
          // antiga (nunca editada) acompanha a base nova; cópia
          // diferente é edição do usuário e fica como está. Cópias
          // de variantes nunca são tocadas aqui.
          const copias = await db
            .select()
            .from(schema.partituras)
            .where(
              and(
                eq(schema.partituras.origem, "hinario"),
                eq(schema.partituras.hinarioNumero, peca.numero),
                isNull(schema.partituras.hinarioVarianteId),
              ),
            );
          for (const copia of copias) {
            if (!copiaHinarioEditada(copia, existente)) {
              if (copia.musicxml !== peca.musicxml) {
                await db
                  .update(schema.partituras)
                  .set({
                    musicxml: peca.musicxml,
                    titulo: tituloPadraoHinario(peca),
                    updatedAt: new Date(),
                  })
                  .where(eq(schema.partituras.id, copia.id));
                copiasAtualizadas++;
              }
            } else {
              copiasEditadasPreservadas++;
            }
          }
          await db
            .update(schema.hinario)
            .set({ ...peca, updatedAt: new Date() })
            .where(eq(schema.hinario.id, existente.id));
        } else {
          await db.insert(schema.hinario).values(peca);
        }
      }
      const todas = await db
        .select({ id: schema.hinario.id })
        .from(schema.hinario);
      ctx.invalidateQueries();
      return {
        importadas: args.pecas.length,
        total: todas.length,
        copiasAtualizadas,
        copiasEditadasPreservadas,
        principaisCorrigidasPreservadas,
      };
    },
  }),

  solicitarImportacaoHinario: defineAction({
    description:
      "Dispara a importação/atualização da biblioteca do Hinário 5 (486 peças) a partir da base corrigida nota a nota pelo Hinário Nº 5 de Cordas impresso, já gerada na VM, em lotes.",
    request: z.object({}),
    response: z.object({ ok: z.boolean(), totalAtual: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const atuais = await db
        .select({ id: schema.hinario.id })
        .from(schema.hinario);
      const instrucoes = [
        `Importe/atualize a biblioteca do Hinário 5 (480 hinos + 6 coros) do aplicativo "Transcrição de Partitura" (slug transcricao-de-partitura) com a base corrigida nota a nota pelo Hinário Nº 5 de Cordas impresso, chamando a ação importarHinario em lotes.`,
        ``,
        `Os dados já estão gerados e validados na VM: o índice está em ~/workspace/guia-de-hinos/base-cordas/indice-transcricao.json (486 registros na ordem hinos 1..480 e coros C-1..C-6, com os campos numero, ordem, titulo, compositor, bpmFaixa, bpm, tonalidade, ocasiao, expressao, compassos, revisaoNivel, revisaoNota e arquivo) e cada MusicXML está em ~/workspace/guia-de-hinos/base-cordas/musicxml-transcricao/<arquivo>. Importe o conteúdo exatamente como está, sem reescrever: notas das 4 vozes com tenor dobrado no violoncelo, arcadas acima da haste, arcos/ligaduras por voz, vírgulas, rótulos, barras/ritornelos/casas e andamento na unidade impressa já vêm prontos, sem dinâmica inventada. A ação atualiza a biblioteca e as cópias ainda sem edição; cópias editadas do usuário são preservadas automaticamente, e peça cuja principal o usuário já corrigiu pelo Salvar na base é preservada inteira (principaisCorrigidasPreservadas), sem a marca de incerteza voltar; variantes nomeadas nunca são tocadas.`,
        ``,
        `Procedimento:`,
        `1. Leia o indice-transcricao.json com um script (python3) e monte os lotes de 40 peças na ordem do índice.`,
        `2. Para cada lote, chame a ação importarHinario do aplicativo com {"pecas": [ ... ]}, onde cada peça copia os campos do índice (numero, ordem, titulo, compositor, bpmFaixa, bpm, tonalidade, ocasiao, expressao, compassos, revisaoNivel, revisaoNota) e traz "musicxmlBase64": {"$file": "/home/hatch/workspace/guia-de-hinos/base-cordas/musicxml-transcricao/<arquivo>"}. Passe cada MusicXML com $file exatamente assim, sem ler nem reescrever o conteúdo. revisaoNivel/revisaoNota podem ser null — passe como estão.`,
        `3. A importação é idempotente por número: se um lote falhar, tente de novo o mesmo lote; não duplica. Continue até importar as 486 peças e confira a resposta final: total deve ser 486. Some copiasAtualizadas, copiasEditadasPreservadas e principaisCorrigidasPreservadas dos lotes para o relatório.`,
        `4. Não altere títulos, autores, BPM, notas nem marcas de revisão; não inclua letras/poesias (não há nenhuma nos arquivos); não copie os arquivos para nenhum outro lugar e não publique nada externamente — é biblioteca pessoal do usuário, dentro do aplicativo dele.`,
      ].join("\n");
      const tarefa = await ctx.agent.spawnTask(instrucoes, {
        expectsAction: "importarHinario",
        dedupeKey: `importar-hinario-5-${crypto.randomUUID()}`,
      });
      if (!tarefa.ok) {
        throw new Error(
          `Não consegui acionar a importação do Hinário 5. Tente de novo. (detalhe: ${tarefa.error})`,
        );
      }
      return { ok: true, totalAtual: atuais.length };
    },
  }),

  listarHinario: defineAction({
    description:
      "Lista a biblioteca do Hinário 5 só com metadados da partitura principal de cada peça (número, título, autor, BPM, tonalidade, ocasião, expressão, marca de revisão, data de atualização da base e variantes nomeadas guardadas junto ao hino), com busca por número/título/autor e filtros de ocasião, expressão, tipo (hinos/coros) e só conferir — este filtro olha só a marca da principal; variante nunca entra nele.",
    request: z.object({
      busca: z.string().max(120).default(""),
      ocasiao: z.string().max(60).default(""),
      expressao: z.string().max(60).default(""),
      tipo: z.enum(["todos", "hinos", "coros"]).default("todos"),
      somenteRevisao: z.boolean().default(false),
      limite: z.number().int().min(1).max(600).default(60),
      deslocamento: z.number().int().min(0).max(10000).default(0),
    }),
    response: z.object({
      totalBiblioteca: z.number(),
      total: z.number(),
      totalEditados: z.number(),
      totalRevisao: z.number(),
      ocasioes: z.array(
        z.object({ nome: z.string(), total: z.number() }),
      ),
      expressoes: z.array(z.string()),
      itens: z.array(
        z.object({
          numero: z.string(),
          titulo: z.string(),
          compositor: z.string(),
          bpmFaixa: z.string(),
          bpm: z.number().nullable(),
          tonalidade: z.string(),
          ocasiao: z.string(),
          expressao: z.string(),
          compassos: z.number(),
          revisaoNivel: z.enum(["divergencia", "incerteza"]).nullable(),
          revisaoNota: z.string().nullable(),
          baseAtualizadaEm: z.string().nullable(),
          temCopia: z.boolean(),
          editado: z.boolean(),
          variantes: z.array(
            z.object({ id: z.number(), nome: z.string() }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const linhas = await db
        .select({
          numero: schema.hinario.numero,
          ordem: schema.hinario.ordem,
          titulo: schema.hinario.titulo,
          compositor: schema.hinario.compositor,
          bpmFaixa: schema.hinario.bpmFaixa,
          bpm: schema.hinario.bpm,
          tonalidade: schema.hinario.tonalidade,
          ocasiao: schema.hinario.ocasiao,
          expressao: schema.hinario.expressao,
          compassos: schema.hinario.compassos,
          revisaoNivel: schema.hinario.revisaoNivel,
          revisaoNota: schema.hinario.revisaoNota,
          baseAtualizadaEm: schema.hinario.baseAtualizadaEm,
        })
        .from(schema.hinario)
        .orderBy(asc(schema.hinario.ordem));
      const copias = await db
        .select({ numero: schema.partituras.hinarioNumero })
        .from(schema.partituras)
        .where(
          and(
            eq(schema.partituras.origem, "hinario"),
            isNull(schema.partituras.hinarioVarianteId),
          ),
        );
      const comCopia = new Set(
        copias.map((c) => c.numero).filter((n): n is string => Boolean(n)),
      );
      // Variantes ficam junto ao hino, sem marca de revisão: a marca
      // e o filtro "Só conferir" são só da partitura principal.
      const linhasVariantes = await db
        .select({
          id: schema.hinarioVariantes.id,
          numero: schema.hinarioVariantes.numero,
          nome: schema.hinarioVariantes.nome,
        })
        .from(schema.hinarioVariantes)
        .orderBy(
          asc(schema.hinarioVariantes.createdAt),
          asc(schema.hinarioVariantes.id),
        );
      const variantesPorNumero = new Map<
        string,
        { id: number; nome: string }[]
      >();
      for (const v of linhasVariantes) {
        const lista = variantesPorNumero.get(v.numero) ?? [];
        lista.push({ id: v.id, nome: v.nome });
        variantesPorNumero.set(v.numero, lista);
      }
      const editados = await numerosHinarioEditados(ctx);
      const normalizar = (texto: string) =>
        texto
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, " ")
          .trim();
      const busca = normalizar(args.busca);
      // "Jovens e menores" é ocasião derivada por faixa de número
      // (hinos 431 a 480), sem alterar a ocasião gravada das peças.
      const OCASIAO_JOVENS_E_MENORES = "Jovens e menores";
      const ehJovensEMenores = (numero: string) => {
        if (!/^\d+$/.test(numero)) return false;
        const n = Number(numero);
        return n >= 431 && n <= 480;
      };
      const filtradas = linhas.filter((l) => {
        const ehCoro = l.numero.startsWith("C-");
        if (args.tipo === "hinos" && ehCoro) return false;
        if (args.tipo === "coros" && !ehCoro) return false;
        if (args.ocasiao === OCASIAO_JOVENS_E_MENORES) {
          if (!ehJovensEMenores(l.numero)) return false;
        } else if (
          args.ocasiao &&
          !l.ocasiao.split(",").map((o) => o.trim()).includes(args.ocasiao)
        )
          return false;
        if (args.expressao && l.expressao !== args.expressao) return false;
        if (args.somenteRevisao && !l.revisaoNivel) return false;
        if (!busca) return true;
        return (
          normalizar(l.numero) === busca ||
          normalizar(l.numero.replace("C-", "coro ")) === busca ||
          normalizar(l.titulo).includes(busca) ||
          normalizar(l.compositor).includes(busca)
        );
      });
      // Contagem por ocasião com a mesma regra do filtro: peça com
      // múltiplas ocasiões conta em cada uma (a soma passa de 486).
      const contagemOcasioes = new Map<string, number>();
      for (const l of linhas) {
        for (const nome of new Set(
          l.ocasiao.split(",").map((o) => o.trim()).filter(Boolean),
        )) {
          contagemOcasioes.set(nome, (contagemOcasioes.get(nome) ?? 0) + 1);
        }
        if (ehJovensEMenores(l.numero)) {
          contagemOcasioes.set(
            OCASIAO_JOVENS_E_MENORES,
            (contagemOcasioes.get(OCASIAO_JOVENS_E_MENORES) ?? 0) + 1,
          );
        }
      }
      const ocasioes = [...contagemOcasioes.entries()]
        .map(([nome, total]) => ({ nome, total }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
      const expressoes = [...new Set(linhas.map((l) => l.expressao))].sort(
        (a, b) => a.localeCompare(b, "pt-BR"),
      );
      return {
        totalBiblioteca: linhas.length,
        total: filtradas.length,
        totalEditados: editados.size,
        totalRevisao: linhas.filter((l) => l.revisaoNivel).length,
        ocasioes,
        expressoes,
        itens: filtradas
          .slice(args.deslocamento, args.deslocamento + args.limite)
          .map(({ ordem: _ordem, baseAtualizadaEm, ...item }) => ({
            ...item,
            baseAtualizadaEm: baseAtualizadaEm?.toISOString() ?? null,
            temCopia: comCopia.has(item.numero),
            editado: editados.has(item.numero),
            variantes: variantesPorNumero.get(item.numero) ?? [],
          })),
      };
    },
  }),

  abrirHinario: defineAction({
    description:
      "Abre a partitura principal de uma peça do Hinário 5 pelo número como cópia editável dentro da coleção Hinário 5, sem aparecer em Minhas transcrições (reaproveita a cópia com as edições do usuário; a principal só muda pelo Salvar na base como principal). Variantes abrem pela ação abrirVarianteHinario.",
    request: z.object({ numero: z.string().trim().min(1).max(10) }),
    response: partituraResponse.extend({
      numero: z.string(),
      compositor: z.string(),
      bpmFaixa: z.string(),
      tonalidade: z.string(),
      ocasiao: z.string(),
      expressao: z.string(),
      revisaoNivel: z.enum(["divergencia", "incerteza"]).nullable(),
      revisaoNota: z.string().nullable(),
      baseAtualizadaEm: z.string().nullable(),
      reaproveitado: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [peca] = await db
        .select()
        .from(schema.hinario)
        .where(eq(schema.hinario.numero, args.numero))
        .limit(1);
      if (!peca) throw new Error("Peça não encontrada na biblioteca do Hinário 5.");
      const meta = {
        numero: peca.numero,
        compositor: peca.compositor,
        bpmFaixa: peca.bpmFaixa,
        tonalidade: peca.tonalidade,
        ocasiao: peca.ocasiao,
        expressao: peca.expressao,
        revisaoNivel: peca.revisaoNivel,
        revisaoNota: peca.revisaoNota,
        baseAtualizadaEm: peca.baseAtualizadaEm?.toISOString() ?? null,
      };
      const [copia] = await db
        .select()
        .from(schema.partituras)
        .where(
          and(
            eq(schema.partituras.origem, "hinario"),
            eq(schema.partituras.hinarioNumero, peca.numero),
            isNull(schema.partituras.hinarioVarianteId),
          ),
        )
        .orderBy(desc(schema.partituras.updatedAt))
        .limit(1);
      if (copia) {
        // Segurança da migração: cópia antiga sem coleção entra na
        // coleção Hinário 5 ao ser reaberta, sem perder edições.
        const destino = await colecaoHinario(ctx);
        const copiaNaColecao =
          copia.colecaoId === destino.id
            ? copia
            : ((
                await db
                  .update(schema.partituras)
                  .set({ colecaoId: destino.id })
                  .where(eq(schema.partituras.id, copia.id))
                  .returning()
              )[0] ?? copia);
        return {
          ...(await montarPartitura(ctx, copiaNaColecao)),
          ...meta,
          reaproveitado: true,
        };
      }
      const destino = await colecaoHinario(ctx);
      const [row] = await db
        .insert(schema.partituras)
        .values({
          titulo: tituloPadraoHinario(peca),
          musicxml: peca.musicxml,
          origem: "hinario",
          hinarioNumero: peca.numero,
          colecaoId: destino.id,
        })
        .returning();
      if (!row) throw new Error("Não consegui abrir a peça do Hinário 5.");
      ctx.invalidateQueries();
      return {
        ...(await montarPartitura(ctx, row)),
        ...meta,
        reaproveitado: false,
      };
    },
  }),

  musicxmlBibliotecaHinario: defineAction({
    description:
      "Devolve o MusicXML original de uma peça da biblioteca do Hinário 5 pelo número, para restaurar as barras (ritornelo, dupla, final e casas) numa cópia editável antiga sem tocar nas notas do usuário.",
    request: z.object({ numero: z.string().trim().min(1).max(10) }),
    response: z.object({ numero: z.string(), musicxml: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [peca] = await db
        .select({
          numero: schema.hinario.numero,
          musicxml: schema.hinario.musicxml,
        })
        .from(schema.hinario)
        .where(eq(schema.hinario.numero, args.numero))
        .limit(1);
      if (!peca) throw new Error("Peça não encontrada na biblioteca do Hinário 5.");
      return { numero: peca.numero, musicxml: peca.musicxml };
    },
  }),

  exportarBaseHinario: defineAction({
    description:
      "Exporta um lote da base do Hinário 5 (metadados + MusicXML da partitura principal de cada peça, marca de revisão e data de atualização da base, mais as variantes nomeadas com o MusicXML delas), para baixar a coleção inteira como banco de dados reutilizável em JSON/MusicXML para próximos projetos. Principal corrigida pelo Salvar na base sai já corrigida e sem marca.",
    request: z.object({
      deslocamento: z.number().int().min(0).max(10000).default(0),
      limite: z.number().int().min(1).max(60).default(40),
    }),
    response: z.object({
      total: z.number(),
      pecas: z.array(
        z.object({
          numero: z.string(),
          ordem: z.number(),
          titulo: z.string(),
          compositor: z.string(),
          bpmFaixa: z.string(),
          bpm: z.number().nullable(),
          tonalidade: z.string(),
          ocasiao: z.string(),
          expressao: z.string(),
          compassos: z.number(),
          revisaoNivel: z.enum(["divergencia", "incerteza"]).nullable(),
          revisaoNota: z.string().nullable(),
          baseAtualizadaEm: z.string().nullable(),
          arquivo: z.string(),
          musicxml: z.string(),
          variantes: z.array(
            varianteResponse.extend({
              arquivo: z.string(),
              musicxml: z.string(),
            }),
          ),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const linhas = await db
        .select()
        .from(schema.hinario)
        .orderBy(asc(schema.hinario.ordem));
      const lote = linhas.slice(
        args.deslocamento,
        args.deslocamento + args.limite,
      );
      const variantes =
        lote.length === 0
          ? []
          : await db
              .select()
              .from(schema.hinarioVariantes)
              .where(
                inArray(
                  schema.hinarioVariantes.numero,
                  lote.map((p) => p.numero),
                ),
              )
              .orderBy(
                asc(schema.hinarioVariantes.createdAt),
                asc(schema.hinarioVariantes.id),
              );
      const variantesPorNumero = new Map<string, LinhaVariante[]>();
      for (const v of variantes) {
        const lista = variantesPorNumero.get(v.numero) ?? [];
        lista.push(v);
        variantesPorNumero.set(v.numero, lista);
      }
      const slugNome = (nome: string) =>
        nome
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-+|-+$/g, "") || "variante";
      return {
        total: linhas.length,
        pecas: lote.map((p) => ({
          numero: p.numero,
          ordem: p.ordem,
          titulo: p.titulo,
          compositor: p.compositor,
          bpmFaixa: p.bpmFaixa,
          bpm: p.bpm,
          tonalidade: p.tonalidade,
          ocasiao: p.ocasiao,
          expressao: p.expressao,
          compassos: p.compassos,
          revisaoNivel: p.revisaoNivel,
          revisaoNota: p.revisaoNota,
          baseAtualizadaEm: p.baseAtualizadaEm?.toISOString() ?? null,
          arquivo: p.numero.startsWith("C-")
            ? `coro-${p.numero.slice(2)}.musicxml`
            : `hino-${p.numero}.musicxml`,
          musicxml: p.musicxml,
          variantes: (variantesPorNumero.get(p.numero) ?? []).map((v) => ({
            ...montarVariante(v),
            arquivo: `${p.numero.startsWith("C-") ? `coro-${p.numero.slice(2)}` : `hino-${p.numero}`}-variante-${slugNome(v.nome)}.musicxml`,
            musicxml: v.musicxml,
          })),
        })),
      };
    },
  }),

  listarColecoes: defineAction({
    description:
      "Lista as coleções com a contagem de peças: a permanente Hinário 5 (486 peças da biblioteca e quantas têm cópia editada) e as coleções criadas pelo usuário.",
    request: z.object({}),
    response: z.object({
      colecoes: z.array(
        colecaoResponse.extend({
          totalPecas: z.number(),
          totalEditadas: z.number(),
        }),
      ),
      copiasHinario: z.number(),
      editadasHinario: z.number(),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      await colecaoHinario(ctx);
      const todas = await db.select().from(schema.colecoes);
      const pecas = await db
        .select({ colecaoId: schema.partituras.colecaoId })
        .from(schema.partituras);
      const biblioteca = await db
        .select({ id: schema.hinario.id })
        .from(schema.hinario);
      const copias = await db
        .select({ id: schema.partituras.id })
        .from(schema.partituras)
        .where(
          and(
            eq(schema.partituras.origem, "hinario"),
            isNull(schema.partituras.hinarioVarianteId),
          ),
        );
      const editados = await numerosHinarioEditados(ctx);
      const contagem = new Map<number, number>();
      for (const p of pecas) {
        if (p.colecaoId !== null) {
          contagem.set(p.colecaoId, (contagem.get(p.colecaoId) ?? 0) + 1);
        }
      }
      const colecoes = todas
        .map((c) => ({
          id: c.id,
          nome: c.nome,
          tipo: c.tipo,
          totalPecas:
            c.tipo === "hinario" ? biblioteca.length : (contagem.get(c.id) ?? 0),
          totalEditadas: c.tipo === "hinario" ? editados.size : 0,
        }))
        .sort((a, b) =>
          a.tipo === b.tipo
            ? a.nome.localeCompare(b.nome, "pt-BR")
            : a.tipo === "hinario"
              ? -1
              : 1,
        );
      return {
        colecoes,
        copiasHinario: copias.length,
        editadasHinario: editados.size,
      };
    },
  }),

  criarColecao: defineAction({
    description:
      "Cria uma coleção do usuário (ex.: Vivaldi) para guardar transcrições fora de Minhas transcrições.",
    request: z.object({ nome: z.string().trim().min(1).max(80) }),
    response: colecaoResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const nome = args.nome.trim();
      const existentes = await db.select().from(schema.colecoes);
      if (
        existentes.some(
          (c) => c.nome.toLowerCase() === nome.toLowerCase(),
        )
      ) {
        throw new Error(`Já existe uma coleção chamada “${nome}”.`);
      }
      const [row] = await db
        .insert(schema.colecoes)
        .values({ nome, tipo: "usuario" })
        .returning();
      if (!row) throw new Error("Não consegui criar a coleção.");
      ctx.invalidateQueries();
      return { id: row.id, nome: row.nome, tipo: row.tipo };
    },
  }),

  renomearColecao: defineAction({
    description:
      "Renomeia uma coleção do usuário. A coleção Hinário 5 é permanente e não pode ser renomeada.",
    request: z.object({
      id: z.number().int().positive(),
      nome: z.string().trim().min(1).max(80),
    }),
    response: colecaoResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [colecao] = await db
        .select()
        .from(schema.colecoes)
        .where(eq(schema.colecoes.id, args.id))
        .limit(1);
      if (!colecao) throw new Error("Coleção não encontrada.");
      if (colecao.tipo === "hinario") {
        throw new Error("A coleção Hinário 5 é permanente e não pode ser renomeada.");
      }
      const nome = args.nome.trim();
      const existentes = await db.select().from(schema.colecoes);
      if (
        existentes.some(
          (c) => c.id !== args.id && c.nome.toLowerCase() === nome.toLowerCase(),
        )
      ) {
        throw new Error(`Já existe uma coleção chamada “${nome}”.`);
      }
      const [row] = await db
        .update(schema.colecoes)
        .set({ nome, updatedAt: new Date() })
        .where(eq(schema.colecoes.id, args.id))
        .returning();
      if (!row) throw new Error("Coleção não encontrada.");
      ctx.invalidateQueries();
      return { id: row.id, nome: row.nome, tipo: row.tipo };
    },
  }),

  excluirColecao: defineAction({
    description:
      "Exclui uma coleção do usuário sem apagar as peças: elas voltam a avulsas em Minhas transcrições. A coleção Hinário 5 não pode ser excluída.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), pecasLiberadas: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [colecao] = await db
        .select()
        .from(schema.colecoes)
        .where(eq(schema.colecoes.id, args.id))
        .limit(1);
      if (!colecao) throw new Error("Coleção não encontrada.");
      if (colecao.tipo === "hinario") {
        throw new Error("A coleção Hinário 5 é permanente e não pode ser excluída.");
      }
      const pecas = await db
        .select({ id: schema.partituras.id })
        .from(schema.partituras)
        .where(eq(schema.partituras.colecaoId, args.id));
      await db
        .update(schema.partituras)
        .set({ colecaoId: null })
        .where(eq(schema.partituras.colecaoId, args.id));
      await db
        .delete(schema.colecoes)
        .where(eq(schema.colecoes.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, pecasLiberadas: pecas.length };
    },
  }),

  moverPartitura: defineAction({
    description:
      "Move uma peça comum entre coleções do usuário ou de volta para avulsa (Minhas transcrições). Cópia editada do Hinário 5 não sai da coleção Hinário 5.",
    request: z.object({
      id: z.number().int().positive(),
      colecaoId: z.number().int().positive().nullable(),
    }),
    response: z.object({
      id: z.number(),
      colecao: colecaoResponse.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [peca] = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.id, args.id))
        .limit(1);
      if (!peca) throw new Error("Transcrição não encontrada.");
      if (peca.origem === "hinario") {
        throw new Error(
          "Peça do Hinário 5 fica na coleção Hinário 5. Para desfazer as edições, use Restaurar original.",
        );
      }
      const destino = await validarColecaoDestino(ctx, args.colecaoId);
      const [row] = await db
        .update(schema.partituras)
        .set({ colecaoId: destino })
        .where(eq(schema.partituras.id, args.id))
        .returning();
      if (!row) throw new Error("Transcrição não encontrada.");
      ctx.invalidateQueries();
      const montada = await montarPartitura(ctx, row);
      return { id: row.id, colecao: montada.colecao };
    },
  }),

  listarVariantesHinario: defineAction({
    description:
      "Lista as variantes nomeadas guardadas junto a uma peça do Hinário 5, com a marca de revisão e a data de atualização da partitura principal. Variante nunca carrega marca de incerteza/divergência — a marca é só da principal.",
    request: z.object({ numero: z.string().trim().min(1).max(10) }),
    response: z.object({
      numero: z.string(),
      revisaoNivel: z.enum(["divergencia", "incerteza"]).nullable(),
      revisaoNota: z.string().nullable(),
      baseAtualizadaEm: z.string().nullable(),
      variantes: z.array(varianteResponse),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [principal] = await db
        .select()
        .from(schema.hinario)
        .where(eq(schema.hinario.numero, args.numero))
        .limit(1);
      if (!principal) {
        throw new Error("Peça não encontrada na biblioteca do Hinário 5.");
      }
      return {
        numero: principal.numero,
        revisaoNivel: principal.revisaoNivel,
        revisaoNota: principal.revisaoNota,
        baseAtualizadaEm: principal.baseAtualizadaEm?.toISOString() ?? null,
        variantes: await variantesDaPeca(ctx, principal),
      };
    },
  }),

  salvarNaBaseHinario: defineAction({
    description:
      "Salva a partitura aberta do Hinário 5 na base. Como principal (só a partir da cópia da principal): substitui a principal anterior, retira a marca de incerteza/divergência e o selo Editado, registra a data e a exportação passa a trazer a correção. Como variante: guarda/atualiza uma variante nomeada junto ao hino, sem tocar na principal nem na marca dela; variante nunca vira a principal.",
    request: z.object({
      id: z.number().int().positive(),
      titulo: z.string().trim().min(1).max(200),
      musicxml: z.string().min(50).max(2_000_000),
      modo: z.enum(["principal", "variante"]),
      nomeVariante: z.string().trim().max(80).optional(),
      // Atualizar a variante aberta (renomear inclusive); sem ele,
      // modo variante cria uma variante nova com nomeVariante.
      varianteId: z.number().int().positive().optional(),
    }),
    response: z.object({
      modo: z.enum(["principal", "variante"]),
      numero: z.string(),
      partitura: partituraResponse,
      variante: varianteResponse.nullable(),
      variantes: z.array(varianteResponse),
      revisaoNivel: z.enum(["divergencia", "incerteza"]).nullable(),
      baseAtualizadaEm: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const musicxml = normalizarMusicxml(args.musicxml);
      if (!musicxml.includes("<score-partwise")) {
        throw new Error("MusicXML inválido: nada foi salvo na base.");
      }
      const [copia] = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.id, args.id))
        .limit(1);
      if (!copia || copia.origem !== "hinario" || !copia.hinarioNumero) {
        throw new Error("Esta partitura não é uma peça do Hinário 5.");
      }
      const [principal] = await db
        .select()
        .from(schema.hinario)
        .where(eq(schema.hinario.numero, copia.hinarioNumero))
        .limit(1);
      if (!principal) {
        throw new Error("Peça não encontrada na biblioteca do Hinário 5.");
      }
      const tituloBase = tituloBaseDaCopia(args.titulo, principal.titulo);
      const versao = {
        titulo: tituloBase,
        musicxml: musicxmlComTitulo(musicxml, tituloBase),
        compassos: contarCompassos(musicxml, principal.compassos),
      };

      if (args.modo === "principal") {
        if (copia.hinarioVarianteId !== null) {
          throw new Error(
            "Variante não vira a partitura principal. Abra a principal do hino para corrigir e salvar na base.",
          );
        }
        const { copia: copiaAtualizada, baseAtualizadaEm } =
          await aplicarComoPrincipal(ctx, principal, copia.id, versao);
        ctx.invalidateQueries();
        return {
          modo: "principal" as const,
          numero: principal.numero,
          partitura: await montarPartitura(ctx, copiaAtualizada),
          variante: null,
          variantes: await variantesDaPeca(ctx, principal),
          revisaoNivel: null,
          baseAtualizadaEm,
        };
      }

      const nome = args.nomeVariante?.trim() ?? "";
      if (!nome) throw new Error("Dê um nome à variante.");
      const existentes = await db
        .select()
        .from(schema.hinarioVariantes)
        .where(eq(schema.hinarioVariantes.numero, principal.numero));
      if (
        existentes.some(
          (v) =>
            v.id !== args.varianteId &&
            v.nome.toLowerCase() === nome.toLowerCase(),
        )
      ) {
        throw new Error(
          `Já existe uma variante chamada “${nome}” neste hino. Escolha outro nome.`,
        );
      }
      const agora = new Date();
      let varianteSalva: LinhaVariante;
      let copiaAtualizada: typeof schema.partituras.$inferSelect;
      if (args.varianteId !== undefined) {
        if (copia.hinarioVarianteId !== args.varianteId) {
          throw new Error(
            "Só a variante aberta pode ser atualizada. Abra a variante para editar.",
          );
        }
        const [atualizada] = await db
          .update(schema.hinarioVariantes)
          .set({ nome, ...versao, updatedAt: agora })
          .where(eq(schema.hinarioVariantes.id, args.varianteId))
          .returning();
        if (!atualizada) throw new Error("Variante não encontrada.");
        varianteSalva = atualizada;
        const [copiaNova] = await db
          .update(schema.partituras)
          .set({
            titulo: tituloCopiaVariante(
              { numero: principal.numero, titulo: tituloBase },
              nome,
            ),
            musicxml: versao.musicxml,
            updatedAt: agora,
          })
          .where(eq(schema.partituras.id, copia.id))
          .returning();
        if (!copiaNova) throw new Error("Não consegui atualizar a variante aberta.");
        copiaAtualizada = copiaNova;
      } else {
        // Grava o que está aberto antes de fotografar a variante,
        // para nenhuma edição recente ficar de fora.
        const [copiaNova] = await db
          .update(schema.partituras)
          .set({ titulo: args.titulo, musicxml, updatedAt: agora })
          .where(eq(schema.partituras.id, copia.id))
          .returning();
        if (!copiaNova) throw new Error("Não consegui salvar a partitura aberta.");
        copiaAtualizada = copiaNova;
        if (copia.hinarioVarianteId !== null) {
          await db
            .update(schema.hinarioVariantes)
            .set({ ...versao, updatedAt: agora })
            .where(eq(schema.hinarioVariantes.id, copia.hinarioVarianteId));
        }
        const [nova] = await db
          .insert(schema.hinarioVariantes)
          .values({ numero: principal.numero, nome, ...versao })
          .returning();
        if (!nova) throw new Error("Não consegui guardar a variante.");
        varianteSalva = nova;
      }
      ctx.invalidateQueries();
      return {
        modo: "variante" as const,
        numero: principal.numero,
        partitura: await montarPartitura(ctx, copiaAtualizada),
        variante: montarVariante(varianteSalva),
        variantes: await variantesDaPeca(ctx, principal),
        revisaoNivel: principal.revisaoNivel,
        baseAtualizadaEm: principal.baseAtualizadaEm?.toISOString() ?? null,
      };
    },
  }),

  abrirVarianteHinario: defineAction({
    description:
      "Abre uma variante nomeada do Hinário 5 na cópia editável própria dela, dentro da coleção Hinário 5 — editável, tocável e exportável, sem tocar na partitura principal nem na marca de incerteza dela.",
    request: z.object({ varianteId: z.number().int().positive() }),
    response: partituraResponse.extend({ variante: varianteResponse }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [variante] = await db
        .select()
        .from(schema.hinarioVariantes)
        .where(eq(schema.hinarioVariantes.id, args.varianteId))
        .limit(1);
      if (!variante) throw new Error("Variante não encontrada.");
      const destino = await colecaoHinario(ctx);
      const [existente] = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.hinarioVarianteId, variante.id))
        .orderBy(desc(schema.partituras.updatedAt))
        .limit(1);
      if (existente) {
        const copia =
          existente.colecaoId === destino.id
            ? existente
            : ((
                await db
                  .update(schema.partituras)
                  .set({ colecaoId: destino.id })
                  .where(eq(schema.partituras.id, existente.id))
                  .returning()
              )[0] ?? existente);
        return {
          ...(await montarPartitura(ctx, copia)),
          variante: montarVariante(variante),
        };
      }
      const [row] = await db
        .insert(schema.partituras)
        .values({
          titulo: tituloCopiaVariante(
            { numero: variante.numero, titulo: variante.titulo },
            variante.nome,
          ),
          musicxml: variante.musicxml,
          origem: "hinario",
          hinarioNumero: variante.numero,
          hinarioVarianteId: variante.id,
          colecaoId: destino.id,
        })
        .returning();
      if (!row) throw new Error("Não consegui abrir a variante.");
      ctx.invalidateQueries();
      return {
        ...(await montarPartitura(ctx, row)),
        variante: montarVariante(variante),
      };
    },
  }),

  excluirVarianteHinario: defineAction({
    description:
      "Exclui uma variante nomeada do Hinário 5 e a cópia editável dela. A partitura principal e a marca de incerteza dela não mudam.",
    request: z.object({ varianteId: z.number().int().positive() }),
    response: z.object({ ok: z.boolean(), numero: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [variante] = await db
        .select()
        .from(schema.hinarioVariantes)
        .where(eq(schema.hinarioVariantes.id, args.varianteId))
        .limit(1);
      if (!variante) throw new Error("Variante não encontrada.");
      await db
        .delete(schema.partituras)
        .where(eq(schema.partituras.hinarioVarianteId, variante.id));
      await db
        .delete(schema.hinarioVariantes)
        .where(eq(schema.hinarioVariantes.id, variante.id));
      ctx.invalidateQueries();
      return { ok: true, numero: variante.numero };
    },
  }),

  restaurarOriginalHinario: defineAction({
    description:
      "Restaura a cópia editada da partitura principal de uma peça do Hinário 5 à principal da biblioteca, descartando as edições da cópia e removendo a marca de editado; diário, trechos e variantes são preservados.",
    request: z.object({ id: z.number().int().positive() }),
    response: partituraResponse,
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [copia] = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.id, args.id))
        .limit(1);
      if (!copia || copia.origem !== "hinario" || !copia.hinarioNumero) {
        throw new Error("Esta partitura não é uma cópia do Hinário 5.");
      }
      if (copia.hinarioVarianteId !== null) {
        throw new Error(
          "Esta é uma variante do hino; restaurar vale só para a cópia da principal.",
        );
      }
      const [original] = await db
        .select()
        .from(schema.hinario)
        .where(eq(schema.hinario.numero, copia.hinarioNumero))
        .limit(1);
      if (!original) {
        throw new Error("Peça não encontrada na biblioteca do Hinário 5.");
      }
      const destino = await colecaoHinario(ctx);
      const [row] = await db
        .update(schema.partituras)
        .set({
          titulo: tituloPadraoHinario(original),
          musicxml: original.musicxml,
          colecaoId: destino.id,
          updatedAt: new Date(),
        })
        .where(eq(schema.partituras.id, copia.id))
        .returning();
      if (!row) throw new Error("Não consegui restaurar o original.");
      ctx.invalidateQueries();
      return montarPartitura(ctx, row);
    },
  }),

  substituirPartituraReimportada: defineAction({
    description:
      "Substitui uma transcrição errada pela versão reimportada e conferida contra o impresso: apaga a antiga (só se o id e o título conferirem) e salva a nova no lugar, sem duplicata sobrando. Se a nova já estiver salva igual, não cria outra.",
    request: z.object({
      excluirId: z.number().int().positive(),
      titulo: z.string().trim().min(1).max(200),
      // MusicXML reimportado pronto, OU mapa de arcadas conferido
      // contra o impresso aplicado sobre a transcrição guardada
      // (compasso -> [arcada U/D/-, acento] por nota, null = pausa).
      musicxml: z.string().min(50).max(2_000_000).optional(),
      mapaArcadas: z
        .record(
          z.string().regex(/^\d+$/),
          z
            .array(
              z.union([
                z.null(),
                z.tuple([z.enum(["U", "D", "-"]), z.boolean()]),
              ]),
            )
            .max(64),
        )
        .optional(),
      casas: z
        .array(
          z.object({
            compasso: z.number().int().positive(),
            numero: z.string().trim().min(1).max(10),
          }),
        )
        .max(10)
        .optional(),
      saltos: z
        .array(
          z.object({
            compasso: z.number().int().positive(),
            tipo: z.enum([
              "segno",
              "coda",
              "tocoda",
              "dalsegno",
              "dacapo",
              "fine",
            ]),
            texto: z.string().trim().max(60).optional(),
          }),
        )
        .max(10)
        .optional(),
      origem: z.enum(["foto", "pdf", "importado"]).default("foto"),
    }),
    response: z.object({
      id: z.number(),
      excluiuAntiga: z.boolean(),
      reaproveitado: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const [antiga] = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.id, args.excluirId))
        .limit(1);
      let musicxml: string;
      if (args.musicxml) {
        musicxml = normalizarMusicxml(args.musicxml);
      } else if (args.mapaArcadas && antiga && antiga.titulo === args.titulo) {
        musicxml = aplicarMapaDeArcadas(
          normalizarMusicxml(antiga.musicxml),
          args.mapaArcadas,
          args.casas ?? [],
          args.saltos ?? [],
        );
      } else {
        throw new Error(
          "Reimportação sem MusicXML nem mapa de arcadas sobre a peça guardada. Nada foi apagado nem salvo.",
        );
      }
      if (!musicxml.includes("<score-partwise")) {
        throw new Error(
          "Não consegui ler o MusicXML da reimportação (arquivo inválido ou codificado). Nada foi apagado nem salvo.",
        );
      }
      // Já substituída antes (mesma versão salva): não duplica.
      const iguais = await db
        .select()
        .from(schema.partituras)
        .where(eq(schema.partituras.titulo, args.titulo));
      const jaSalva = iguais.find(
        (p) => p.id !== args.excluirId && p.musicxml === musicxml,
      );
      if (jaSalva) {
        return { id: jaSalva.id, excluiuAntiga: false, reaproveitado: true };
      }
      // A antiga só sai se for mesmo a peça combinada (id + título);
      // id reaproveitado por outra peça nunca é apagado.
      let excluiuAntiga = false;
      let colecaoId: number | null = null;
      if (antiga && antiga.titulo === args.titulo) {
        colecaoId = antiga.colecaoId;
        await db
          .delete(schema.partituras)
          .where(eq(schema.partituras.id, antiga.id));
        excluiuAntiga = true;
      }
      const [row] = await db
        .insert(schema.partituras)
        .values({ titulo: args.titulo, musicxml, origem: args.origem, colecaoId })
        .returning();
      if (!row) throw new Error("Não consegui salvar a partitura reimportada.");
      ctx.invalidateQueries();
      return { id: row.id, excluiuAntiga, reaproveitado: false };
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
