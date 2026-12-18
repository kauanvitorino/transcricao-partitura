// Leitura e edição do MusicXML no navegador (DOM de verdade).
// Cada nota é localizada por { parte, compasso, índice no compasso },
// o mesmo endereço que o clique na partitura desenhada devolve.

/**
 * Tempos fixos que a fermata acrescenta na reprodução, independente da
 * figura: o valor da nota/pausa + 3 tempos do andamento (semínima de
 * 1 tempo dura 4; mínima de 2 dura 5; colcheia de meio tempo dura 3,5).
 */
export const TEMPOS_EXTRA_FERMATA = 3;

export interface NotaRef {
  parte: number;
  compasso: number;
  indice: number;
}

export interface NotaInfo {
  ref: NotaRef;
  pausa: boolean;
  acorde: boolean;
  passo: string; // C D E F G A B
  alteracao: number; // -2..2
  oitava: number;
  figura: string; // whole, half, quarter, eighth, 16th, 32nd
  pontos: number;
  duracao: number; // em divisions
  divisions: number;
  voz: string;
  /** tem fermata: na reprodução segura o valor escrito + 3 tempos */
  fermata: boolean;
  /** quiáltera (tercina etc.): `reais` notas no tempo de `normais` */
  quialtera: { reais: number; normais: number } | null;
  /** ligadura de prolongação saindo/chegando nesta nota */
  ligadaInicio: boolean;
  ligadaFim: boolean;
  /** arco de frase abrindo/fechando nesta nota */
  arcoInicio: boolean;
  arcoFim: boolean;
  /** sinal de arcada gravado na nota, se houver */
  arcada: "baixo" | "cima" | null;
  respiro: boolean;
  staccato: boolean;
  acento: boolean;
  tenuto: boolean;
  marcato: boolean;
  staccatissimo: boolean;
  caesura: boolean;
  /** apojatura (nota de graça): não conta tempo no compasso */
  apojatura: boolean;
  /** ornamento gravado (trill-mark, mordent, turn, tremolo…) */
  ornamento: string | null;
  arpejo: boolean;
  /** dedilhado gravado (0 = corda solta, 1–4 dedos) */
  dedilhado: string | null;
}

export interface DinamicaInfo {
  parte: number;
  compasso: number;
  /** índice entre os <direction> do compasso */
  direcao: number;
  valor: string;
}

/**
 * Regulador de dinâmica (hairpin < ou >): par de <direction> com
 * <wedge> na mesma parte — abertura numa ponta, ponta na outra.
 * Ele mora na última parte, com placement="below": desenhado
 * abaixo do último objeto do sistema, na mesma faixa da dinâmica
 * e na frente dela (pedido do Kauan; dinâmica e regulador vão
 * geralmente abaixo da pauta — referência UFMA, unidade 1B).
 * Regulador antigo gravado noutra parte também é redesenhado
 * nessa faixa; só o desenho muda, o arquivo guardado não.
 * refInicio/refFim são as notas selecionadas nas pontas (guardadas
 * no id das direções que este app cria; num arquivo de fora, a nota
 * vizinha da direção na parte do regulador).
 */
export interface ReguladorInfo {
  parte: number;
  compassoInicio: number;
  /** índice entre os <direction> do compasso inicial */
  direcaoInicio: number;
  compassoFim: number;
  direcaoFim: number;
  tipo: "crescendo" | "diminuendo";
  numero: string;
  refInicio: NotaRef | null;
  refFim: NotaRef | null;
  /** posição dentro do compasso, em tempos (semínima = 1) */
  posicaoInicio: number;
  posicaoFim: number;
}

export function chaveRegulador(reg: ReguladorInfo): string {
  return `${reg.parte}:${reg.compassoInicio}:${reg.direcaoInicio}:${reg.compassoFim}:${reg.direcaoFim}`;
}

/**
 * Sinal de salto gravado na partitura (segno, coda, To Coda,
 * D.S./D.C. al Coda/Fine, Fine): direction com words/segno/coda +
 * sound. `posicao` é o tempo dentro do compasso onde ele mora
 * (0 = começo do compasso; no fim, vale depois de tocar o compasso).
 * O player segue esses sinais; o clique na folha seleciona o sinal.
 */
export interface SaltoInfo {
  tipo: SaltoFerramenta;
  parte: number;
  compasso: number;
  /** índice entre os <direction> do compasso */
  direcao: number;
  posicao: number;
  /** nota vizinha (a seguinte à direção, ou a anterior) */
  ref: NotaRef | null;
}

export interface PartituraInfo {
  titulo: string;
  nomesPartes: string[];
  compassosPorParte: number[];
  notas: NotaInfo[]; // ordem parte a parte, compasso a compasso
  fifths: number;
  dinamicas: DinamicaInfo[];
  reguladores: ReguladorInfo[];
  saltos: SaltoInfo[];
  /** tempos por compasso (numerador/denominador) da primeira fórmula achada */
  formula: { numerador: number; denominador: number } | null;
}

export const FIGURAS: { valor: string; nome: string; tempos: number }[] = [
  { valor: "whole", nome: "Semibreve", tempos: 4 },
  { valor: "half", nome: "Mínima", tempos: 2 },
  { valor: "quarter", nome: "Semínima", tempos: 1 },
  { valor: "eighth", nome: "Colcheia", tempos: 0.5 },
  { valor: "16th", nome: "Semicolcheia", tempos: 0.25 },
  { valor: "32nd", nome: "Fusa", tempos: 0.125 },
];

export const DINAMICAS = [
  "ppp",
  "pp",
  "p",
  "mp",
  "mf",
  "f",
  "ff",
  "fff",
  "sfz",
  "fp",
  "sf",
  "sfp",
  "rfz",
  "fz",
];

const NOME_PASSO: Record<string, string> = {
  C: "Dó",
  D: "Ré",
  E: "Mi",
  F: "Fá",
  G: "Sol",
  A: "Lá",
  B: "Si",
};

const SEMITOM_PASSO: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

const ORDEM_PASSOS = ["C", "D", "E", "F", "G", "A", "B"];
// ordem dos sustenidos e bemóis na armadura
const SUSTENIDOS = ["F", "C", "G", "D", "A", "E", "B"];
const BEMOIS = ["B", "E", "A", "D", "G", "C", "F"];

export function nomeNota(passo: string, alteracao: number, oitava: number): string {
  const alt =
    alteracao === 1
      ? "♯"
      : alteracao === -1
        ? "♭"
        : alteracao === 2
          ? "𝄪"
          : alteracao === -2
            ? "𝄫"
            : "";
  return `${NOME_PASSO[passo] ?? passo}${alt} ${oitava}`;
}

export function midiDaNota(passo: string, alteracao: number, oitava: number): number {
  return (oitava + 1) * 12 + (SEMITOM_PASSO[passo] ?? 0) + alteracao;
}

export function alteracaoDaArmadura(fifths: number, passo: string): number {
  if (fifths > 0) return SUSTENIDOS.slice(0, fifths).includes(passo) ? 1 : 0;
  if (fifths < 0) return BEMOIS.slice(0, -fifths).includes(passo) ? -1 : 0;
  return 0;
}

const TONALIDADES: Record<number, string> = {
  [-7]: "Dó bemol maior / Lá bemol menor (7♭)",
  [-6]: "Sol bemol maior / Mi bemol menor (6♭)",
  [-5]: "Ré bemol maior / Si bemol menor (5♭)",
  [-4]: "Lá bemol maior / Fá menor (4♭)",
  [-3]: "Mi bemol maior / Dó menor (3♭)",
  [-2]: "Si bemol maior / Sol menor (2♭)",
  [-1]: "Fá maior / Ré menor (1♭)",
  0: "Dó maior / Lá menor (sem acidentes)",
  1: "Sol maior / Mi menor (1♯)",
  2: "Ré maior / Si menor (2♯)",
  3: "Lá maior / Fá sustenido menor (3♯)",
  4: "Mi maior / Dó sustenido menor (4♯)",
  5: "Si maior / Sol sustenido menor (5♯)",
  6: "Fá sustenido maior / Ré sustenido menor (6♯)",
  7: "Dó sustenido maior / Lá sustenido menor (7♯)",
};

export function nomeTonalidade(fifths: number): string {
  return TONALIDADES[fifths] ?? `Armadura ${fifths}`;
}

// ---------- utilidades de DOM XML ----------

function filhos(el: Element, tag: string): Element[] {
  return Array.from(el.children).filter((c) => c.tagName === tag);
}

function filho(el: Element, tag: string): Element | null {
  return filhos(el, tag)[0] ?? null;
}

function texto(el: Element | null | undefined): string {
  return el?.textContent?.trim() ?? "";
}

export function analisar(xml: string): Document {
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) {
    throw new Error("MusicXML inválido.");
  }
  return doc;
}

export function serializar(doc: Document): string {
  const corpo = new XMLSerializer().serializeToString(doc);
  return corpo.startsWith("<?xml")
    ? corpo
    : `<?xml version="1.0" encoding="UTF-8"?>\n${corpo}`;
}

function partes(doc: Document): Element[] {
  return Array.from(doc.getElementsByTagName("part")).filter(
    (p) => p.parentElement?.tagName === "score-partwise",
  );
}

function compassos(parte: Element): Element[] {
  return filhos(parte, "measure");
}

function notasDoCompasso(compasso: Element): Element[] {
  return filhos(compasso, "note");
}

export function elementoNota(doc: Document, ref: NotaRef): Element | null {
  const parte = partes(doc)[ref.parte];
  if (!parte) return null;
  const compasso = compassos(parte)[ref.compasso];
  if (!compasso) return null;
  return notasDoCompasso(compasso)[ref.indice] ?? null;
}

function divisionsDaParte(parte: Element, ateCompasso: number): number {
  let divisions = 1;
  const lista = compassos(parte);
  for (let i = 0; i <= Math.min(ateCompasso, lista.length - 1); i++) {
    const compasso = lista[i];
    if (!compasso) continue;
    for (const attr of filhos(compasso, "attributes")) {
      const d = Number(texto(filho(attr, "divisions")));
      if (d > 0) divisions = d;
    }
  }
  return divisions;
}

/**
 * Posição (início, em tempos) de cada elemento do compasso na ordem
 * de leitura do MusicXML: nota de acorde não avança o cursor,
 * <backup>/<forward> movem o cursor entre vozes. Serve para saber
 * em que tempo uma nota ou uma <direction> (dinâmica, regulador)
 * está dentro do compasso.
 */
function posicoesDoCompasso(
  compasso: Element,
  divisions: number,
): Map<Element, number> {
  const posicoes = new Map<Element, number>();
  let cursor = 0;
  for (const el of Array.from(compasso.children)) {
    if (el.tagName === "note") {
      const duracao = (Number(texto(filho(el, "duration"))) || 0) / divisions;
      if (filho(el, "chord")) {
        posicoes.set(el, cursor - duracao);
      } else {
        posicoes.set(el, cursor);
        cursor += duracao;
      }
    } else if (el.tagName === "backup") {
      cursor -= (Number(texto(filho(el, "duration"))) || 0) / divisions;
    } else if (el.tagName === "forward") {
      cursor += (Number(texto(filho(el, "duration"))) || 0) / divisions;
    } else if (el.tagName === "direction") {
      const offset = (Number(texto(filho(el, "offset"))) || 0) / divisions;
      posicoes.set(el, cursor + offset);
    }
  }
  return posicoes;
}

/**
 * As notas das pontas de um regulador criado neste app vão guardadas
 * no id das direções ("regulador-crescendo-n-0-0-0-n-0-1-4"), para o
 * desenho acertar a coluna exata da primeira e da última nota
 * selecionada mesmo morando noutra pauta.
 */
function refDoIdRegulador(id: string, ponta: "inicio" | "fim"): NotaRef | null {
  const m = /n-(\d+)-(\d+)-(\d+)-n-(\d+)-(\d+)-(\d+)/.exec(id);
  if (!m) return null;
  const base = ponta === "inicio" ? 1 : 4;
  return {
    parte: Number(m[base]),
    compasso: Number(m[base + 1]),
    indice: Number(m[base + 2]),
  };
}

function fifthsDaParte(parte: Element): number {
  for (const compasso of compassos(parte)) {
    for (const attr of filhos(compasso, "attributes")) {
      const key = filho(attr, "key");
      const fifths = key ? Number(texto(filho(key, "fifths"))) : NaN;
      if (!Number.isNaN(fifths)) return fifths;
    }
  }
  return 0;
}

/**
 * Reconhece um sinal de salto numa <direction>: pelo id que este
 * app grava ("salto-ds-coda"), pelo texto impresso ("D.S. al Coda",
 * "To Coda", "CODA", "Fine"), pelo símbolo <segno>/<coda> ou, por
 * último, pelos atributos de <sound> (dacapo/dalsegno/tocoda/fine).
 * O texto manda sobre o símbolo: "To Coda" pode vir com <coda>
 * junto e continua sendo o ponto de pular, não a seção Coda.
 */
function classificarSalto(direcao: Element): SaltoFerramenta | null {
  const id = direcao.getAttribute("id") ?? "";
  if (id.startsWith("salto-")) {
    const tipo = id.slice("salto-".length) as SaltoFerramenta;
    if (tipo in NOME_SALTO) return tipo;
  }
  const palavras = Array.from(direcao.getElementsByTagName("words"))
    .map((w) => texto(w))
    .join(" ")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z]/g, "");
  const porTexto: Record<string, SaltoFerramenta> = {
    segno: "segno",
    coda: "coda",
    tocoda: "to-coda",
    fine: "fine",
    dc: "dc",
    dacapo: "dc",
    dcalfine: "dc-fine",
    dacapoalfine: "dc-fine",
    dcalcoda: "dc-coda",
    dacapoalcoda: "dc-coda",
    dcalsegnoepoilacoda: "dc-segno-coda",
    ds: "ds",
    dalsegno: "ds",
    dsalfine: "ds-fine",
    dalsegnoalfine: "ds-fine",
    dsalcoda: "ds-coda",
    dalsegnoalcoda: "ds-coda",
  };
  const doTexto = porTexto[palavras];
  if (doTexto) return doTexto;
  if (direcao.getElementsByTagName("segno").length > 0) return "segno";
  if (direcao.getElementsByTagName("coda").length > 0) return "coda";
  const sound = direcao.getElementsByTagName("sound")[0];
  if (!sound) return null;
  if (sound.hasAttribute("dalsegno")) return "ds";
  if (sound.hasAttribute("dacapo")) return "dc";
  if (sound.hasAttribute("tocoda")) return "to-coda";
  if (sound.hasAttribute("fine")) return "fine";
  if (sound.hasAttribute("segno")) return "segno";
  if (sound.hasAttribute("coda")) return "coda";
  return null;
}

export function informacoes(doc: Document): PartituraInfo {
  const titulo =
    texto(doc.getElementsByTagName("work-title")[0]) ||
    "Partitura transcrita";
  const listaPartes = partes(doc);
  const nomes = Array.from(doc.getElementsByTagName("score-part")).map(
    (sp, i) => {
      const nome = texto(filho(sp, "part-name"));
      // o motor nomeia as pautas "Voice"; na tela, Voz 1, Voz 2...
      return !nome || nome === "Voice" ? `Voz ${i + 1}` : nome;
    },
  );
  const notas: NotaInfo[] = [];
  const dinamicas: DinamicaInfo[] = [];
  const reguladores: ReguladorInfo[] = [];
  const saltos: SaltoInfo[] = [];
  let formula: PartituraInfo["formula"] = null;

  listaPartes.forEach((parte, pi) => {
    // reguladores abertos nesta parte, esperando o <wedge type="stop">
    const reguladoresAbertos = new Map<
      string,
      Omit<ReguladorInfo, "compassoFim" | "direcaoFim" | "refFim" | "posicaoFim">
    >();
    compassos(parte).forEach((compasso, mi) => {
      if (!formula) {
        for (const attr of filhos(compasso, "attributes")) {
          const time = filho(attr, "time");
          if (time) {
            const numerador = Number(texto(filho(time, "beats")));
            const denominador = Number(texto(filho(time, "beat-type")));
            if (numerador > 0 && denominador > 0) {
              formula = { numerador, denominador };
            }
          }
        }
      }
      const divisions = divisionsDaParte(parte, mi);
      const posicoes = posicoesDoCompasso(compasso, divisions);
      const notasCompasso = notasDoCompasso(compasso);
      // nota vizinha de uma direção: a seguinte no compasso (a ponta
      // do regulador aponta para ela); sem seguinte, a anterior
      const refVizinha = (direcao: Element): NotaRef | null => {
        const filhosCompasso = Array.from(compasso.children);
        const indiceDirecao = filhosCompasso.indexOf(direcao);
        const seguinte = filhosCompasso
          .slice(indiceDirecao + 1)
          .find((el) => el.tagName === "note");
        const anterior = filhosCompasso
          .slice(0, indiceDirecao)
          .reverse()
          .find((el) => el.tagName === "note");
        const alvo = seguinte ?? anterior;
        if (!alvo) return null;
        const indice = notasCompasso.indexOf(alvo);
        return indice >= 0 ? { parte: pi, compasso: mi, indice } : null;
      };
      filhos(compasso, "direction").forEach((direcao, di) => {
        const dyn = direcao.getElementsByTagName("dynamics")[0];
        const valor = dyn?.children[0]?.tagName;
        if (valor) {
          dinamicas.push({ parte: pi, compasso: mi, direcao: di, valor });
        }
        const salto = classificarSalto(direcao);
        if (salto) {
          saltos.push({
            tipo: salto,
            parte: pi,
            compasso: mi,
            direcao: di,
            posicao: posicoes.get(direcao) ?? 0,
            ref: refVizinha(direcao),
          });
        }
        const wedge = direcao.getElementsByTagName("wedge")[0];
        const tipoWedge = wedge?.getAttribute("type");
        if (!wedge || !tipoWedge) return;
        const numero = wedge.getAttribute("number") ?? "1";
        const posicao = posicoes.get(direcao) ?? 0;
        if (tipoWedge === "crescendo" || tipoWedge === "diminuendo") {
          reguladoresAbertos.set(numero, {
            parte: pi,
            compassoInicio: mi,
            direcaoInicio: di,
            tipo: tipoWedge,
            numero,
            refInicio:
              refDoIdRegulador(direcao.getAttribute("id") ?? "", "inicio") ??
              refVizinha(direcao),
            posicaoInicio: posicao,
          });
        } else if (tipoWedge === "stop") {
          const aberto = reguladoresAbertos.get(numero);
          if (!aberto) return;
          reguladoresAbertos.delete(numero);
          reguladores.push({
            ...aberto,
            compassoFim: mi,
            direcaoFim: di,
            refFim:
              refDoIdRegulador(direcao.getAttribute("id") ?? "", "fim") ??
              refVizinha(direcao),
            posicaoFim: posicao,
          });
        }
      });
      notasDoCompasso(compasso).forEach((nota, ni) => {
        const pitch = filho(nota, "pitch");
        notas.push({
          ref: { parte: pi, compasso: mi, indice: ni },
          pausa: filho(nota, "rest") !== null || !pitch,
          acorde: filho(nota, "chord") !== null,
          passo: pitch ? texto(filho(pitch, "step")) || "C" : "C",
          alteracao: pitch ? Number(texto(filho(pitch, "alter"))) || 0 : 0,
          oitava: pitch ? Number(texto(filho(pitch, "octave"))) || 4 : 4,
          figura: texto(filho(nota, "type")) || "quarter",
          pontos: filhos(nota, "dot").length,
          duracao: filho(nota, "grace")
            ? 0
            : Number(texto(filho(nota, "duration"))) || divisions,
          divisions,
          voz: texto(filho(nota, "voice")) || "1",
          fermata: nota.getElementsByTagName("fermata").length > 0,
          quialtera: (() => {
            const tm = filho(nota, "time-modification");
            const reais = Number(texto(tm ? filho(tm, "actual-notes") : null));
            const normais = Number(texto(tm ? filho(tm, "normal-notes") : null));
            return reais > 0 && normais > 0 ? { reais, normais } : null;
          })(),
          ligadaInicio: filhos(nota, "tie").some(
            (t) => t.getAttribute("type") === "start",
          ),
          ligadaFim: filhos(nota, "tie").some(
            (t) => t.getAttribute("type") === "stop",
          ),
          arcoInicio: Array.from(nota.getElementsByTagName("slur")).some(
            (s) => s.getAttribute("type") === "start",
          ),
          arcoFim: Array.from(nota.getElementsByTagName("slur")).some(
            (s) => s.getAttribute("type") === "stop",
          ),
          arcada: nota.getElementsByTagName("down-bow").length
            ? "baixo"
            : nota.getElementsByTagName("up-bow").length
              ? "cima"
              : null,
          respiro: nota.getElementsByTagName("breath-mark").length > 0,
          staccato: nota.getElementsByTagName("staccato").length > 0,
          acento: nota.getElementsByTagName("accent").length > 0,
          tenuto: nota.getElementsByTagName("tenuto").length > 0,
          marcato:
            nota.getElementsByTagName("strong-accent").length > 0,
          staccatissimo:
            nota.getElementsByTagName("staccatissimo").length > 0,
          caesura: nota.getElementsByTagName("caesura").length > 0,
          apojatura: filho(nota, "grace") !== null,
          ornamento: (() => {
            const orn = nota.getElementsByTagName("ornaments")[0];
            const primeiro = orn?.children[0];
            return primeiro ? primeiro.tagName : null;
          })(),
          arpejo: nota.getElementsByTagName("arpeggiate").length > 0,
          dedilhado:
            texto(nota.getElementsByTagName("fingering")[0]) || null,
        });
      });
    });
  });

  return {
    titulo,
    nomesPartes: listaPartes.map((_, i) => nomes[i] ?? `Voz ${i + 1}`),
    compassosPorParte: listaPartes.map((p) => compassos(p).length),
    notas,
    fifths: listaPartes[0] ? fifthsDaParte(listaPartes[0]) : 0,
    dinamicas,
    reguladores: reguladores.sort(
      (a, b) =>
        a.parte - b.parte ||
        a.compassoInicio - b.compassoInicio ||
        a.direcaoInicio - b.direcaoInicio,
    ),
    saltos,
    formula,
  };
}

// ---------- edições ----------

function definirTexto(doc: Document, pai: Element, tag: string, valor: string) {
  let el = filho(pai, tag);
  if (!el) {
    el = doc.createElement(tag);
    pai.appendChild(el);
  }
  el.textContent = valor;
  return el;
}

const NOME_ACIDENTE: Record<number, string> = {
  [-2]: "flat-flat",
  [-1]: "flat",
  0: "natural",
  1: "sharp",
  2: "double-sharp",
};

function ajustarAcidente(
  doc: Document,
  nota: Element,
  passo: string,
  alteracao: number,
  fifths: number,
) {
  for (const acc of filhos(nota, "accidental")) acc.remove();
  if (alteracao === alteracaoDaArmadura(fifths, passo)) return;
  const nome = NOME_ACIDENTE[alteracao];
  if (!nome) return;
  const acc = doc.createElement("accidental");
  acc.textContent = nome;
  // ordem do MusicXML: ... type, dot*, accidental, stem, staff, beam...
  const depoisDe =
    filhos(nota, "dot").at(-1) ?? filho(nota, "type") ?? filho(nota, "voice");
  if (depoisDe?.nextSibling) {
    nota.insertBefore(acc, depoisDe.nextSibling);
  } else if (depoisDe) {
    nota.appendChild(acc);
  } else {
    nota.appendChild(acc);
  }
}

function aplicarAltura(
  doc: Document,
  nota: Element,
  passo: string,
  alteracao: number,
  oitava: number,
  fifths: number,
) {
  let pitch = filho(nota, "pitch");
  if (!pitch) {
    pitch = doc.createElement("pitch");
    nota.insertBefore(pitch, nota.firstChild);
  }
  // reconstrói na ordem step, alter, octave
  pitch.textContent = "";
  const step = doc.createElement("step");
  step.textContent = passo;
  pitch.appendChild(step);
  if (alteracao !== 0) {
    const alter = doc.createElement("alter");
    alter.textContent = String(alteracao);
    pitch.appendChild(alter);
  }
  const octave = doc.createElement("octave");
  octave.textContent = String(oitava);
  pitch.appendChild(octave);
  ajustarAcidente(doc, nota, passo, alteracao, fifths);
}

const GRAFIA_SUSTENIDO: [string, number][] = [
  ["C", 0],
  ["C", 1],
  ["D", 0],
  ["D", 1],
  ["E", 0],
  ["F", 0],
  ["F", 1],
  ["G", 0],
  ["G", 1],
  ["A", 0],
  ["A", 1],
  ["B", 0],
];
const GRAFIA_BEMOL: [string, number][] = [
  ["C", 0],
  ["D", -1],
  ["D", 0],
  ["E", -1],
  ["E", 0],
  ["F", 0],
  ["G", -1],
  ["G", 0],
  ["A", -1],
  ["A", 0],
  ["B", -1],
  ["B", 0],
];

/** Sobe/desce semitons mantendo a grafia quando dá (ex.: Mi♭ -> Mi). */
export function editarSemitons(
  doc: Document,
  ref: NotaRef,
  delta: number,
  atual: NotaInfo,
  fifths: number,
) {
  const nota = elementoNota(doc, ref);
  if (!nota || atual.pausa) return;
  const alvo = midiDaNota(atual.passo, atual.alteracao, atual.oitava) + delta;
  // tenta manter o mesmo passo
  const alterMesmoPasso =
    alvo - ((atual.oitava + 1) * 12 + (SEMITOM_PASSO[atual.passo] ?? 0));
  if (alterMesmoPasso >= -2 && alterMesmoPasso <= 2) {
    aplicarAltura(doc, nota, atual.passo, alterMesmoPasso, atual.oitava, fifths);
    return;
  }
  const grafia = fifths < 0 ? GRAFIA_BEMOL : GRAFIA_SUSTENIDO;
  const [passo, alteracao] = grafia[((alvo % 12) + 12) % 12] ?? ["C", 0];
  const oitava = Math.floor(alvo / 12) - 1 - (passo === "C" && alteracao === -1 ? -1 : 0);
  aplicarAltura(doc, nota, passo, alteracao, oitava, fifths);
}

/** Sobe/desce um grau da escala (respeitando a armadura). */
export function editarGrau(
  doc: Document,
  ref: NotaRef,
  delta: number,
  atual: NotaInfo,
  fifths: number,
) {
  const nota = elementoNota(doc, ref);
  if (!nota || atual.pausa) return;
  const idx = ORDEM_PASSOS.indexOf(atual.passo);
  const total = idx + delta;
  const passo = ORDEM_PASSOS[((total % 7) + 7) % 7] ?? "C";
  const oitava = atual.oitava + Math.floor(total / 7);
  aplicarAltura(
    doc,
    nota,
    passo,
    alteracaoDaArmadura(fifths, passo),
    oitava,
    fifths,
  );
}

export function editarOitava(
  doc: Document,
  ref: NotaRef,
  delta: number,
  atual: NotaInfo,
  fifths: number,
) {
  const nota = elementoNota(doc, ref);
  if (!nota || atual.pausa) return;
  aplicarAltura(
    doc,
    nota,
    atual.passo,
    atual.alteracao,
    Math.min(9, Math.max(0, atual.oitava + delta)),
    fifths,
  );
}

function definirFiguraElemento(
  doc: Document,
  nota: Element,
  figura: string,
  pontos: number,
  divisions: number,
  fatorQuialtera = 1,
) {
  const def = FIGURAS.find((f) => f.valor === figura);
  if (!def) return;
  const fator = pontos === 1 ? 1.5 : pontos === 2 ? 1.75 : 1;
  const duracao = Math.max(
    1,
    Math.round(divisions * def.tempos * fator * fatorQuialtera),
  );
  definirTexto(doc, nota, "duration", String(duracao));
  // duration vem antes de voice/type na ordem do MusicXML; se foi criado
  // agora ele foi para o fim — reposiciona depois de pitch/rest/chord.
  const durEl = filho(nota, "duration");
  if (durEl) {
    const ancora =
      filho(nota, "pitch") ?? filho(nota, "rest") ?? filho(nota, "chord");
    if (ancora?.nextSibling && ancora.nextSibling !== durEl) {
      nota.insertBefore(durEl, ancora.nextSibling);
    }
  }
  let type = filho(nota, "type");
  if (!type) {
    type = doc.createElement("type");
    const voz = filho(nota, "voice");
    if (voz?.nextSibling) nota.insertBefore(type, voz.nextSibling);
    else nota.appendChild(type);
  }
  type.textContent = figura;
  for (const dot of filhos(nota, "dot")) dot.remove();
  let ancora: Element = type;
  for (let i = 0; i < pontos; i++) {
    const dot = doc.createElement("dot");
    if (ancora.nextSibling) nota.insertBefore(dot, ancora.nextSibling);
    else nota.appendChild(dot);
    ancora = dot;
  }
  // figuras longas não levam barra de ligação
  if (def.tempos >= 1) {
    for (const beam of filhos(nota, "beam")) beam.remove();
  }
}

export function editarFigura(
  doc: Document,
  ref: NotaRef,
  figura: string,
  pontos: number,
  atual: NotaInfo,
) {
  const nota = elementoNota(doc, ref);
  if (!nota) return;
  // dentro de uma quiáltera, a duração real é a da figura × normais/reais
  // (ex.: colcheia de tercina soa 2/3 de colcheia)
  const fatorQuialtera = atual.quialtera
    ? atual.quialtera.normais / atual.quialtera.reais
    : 1;
  definirFiguraElemento(
    doc,
    nota,
    figura,
    pontos,
    atual.divisions,
    fatorQuialtera,
  );
}

// ---------- tipo (som/silêncio) e valor com refluxo do compasso ----------
//
// Trocar o tipo vale para TODAS as figuras selecionadas. Trocar o
// valor reorganiza o compasso para ele continuar fechando na
// fórmula, sem perder as outras notas da voz:
// - figura menor subdivide o espaço dela (1 tempo virando meio tempo
//   gera 2 figuras de meio tempo, do mesmo tipo/altura);
// - figura maior ocupa primeiro os silêncios seguintes do compasso;
//   se não couber, empurra o restante para os compassos seguintes
//   (que absorvem nos silêncios deles), criando compasso novo no fim
//   se precisar;
// - figura de um compasso inteiro (ex.: semibreve em 4/4) fica
//   sozinha no compasso dela: se não couber onde está, ganha um
//   compasso novo só para ela e o buraco que deixou fecha com
//   silêncios;
// - buraco prévio no compasso (figura apagada) fecha com silêncios
//   ao trocar um valor, exceto em compasso de entrada (anacruse).

const EPS_TEMPO = 1e-6;

export interface ResultadoFiguras {
  mensagem: string;
  /** seleção resultante (pode crescer na subdivisão), na ordem pedida */
  refs: NotaRef[];
  refPrincipal: NotaRef | null;
}

interface ContextoRefluxo {
  /** principais dos eventos selecionados: nunca absorvidos como silêncio */
  protegidos: Set<Element>;
  compassosCriados: number;
  empurrados: number;
  absorvidos: number;
  preenchidos: number;
  quialtera: boolean;
}

function novoContextoRefluxo(protegidos: Element[] = []): ContextoRefluxo {
  return {
    protegidos: new Set(protegidos),
    compassosCriados: 0,
    empurrados: 0,
    absorvidos: 0,
    preenchidos: 0,
    quialtera: false,
  };
}

function temposDaFigura(figura: string, pontos: number): number {
  const def = FIGURAS.find((f) => f.valor === figura);
  const fator = pontos === 1 ? 1.5 : pontos === 2 ? 1.75 : 1;
  return (def?.tempos ?? 1) * fator;
}

function vozDoElemento(el: Element): string {
  return texto(filho(el, "voice")) || "1";
}

function ehPausaElemento(el: Element): boolean {
  return filho(el, "rest") !== null || !filho(el, "pitch");
}

function duracaoTemposElemento(el: Element, divisions: number): number {
  return (Number(texto(filho(el, "duration"))) || 0) / divisions;
}

function staffDoElemento(el: Element): string | null {
  return texto(filho(el, "staff")) || null;
}

interface LocalElemento {
  parte: number;
  compasso: number;
  indice: number;
  parteEl: Element;
  compassoEl: Element;
}

function localizarElemento(doc: Document, el: Element): LocalElemento | null {
  const listaPartes = partes(doc);
  for (let pi = 0; pi < listaPartes.length; pi++) {
    const parteEl = listaPartes[pi];
    if (!parteEl) continue;
    const listaCompassos = compassos(parteEl);
    for (let mi = 0; mi < listaCompassos.length; mi++) {
      const compassoEl = listaCompassos[mi];
      if (!compassoEl) continue;
      const indice = notasDoCompasso(compassoEl).indexOf(el);
      if (indice >= 0) {
        return { parte: pi, compasso: mi, indice, parteEl, compassoEl };
      }
    }
  }
  return null;
}

function refDoElemento(doc: Document, el: Element): NotaRef | null {
  const local = localizarElemento(doc, el);
  return local
    ? { parte: local.parte, compasso: local.compasso, indice: local.indice }
    : null;
}

/** Fórmula vigente no compasso (a última declarada até ele). */
function formulaAte(
  parteEl: Element,
  compassoIdx: number,
): { numerador: number; denominador: number } {
  let formula = { numerador: 4, denominador: 4 };
  const lista = compassos(parteEl);
  for (let i = 0; i <= Math.min(compassoIdx, lista.length - 1); i++) {
    const compasso = lista[i];
    if (!compasso) continue;
    for (const attr of filhos(compasso, "attributes")) {
      const time = filho(attr, "time");
      if (!time) continue;
      const numerador = texto(filho(time, "beats"))
        .split("+")
        .reduce((acc, parte) => acc + (Number(parte) || 0), 0);
      const denominador = Number(texto(filho(time, "beat-type")));
      if (numerador > 0 && denominador > 0) {
        formula = { numerador, denominador };
      }
    }
  }
  return formula;
}

function capacidadeDoCompasso(parteEl: Element, compassoIdx: number): number {
  const formula = formulaAte(parteEl, compassoIdx);
  return formula.numerador * (4 / formula.denominador);
}

interface EventoVoz {
  elementos: Element[];
  principal: Element;
  duracao: number;
  pausa: boolean;
}

/** Eventos da voz no compasso; nota de acorde cola no evento dela. */
function eventosDaVoz(
  compassoEl: Element,
  voz: string,
  divisions: number,
): EventoVoz[] {
  const eventos: EventoVoz[] = [];
  for (const nota of notasDoCompasso(compassoEl)) {
    if (vozDoElemento(nota) !== voz) continue;
    const ultimo = eventos[eventos.length - 1];
    if (filho(nota, "chord") && ultimo) {
      ultimo.elementos.push(nota);
      continue;
    }
    eventos.push({
      elementos: [nota],
      principal: nota,
      duracao: duracaoTemposElemento(nota, divisions),
      pausa: ehPausaElemento(nota),
    });
  }
  return eventos;
}

function somaVoz(
  compassoEl: Element,
  voz: string,
  divisions: number,
): number {
  return eventosDaVoz(compassoEl, voz, divisions).reduce(
    (acc, evento) => acc + evento.duracao,
    0,
  );
}

function grupoDoElemento(
  compassoEl: Element,
  el: Element,
  voz: string,
  divisions: number,
): EventoVoz {
  const grupo = eventosDaVoz(compassoEl, voz, divisions).find((evento) =>
    evento.elementos.includes(el),
  );
  return (
    grupo ?? {
      elementos: [el],
      principal: el,
      duracao: duracaoTemposElemento(el, divisions),
      pausa: ehPausaElemento(el),
    }
  );
}

/**
 * O <backup> depois da voz devolve o cursor ao começo da voz
 * seguinte: se a soma da voz muda, ele muda junto na mesma medida.
 */
function ajustarBackup(
  compassoEl: Element,
  voz: string,
  deltaTempos: number,
  divisions: number,
) {
  if (Math.abs(deltaTempos) < EPS_TEMPO) return;
  const notasDaVoz = notasDoCompasso(compassoEl).filter(
    (nota) => vozDoElemento(nota) === voz,
  );
  const ultima = notasDaVoz[notasDaVoz.length - 1];
  if (!ultima) return;
  let irmao = ultima.nextElementSibling;
  while (irmao && irmao.tagName !== "note") {
    if (irmao.tagName === "backup") {
      const dur = filho(irmao, "duration");
      const atual = Number(texto(dur)) || 0;
      const novo = Math.round(atual + deltaTempos * divisions);
      if (dur && novo > 0) dur.textContent = String(novo);
      else irmao.remove();
      return;
    }
    irmao = irmao.nextElementSibling;
  }
}

/** Quebra um total de tempos em figuras (com pontos) que somam ele. */
function decomporTempos(
  tempos: number,
): { figura: string; pontos: number; tempos: number }[] | null {
  if (tempos < EPS_TEMPO) return [];
  const opcoes = FIGURAS.flatMap((def) =>
    [0, 1, 2].map((pontos) => ({
      figura: def.valor,
      pontos,
      tempos: temposDaFigura(def.valor, pontos),
    })),
  ).sort((a, b) => b.tempos - a.tempos);
  const partesDecompostas: { figura: string; pontos: number; tempos: number }[] =
    [];
  let restante = tempos;
  while (restante > EPS_TEMPO) {
    const escolha = opcoes.find((opcao) => opcao.tempos <= restante + EPS_TEMPO);
    if (!escolha) return null;
    partesDecompostas.push(escolha);
    restante -= escolha.tempos;
  }
  return partesDecompostas;
}

function limparCloneFigura(el: Element) {
  for (const tie of filhos(el, "tie")) tie.remove();
  const notations = filho(el, "notations");
  if (notations) notations.remove();
  for (const beam of filhos(el, "beam")) beam.remove();
  for (const acc of filhos(el, "accidental")) acc.remove();
}

function definirDuracaoGrupo(
  doc: Document,
  grupo: EventoVoz,
  figura: string,
  pontos: number,
  divisions: number,
) {
  for (const el of grupo.elementos) {
    definirFiguraElemento(doc, el, figura, pontos, divisions);
  }
  grupo.duracao = temposDaFigura(figura, pontos);
}

function cursorFinalDoCompasso(compassoEl: Element, divisions: number): number {
  let cursor = 0;
  for (const el of Array.from(compassoEl.children)) {
    if (el.tagName === "note") {
      if (!filho(el, "chord")) {
        cursor += (Number(texto(filho(el, "duration"))) || 0) / divisions;
      }
    } else if (el.tagName === "backup") {
      cursor -= (Number(texto(filho(el, "duration"))) || 0) / divisions;
    } else if (el.tagName === "forward") {
      cursor += (Number(texto(filho(el, "duration"))) || 0) / divisions;
    }
  }
  return cursor;
}

/** Insere elementos na sequência da voz (antes de um evento ou no fim dela). */
function inserirElementosNaVoz(
  doc: Document,
  compassoEl: Element,
  voz: string,
  elementos: Element[],
  antesDe: Element | null,
  divisions: number,
) {
  if (elementos.length === 0) return;
  if (antesDe && antesDe.parentElement === compassoEl) {
    for (const el of elementos) compassoEl.insertBefore(el, antesDe);
    return;
  }
  const eventos = eventosDaVoz(compassoEl, voz, divisions);
  const ultimo = eventos[eventos.length - 1];
  if (ultimo) {
    const ancora = ultimo.elementos[ultimo.elementos.length - 1] ?? ultimo.principal;
    const referencia = ancora.nextSibling;
    for (const el of elementos) {
      if (referencia) compassoEl.insertBefore(el, referencia);
      else compassoEl.appendChild(el);
    }
    return;
  }
  // voz ainda sem figuras neste compasso
  const barraFinal = filhos(compassoEl, "barline").find(
    (barra) => barra.getAttribute("location") !== "left",
  );
  const inserirAntesDaBarra = (el: Element) => {
    if (barraFinal) compassoEl.insertBefore(el, barraFinal);
    else compassoEl.appendChild(el);
  };
  if (notasDoCompasso(compassoEl).length > 0) {
    // outra voz já ocupou o compasso: volta o cursor ao início
    const cursor = cursorFinalDoCompasso(compassoEl, divisions);
    if (cursor > EPS_TEMPO) {
      const backup = doc.createElement("backup");
      const duracao = doc.createElement("duration");
      duracao.textContent = String(Math.round(cursor * divisions));
      backup.appendChild(duracao);
      inserirAntesDaBarra(backup);
    }
  }
  for (const el of elementos) inserirAntesDaBarra(el);
}

/**
 * Fecha o buraco do compasso com silêncios (ou cópias do modelo, na
 * inserção: figura de meio tempo num buraco de 1 tempo gera 2).
 * Não mexe em anacruse nem em compasso de várias vozes, salvo forçado
 * (buraco deixado por figura que ganhou compasso próprio).
 */
function preencherFalta(
  doc: Document,
  parteEl: Element,
  compassoIdx: number,
  voz: string,
  ctx: ContextoRefluxo,
  opcoes: {
    antesDe?: Element | null;
    modelo?: Element | null;
    forcar?: boolean;
    ajustarBackup?: boolean;
    /** fecha a falta desta voz mesmo com outras vozes no compasso */
    permitirVariasVozes?: boolean;
  } = {},
): boolean {
  const compassoEl = compassos(parteEl)[compassoIdx];
  if (!compassoEl) return false;
  if (!opcoes.forcar) {
    if (compassoEl.getAttribute("implicit") === "yes") return false;
    const vozes = new Set(notasDoCompasso(compassoEl).map(vozDoElemento));
    if (vozes.size > 1 && !opcoes.permitirVariasVozes) return false;
    if (compassoIdx === 0 && compassos(parteEl).length > 1) {
      // entrada em anacruse: primeiro compasso curto com o último
      // também curto (complemento) não é buraco para fechar
      const ultimoIdx = compassos(parteEl).length - 1;
      const ultimoEl = compassos(parteEl)[ultimoIdx];
      if (ultimoEl) {
        const divisionsUltimo = divisionsDaParte(parteEl, ultimoIdx);
        const somaUltimo = somaVoz(ultimoEl, voz, divisionsUltimo);
        if (somaUltimo < capacidadeDoCompasso(parteEl, ultimoIdx) - EPS_TEMPO) {
          return false;
        }
      }
      // todas as pautas curtas no primeiro compasso: anacruse
      const listaPartes = partes(doc);
      if (
        listaPartes.length > 1 &&
        listaPartes.every((parte) => {
          const primeiro = compassos(parte)[0];
          if (!primeiro) return false;
          return (
            somaVoz(primeiro, "1", divisionsDaParte(parte, 0)) <
            capacidadeDoCompasso(parte, 0) - EPS_TEMPO
          );
        })
      ) {
        return false;
      }
    }
  }
  const divisions = divisionsDaParte(parteEl, compassoIdx);
  const somaAntes = somaVoz(compassoEl, voz, divisions);
  const falta = capacidadeDoCompasso(parteEl, compassoIdx) - somaAntes;
  if (falta <= EPS_TEMPO) return false;
  const elementos: Element[] = [];
  const modelo = opcoes.modelo ?? null;
  const duracaoModelo = modelo
    ? duracaoTemposElemento(modelo, divisions)
    : 0;
  const copiasModelo =
    modelo && duracaoModelo > EPS_TEMPO
      ? Math.round(falta / duracaoModelo)
      : 0;
  if (
    modelo &&
    copiasModelo >= 1 &&
    Math.abs(copiasModelo * duracaoModelo - falta) < EPS_TEMPO
  ) {
    for (let i = 0; i < copiasModelo; i++) {
      const clone = modelo.cloneNode(true) as Element;
      limparCloneFigura(clone);
      elementos.push(clone);
    }
  } else {
    const decomposicao = decomporTempos(falta);
    if (!decomposicao) return false;
    const staff = modelo ? staffDoElemento(modelo) : null;
    for (const parteDecomposta of decomposicao) {
      elementos.push(
        elementoNotaNova(
          doc,
          {
            passo: "C",
            alteracao: 0,
            oitava: 4,
            figura: parteDecomposta.figura,
            pontos: parteDecomposta.pontos,
            pausa: true,
          },
          divisions,
          voz,
          0,
          false,
          staff,
        ),
      );
    }
  }
  inserirElementosNaVoz(
    doc,
    compassoEl,
    voz,
    elementos,
    opcoes.antesDe ?? null,
    divisions,
  );
  ctx.preenchidos += falta;
  if (opcoes.ajustarBackup !== false) {
    ajustarBackup(
      compassoEl,
      voz,
      somaVoz(compassoEl, voz, divisions) - somaAntes,
      divisions,
    );
  }
  return true;
}

/**
 * A figura maior ocupa os silêncios do compasso antes de empurrar
 * nota alguma. Devolve o excesso que sobrou.
 */
function absorverPausas(
  doc: Document,
  compassoEl: Element,
  voz: string,
  divisions: number,
  excesso: number,
  ctx: ContextoRefluxo,
  depoisDe: Element | null,
  doFim: boolean,
): number {
  let restante = excesso;
  const candidatos = eventosDaVoz(compassoEl, voz, divisions).filter(
    (evento) =>
      evento.pausa &&
      !ctx.protegidos.has(evento.principal) &&
      !evento.elementos.some((el) => ctx.protegidos.has(el)) &&
      (!depoisDe ||
        (depoisDe.compareDocumentPosition(evento.principal) &
          Node.DOCUMENT_POSITION_FOLLOWING) !==
          0),
  );
  if (doFim) candidatos.reverse();
  for (const candidato of candidatos) {
    if (restante <= EPS_TEMPO) break;
    const somaAntes = somaVoz(compassoEl, voz, divisions);
    if (candidato.duracao <= restante + EPS_TEMPO) {
      for (const el of candidato.elementos) el.remove();
      ctx.absorvidos += candidato.duracao;
      restante -= candidato.duracao;
    } else {
      const sobra = candidato.duracao - restante;
      const decomposicao = decomporTempos(sobra);
      if (!decomposicao) break;
      const staff = staffDoElemento(candidato.principal);
      const novasPausas = decomposicao.map((parteDecomposta) =>
        elementoNotaNova(
          doc,
          {
            passo: "C",
            alteracao: 0,
            oitava: 4,
            figura: parteDecomposta.figura,
            pontos: parteDecomposta.pontos,
            pausa: true,
          },
          divisions,
          voz,
          0,
          false,
          staff,
        ),
      );
      inserirElementosNaVoz(
        doc,
        compassoEl,
        voz,
        novasPausas,
        candidato.principal,
        divisions,
      );
      for (const el of candidato.elementos) el.remove();
      ctx.absorvidos += restante;
      restante = 0;
    }
    ajustarBackup(
      compassoEl,
      voz,
      somaVoz(compassoEl, voz, divisions) - somaAntes,
      divisions,
    );
  }
  return restante;
}

function medidaDePausas(
  doc: Document,
  parteEl: Element,
  referenciaIdx: number,
): Element {
  const medida = doc.createElement("measure");
  const divisions = divisionsDaParte(parteEl, referenciaIdx);
  const decomposicao =
    decomporTempos(capacidadeDoCompasso(parteEl, referenciaIdx)) ?? [];
  for (const parteDecomposta of decomposicao) {
    medida.appendChild(
      elementoNotaNova(
        doc,
        {
          passo: "C",
          alteracao: 0,
          oitava: 4,
          figura: parteDecomposta.figura,
          pontos: parteDecomposta.pontos,
          pausa: true,
        },
        divisions,
        "1",
        0,
        false,
        null,
      ),
    );
  }
  return medida;
}

/**
 * Compasso novo depois do indicado, em todas as pautas (as outras
 * ganham silêncios fechando a fórmula, para as pautas não
 * desalinharem). A pauta alvo recebe os elementos dados; a barra
 * final acompanha se o compasso novo virar o último.
 */
function inserirCompassoRefluxo(
  doc: Document,
  aposIdx: number,
  parteAlvo: number,
  elementosAlvo: Element[],
  voz: string,
  preencherAlvo: boolean,
  ctx: ContextoRefluxo,
): Element | null {
  let medidaAlvo: Element | null = null;
  let virouUltimo = false;
  partes(doc).forEach((parteEl, pi) => {
    const lista = compassos(parteEl);
    const referencia = lista[Math.min(aposIdx, lista.length - 1)];
    if (!referencia) return;
    let nova: Element;
    if (pi === parteAlvo) {
      nova = doc.createElement("measure");
      for (const el of elementosAlvo) nova.appendChild(el);
      if (preencherAlvo) {
        const divisions = divisionsDaParte(parteEl, aposIdx);
        const soma = somaVoz(nova, voz, divisions);
        const falta = capacidadeDoCompasso(parteEl, aposIdx) - soma;
        const decomposicao = falta > EPS_TEMPO ? decomporTempos(falta) : [];
        for (const parteDecomposta of decomposicao ?? []) {
          nova.appendChild(
            elementoNotaNova(
              doc,
              {
                passo: "C",
                alteracao: 0,
                oitava: 4,
                figura: parteDecomposta.figura,
                pontos: parteDecomposta.pontos,
                pausa: true,
              },
              divisions,
              voz,
              0,
              false,
              elementosAlvo[0] ? staffDoElemento(elementosAlvo[0]) : null,
            ),
          );
        }
        if (falta > EPS_TEMPO) ctx.preenchidos += falta;
      }
      medidaAlvo = nova;
    } else {
      nova = medidaDePausas(doc, parteEl, aposIdx);
    }
    parteEl.insertBefore(nova, referencia.nextSibling);
    // compasso novo virou o último: a barra final automática migra
    // para ele (ritornelo/casa do antigo último ficam onde estão, e
    // final/transicional marcados à mão no meio não são tocados)
    if (!nova.nextElementSibling) {
      removerFinalSimples(referencia);
      virouUltimo = true;
    }
  });
  if (virouUltimo) garantirBarraFinalNoUltimo(doc);
  renumerarCompassos(doc);
  ctx.compassosCriados += 1;
  return medidaAlvo;
}

/** Clones do grupo somando a duração pedida (ligados, se for nota). */
function clonarGrupoParaDuracao(
  doc: Document,
  grupo: EventoVoz,
  duracao: number,
  divisions: number,
): Element[] {
  const decomposicao = decomporTempos(duracao) ?? [
    { figura: "quarter", pontos: 0, tempos: duracao },
  ];
  const grupos: Element[][] = [];
  for (const parteDecomposta of decomposicao) {
    const clones = grupo.elementos.map((el) => {
      const clone = el.cloneNode(true) as Element;
      limparCloneFigura(clone);
      definirFiguraElemento(
        doc,
        clone,
        parteDecomposta.figura,
        parteDecomposta.pontos,
        divisions,
      );
      return clone;
    });
    grupos.push(clones);
  }
  if (!grupo.pausa && grupos.length > 1) {
    grupos.forEach((clones, i) => {
      const principal = clones[0];
      if (!principal) return;
      if (i > 0) definirLigadura(doc, principal, "stop");
      if (i < grupos.length - 1) definirLigadura(doc, principal, "start");
    });
  }
  return grupos.flat();
}

/**
 * Ajusta o grupo no lugar para somar a duração pedida, criando
 * figuras ligadas se a duração não for uma figura só. Devolve os
 * elementos resultantes, já inseridos na sequência.
 */
function ajustarGrupoParaDuracao(
  doc: Document,
  grupo: EventoVoz,
  duracao: number,
  divisions: number,
): Element[] {
  const decomposicao = decomporTempos(duracao);
  const primeira = decomposicao?.[0];
  if (!decomposicao || !primeira) {
    // duração fora das figuras (quiáltera): grava a duração exata
    for (const el of grupo.elementos) {
      definirTexto(doc, el, "duration", String(Math.round(duracao * divisions)));
    }
    grupo.duracao = duracao;
    return grupo.elementos;
  }
  definirDuracaoGrupo(doc, grupo, primeira.figura, primeira.pontos, divisions);
  const resultantes = [...grupo.elementos];
  if (decomposicao.length === 1) return resultantes;
  const compassoEl = grupo.principal.parentElement;
  let ancora = grupo.elementos[grupo.elementos.length - 1] ?? grupo.principal;
  const principais: Element[] = [grupo.principal];
  for (const parteDecomposta of decomposicao.slice(1)) {
    const clones = grupo.elementos.map((el) => {
      const clone = el.cloneNode(true) as Element;
      limparCloneFigura(clone);
      definirFiguraElemento(
        doc,
        clone,
        parteDecomposta.figura,
        parteDecomposta.pontos,
        divisions,
      );
      return clone;
    });
    if (compassoEl) {
      const referencia = ancora.nextSibling;
      for (const clone of clones) {
        if (referencia) compassoEl.insertBefore(clone, referencia);
        else compassoEl.appendChild(clone);
      }
    }
    const principalClone = clones[0];
    if (principalClone) principais.push(principalClone);
    ancora = clones[clones.length - 1] ?? ancora;
    resultantes.push(...clones);
  }
  if (!grupo.pausa) {
    principais.forEach((principal, i) => {
      if (i > 0) definirLigadura(doc, principal, "stop");
      if (i < principais.length - 1) definirLigadura(doc, principal, "start");
    });
  }
  grupo.duracao = duracao;
  return resultantes;
}

function reescalarDuracoes(elementos: Element[], fator: number) {
  if (Math.abs(fator - 1) < EPS_TEMPO) return;
  for (const el of elementos) {
    const dur = filho(el, "duration");
    const atual = Number(texto(dur)) || 0;
    if (dur && atual > 0) {
      dur.textContent = String(Math.max(1, Math.round(atual * fator)));
    }
  }
}

/**
 * Empurra o excesso do compasso para os seguintes, sem perder nota:
 * cada compasso seguinte absorve primeiro nos silêncios dele; o que
 * sobrar continua empurrando, e no fim nasce compasso novo.
 */
function empurrarExcesso(
  doc: Document,
  parteIdx: number,
  compassoIdx: number,
  voz: string,
  ctx: ContextoRefluxo,
  absorverNaPrimeira: boolean,
) {
  let idx = compassoIdx;
  let absorver = absorverNaPrimeira;
  // teto de segurança: o empurrão anda um compasso por vez
  for (let passo = 0; passo < 10000; passo++) {
    const parteEl = partes(doc)[parteIdx];
    if (!parteEl) return;
    const compassoEl = compassos(parteEl)[idx];
    if (!compassoEl) return;
    const divisions = divisionsDaParte(parteEl, idx);
    let excesso =
      somaVoz(compassoEl, voz, divisions) -
      capacidadeDoCompasso(parteEl, idx);
    if (excesso <= EPS_TEMPO) return;
    if (absorver) {
      excesso = absorverPausas(
        doc,
        compassoEl,
        voz,
        divisions,
        excesso,
        ctx,
        null,
        true,
      );
      if (excesso <= EPS_TEMPO) return;
    }
    const movidos: Element[] = [];
    while (excesso > EPS_TEMPO) {
      const eventos = eventosDaVoz(compassoEl, voz, divisions);
      const ultimo = eventos[eventos.length - 1];
      if (!ultimo) break;
      const somaAntes = somaVoz(compassoEl, voz, divisions);
      if (ultimo.duracao <= excesso + EPS_TEMPO) {
        for (const el of ultimo.elementos) el.remove();
        movidos.unshift(...ultimo.elementos);
        excesso -= ultimo.duracao;
        ctx.empurrados += ultimo.duracao;
      } else {
        // a última figura atravessa a barra: parte fica, parte vai
        // ligada para o compasso seguinte
        const clones = clonarGrupoParaDuracao(doc, ultimo, excesso, divisions);
        if (!ultimo.pausa) {
          const primeiroClone = clones[0];
          if (primeiroClone) definirLigadura(doc, primeiroClone, "stop");
          definirLigadura(doc, ultimo.principal, "start");
        }
        ajustarGrupoParaDuracao(
          doc,
          ultimo,
          ultimo.duracao - excesso,
          divisions,
        );
        movidos.unshift(...clones);
        ctx.empurrados += excesso;
        excesso = 0;
      }
      ajustarBackup(
        compassoEl,
        voz,
        somaVoz(compassoEl, voz, divisions) - somaAntes,
        divisions,
      );
    }
    if (movidos.length === 0) return;
    const proximoEl = compassos(parteEl)[idx + 1];
    if (!proximoEl) {
      inserirCompassoRefluxo(doc, idx, parteIdx, movidos, voz, true, ctx);
      return;
    }
    const divisionsProximo = divisionsDaParte(parteEl, idx + 1);
    reescalarDuracoes(movidos, divisionsProximo / divisions);
    const somaAntesProximo = somaVoz(proximoEl, voz, divisionsProximo);
    const primeiroProximo = eventosDaVoz(proximoEl, voz, divisionsProximo)[0]
      ?.principal;
    inserirElementosNaVoz(
      doc,
      proximoEl,
      voz,
      movidos,
      primeiroProximo ?? null,
      divisionsProximo,
    );
    ajustarBackup(
      proximoEl,
      voz,
      somaVoz(proximoEl, voz, divisionsProximo) - somaAntesProximo,
      divisionsProximo,
    );
    idx += 1;
    absorver = true;
  }
}

function resumoRefluxo(ctx: ContextoRefluxo): string {
  const partesResumo: string[] = [];
  if (ctx.compassosCriados > 0) {
    partesResumo.push(
      ctx.compassosCriados === 1
        ? "compasso novo criado"
        : `${ctx.compassosCriados} compassos novos criados`,
    );
  }
  if (ctx.empurrados > EPS_TEMPO) {
    partesResumo.push("restante empurrado para os compassos seguintes");
  }
  if (ctx.absorvidos > EPS_TEMPO) {
    partesResumo.push("silêncios seguintes ocupados");
  }
  if (ctx.preenchidos > EPS_TEMPO) {
    partesResumo.push("buraco fechado com silêncios");
  }
  if (ctx.quialtera) {
    partesResumo.push(
      "figura de quiáltera mantida no grupo — confira o fechamento do compasso",
    );
  }
  return partesResumo.length > 0 ? ` (${partesResumo.join("; ")})` : "";
}

/**
 * Troca o valor de uma figura reorganizando o compasso (ver o
 * comentário da seção). `duracaoAntigaOverride` é o espaço que a
 * figura ocupava antes — na inserção, 0; na substituição, o valor
 * da figura substituída. Devolve os elementos resultantes dela
 * (vários, quando subdivide).
 */
function trocarValorElemento(
  doc: Document,
  el: Element,
  figura: string,
  pontos: number,
  ctx: ContextoRefluxo,
  duracaoAntigaOverride?: number,
  modeloPreenchimento?: Element | null,
): Element[] {
  const local = localizarElemento(doc, el);
  if (!local) return [el];
  const { parteEl, compassoEl } = local;
  const divisions = divisionsDaParte(parteEl, local.compasso);
  const voz = vozDoElemento(el);
  const grupo = grupoDoElemento(compassoEl, el, voz, divisions);
  const duracaoAtual = grupo.duracao;
  const duracaoAntiga = duracaoAntigaOverride ?? duracaoAtual;
  const novaDuracao = temposDaFigura(figura, pontos);
  const somaOriginal =
    somaVoz(compassoEl, voz, divisions) - (duracaoAtual - duracaoAntiga);

  const modificacao = filho(grupo.principal, "time-modification");
  if (modificacao) {
    // quiáltera: mexer no valor sem desfazer o grupo; o fechamento
    // do compasso fica para conferência (avisado na mensagem)
    ctx.quialtera = true;
    const reais = Number(texto(filho(modificacao, "actual-notes"))) || 1;
    const normais = Number(texto(filho(modificacao, "normal-notes"))) || 1;
    for (const elemento of grupo.elementos) {
      definirFiguraElemento(
        doc,
        elemento,
        figura,
        pontos,
        divisions,
        normais / reais,
      );
    }
    return [el];
  }

  if (novaDuracao < duracaoAntiga - EPS_TEMPO) {
    // menor: subdivide o espaço dela em figuras do mesmo tipo —
    // 1 tempo virando meio tempo gera 2 de meio tempo
    const indiceNoGrupo = Math.max(0, grupo.elementos.indexOf(el));
    const razao = duracaoAntiga / novaDuracao;
    const copias = Math.round(razao);
    let partesFigura: { figura: string; pontos: number }[];
    if (copias >= 2 && Math.abs(copias * novaDuracao - duracaoAntiga) < EPS_TEMPO) {
      partesFigura = Array.from({ length: copias }, () => ({ figura, pontos }));
    } else {
      const resto = decomporTempos(duracaoAntiga - novaDuracao) ?? [];
      partesFigura = [
        { figura, pontos },
        ...resto.map((parteDecomposta) => ({
          figura: parteDecomposta.figura,
          pontos: parteDecomposta.pontos,
        })),
      ];
    }
    const primeiraParte = partesFigura[0] ?? { figura, pontos };
    definirDuracaoGrupo(
      doc,
      grupo,
      primeiraParte.figura,
      primeiraParte.pontos,
      divisions,
    );
    const gruposResultantes: Element[][] = [grupo.elementos];
    let ancora = grupo.elementos[grupo.elementos.length - 1] ?? grupo.principal;
    for (const parteFigura of partesFigura.slice(1)) {
      const clones = grupo.elementos.map((elemento) => {
        const clone = elemento.cloneNode(true) as Element;
        limparCloneFigura(clone);
        definirFiguraElemento(
          doc,
          clone,
          parteFigura.figura,
          parteFigura.pontos,
          divisions,
        );
        return clone;
      });
      const referencia = ancora.nextSibling;
      for (const clone of clones) {
        if (referencia) compassoEl.insertBefore(clone, referencia);
        else compassoEl.appendChild(clone);
      }
      ancora = clones[clones.length - 1] ?? ancora;
      gruposResultantes.push(clones);
    }
    // feixe ligando as subdivisões de som menores que 1 tempo
    const principais = gruposResultantes
      .map((elementos) => elementos[0])
      .filter((principal): principal is Element => principal !== undefined);
    for (const principal of principais) {
      for (const beam of filhos(principal, "beam")) beam.remove();
    }
    if (
      !grupo.pausa &&
      principais.length > 1 &&
      partesFigura.every(
        (parteFigura) => temposDaFigura(parteFigura.figura, 0) < 1,
      )
    ) {
      principais.forEach((principal, i) => {
        const beam = doc.createElement("beam");
        beam.textContent =
          i === 0
            ? "begin"
            : i === principais.length - 1
              ? "end"
              : "continue";
        const notations = filho(principal, "notations");
        if (notations) principal.insertBefore(beam, notations);
        else principal.appendChild(beam);
      });
    }
    preencherFalta(doc, parteEl, local.compasso, voz, ctx);
    return gruposResultantes.map(
      (elementos) => elementos[indiceNoGrupo] ?? elementos[0] ?? el,
    );
  }

  if (Math.abs(novaDuracao - duracaoAntiga) <= EPS_TEMPO) {
    definirDuracaoGrupo(doc, grupo, figura, pontos, divisions);
    preencherFalta(doc, parteEl, local.compasso, voz, ctx, {
      modelo: modeloPreenchimento ?? null,
    });
    return [el];
  }

  // maior: reorganiza sem perder as outras notas da voz
  const capacidade = capacidadeDoCompasso(parteEl, local.compasso);
  const posicao =
    posicoesDoCompasso(compassoEl, divisions).get(grupo.principal) ?? 0;
  const eventos = eventosDaVoz(compassoEl, voz, divisions);
  const indiceEvento = eventos.findIndex(
    (evento) => evento.principal === grupo.principal,
  );
  const proximoPrincipal =
    indiceEvento >= 0 ? (eventos[indiceEvento + 1]?.principal ?? null) : null;

  if (
    novaDuracao > capacidade + EPS_TEMPO ||
    (posicao + novaDuracao > capacidade + EPS_TEMPO &&
      novaDuracao >= capacidade - EPS_TEMPO)
  ) {
    // figura de um compasso inteiro: compasso novo só para ela,
    // e o lugar que ela ocupava fecha com silêncios
    definirDuracaoGrupo(doc, grupo, figura, pontos, divisions);
    inserirCompassoRefluxo(
      doc,
      local.compasso,
      local.parte,
      grupo.elementos,
      voz,
      false,
      ctx,
    );
    preencherFalta(doc, parteEl, local.compasso, voz, ctx, {
      antesDe: proximoPrincipal,
      forcar: true,
      ajustarBackup: false,
    });
    ajustarBackup(
      compassoEl,
      voz,
      somaVoz(compassoEl, voz, divisions) - somaOriginal,
      divisions,
    );
    return [el];
  }

  if (posicao + novaDuracao > capacidade + EPS_TEMPO) {
    // não cabe onde está: vai inteira para o começo do próximo
    // compasso, empurrando o que estiver lá
    definirDuracaoGrupo(doc, grupo, figura, pontos, divisions);
    const proximoEl = compassos(parteEl)[local.compasso + 1];
    if (proximoEl) {
      const divisionsProximo = divisionsDaParte(parteEl, local.compasso + 1);
      reescalarDuracoes(grupo.elementos, divisionsProximo / divisions);
      const somaAntesProximo = somaVoz(proximoEl, voz, divisionsProximo);
      const primeiroProximo = eventosDaVoz(proximoEl, voz, divisionsProximo)[0]
        ?.principal;
      inserirElementosNaVoz(
        doc,
        proximoEl,
        voz,
        grupo.elementos,
        primeiroProximo ?? null,
        divisionsProximo,
      );
      ajustarBackup(
        proximoEl,
        voz,
        somaVoz(proximoEl, voz, divisionsProximo) - somaAntesProximo,
        divisionsProximo,
      );
      ctx.empurrados += novaDuracao;
      empurrarExcesso(doc, local.parte, local.compasso + 1, voz, ctx, true);
    } else {
      inserirCompassoRefluxo(
        doc,
        local.compasso,
        local.parte,
        grupo.elementos,
        voz,
        true,
        ctx,
      );
    }
    preencherFalta(doc, parteEl, local.compasso, voz, ctx, {
      antesDe: proximoPrincipal,
      forcar: true,
      ajustarBackup: false,
    });
    ajustarBackup(
      compassoEl,
      voz,
      somaVoz(compassoEl, voz, divisions) - somaOriginal,
      divisions,
    );
    return [el];
  }

  // cabe onde está: ocupa os silêncios seguintes e, se ainda
  // estourar, empurra o restante
  definirDuracaoGrupo(doc, grupo, figura, pontos, divisions);
  let excesso = somaVoz(compassoEl, voz, divisions) - capacidade;
  if (excesso > EPS_TEMPO) {
    excesso = absorverPausas(
      doc,
      compassoEl,
      voz,
      divisions,
      excesso,
      ctx,
      grupo.principal,
      false,
    );
  }
  if (excesso > EPS_TEMPO) {
    empurrarExcesso(doc, local.parte, local.compasso, voz, ctx, false);
  }
  preencherFalta(doc, parteEl, local.compasso, voz, ctx, {
    modelo: modeloPreenchimento ?? null,
  });
  ajustarBackup(compassoEl, voz, novaDuracao - duracaoAntiga, divisions);
  return [el];
}

/**
 * Troca o valor de todas as figuras selecionadas (figura nova
 * mantendo os pontos de cada uma, ou pontos novos mantendo a
 * figura), reorganizando os compassos para fecharem na fórmula.
 * A seleção resultante acompanha as figuras criadas/empurradas.
 */
export function trocarValorFiguras(
  doc: Document,
  refs: NotaRef[],
  figura: string | null,
  pontos: number | null,
  refPrincipal: NotaRef | null,
): ResultadoFiguras {
  const vistos = new Set<string>();
  const itens: { ref: NotaRef; el: Element; resultantes: Element[] }[] = [];
  for (const ref of refs) {
    const chave = `${ref.parte}:${ref.compasso}:${ref.indice}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const el = elementoNota(doc, ref);
    if (el) itens.push({ ref, el, resultantes: [el] });
  }
  if (itens.length === 0) {
    throw new Error("Selecione uma figura da folha para trocar o valor.");
  }
  const protegidos: Element[] = [];
  for (const item of itens) {
    const local = localizarElemento(doc, item.el);
    if (!local) continue;
    const divisions = divisionsDaParte(local.parteEl, local.compasso);
    protegidos.push(
      grupoDoElemento(local.compassoEl, item.el, vozDoElemento(item.el), divisions)
        .principal,
    );
  }
  const ctx = novoContextoRefluxo(protegidos);
  // de trás para frente: mexer numa figura não anda o endereço das
  // anteriores ainda por mexer
  const ordenados = [...itens].sort(
    (a, b) =>
      b.ref.compasso - a.ref.compasso ||
      b.ref.parte - a.ref.parte ||
      b.ref.indice - a.ref.indice,
  );
  for (const item of ordenados) {
    const figuraAlvo =
      figura ?? texto(filho(item.el, "type")) ?? "quarter";
    const pontosAlvo = pontos ?? filhos(item.el, "dot").length;
    item.resultantes = trocarValorElemento(
      doc,
      item.el,
      figuraAlvo || "quarter",
      pontosAlvo,
      ctx,
    );
  }
  const refsResultantes: NotaRef[] = [];
  const chavesResultantes = new Set<string>();
  for (const item of itens) {
    for (const elemento of item.resultantes) {
      const ref = refDoElemento(doc, elemento);
      if (!ref) continue;
      const chave = `${ref.parte}:${ref.compasso}:${ref.indice}`;
      if (chavesResultantes.has(chave)) continue;
      chavesResultantes.add(chave);
      refsResultantes.push(ref);
    }
  }
  const itemPrincipal =
    itens.find(
      (item) =>
        refPrincipal !== null &&
        item.ref.parte === refPrincipal.parte &&
        item.ref.compasso === refPrincipal.compasso &&
        item.ref.indice === refPrincipal.indice,
    ) ?? itens[0];
  const elementoPrincipal = itemPrincipal?.resultantes[0];
  const totalResultantes = itens.reduce(
    (acc, item) => acc + item.resultantes.length,
    0,
  );
  const quantas =
    itens.length === 1 ? "1 figura" : `${itens.length} figuras`;
  let mensagem: string;
  if (figura) {
    const nomeFigura =
      FIGURAS.find((def) => def.valor === figura)?.nome.toLowerCase() ??
      figura;
    mensagem = `${quantas} agora ${itens.length === 1 ? "é" : "são"} ${nomeFigura}`;
  } else if (pontos === 0) {
    mensagem = `Ponto de aumento retirado de ${quantas}`;
  } else if (pontos === 2) {
    mensagem = `Ponto duplo colocado em ${quantas}`;
  } else {
    mensagem = `Ponto de aumento colocado em ${quantas}`;
  }
  if (totalResultantes > itens.length) {
    mensagem += ` — gerou ${totalResultantes} figuras preenchendo o espaço`;
  }
  const compassosFechados = itens.every((item) =>
    item.resultantes.every((elemento) => {
      const local = localizarElemento(doc, elemento);
      if (!local) return false;
      const divisions = divisionsDaParte(local.parteEl, local.compasso);
      return (
        Math.abs(
          somaVoz(local.compassoEl, vozDoElemento(elemento), divisions) -
            capacidadeDoCompasso(local.parteEl, local.compasso),
        ) <= EPS_TEMPO
      );
    }),
  );
  mensagem += ctx.quialtera
    ? `${resumoRefluxo(ctx)}. Ctrl+Z desfaz.`
    : compassosFechados
      ? `. Compasso fechado na fórmula${resumoRefluxo(ctx)}. Ctrl+Z desfaz.`
      : `. Compasso reorganizado${resumoRefluxo(ctx)}. Ctrl+Z desfaz.`;
  return {
    mensagem,
    refs: refsResultantes,
    refPrincipal: elementoPrincipal
      ? refDoElemento(doc, elementoPrincipal)
      : (refsResultantes[0] ?? null),
  };
}

function removerArcadas(el: Element) {
  const notations = filho(el, "notations");
  if (!notations) return;
  for (const articulations of filhos(notations, "articulations")) {
    for (const articulacao of Array.from(articulations.children)) {
      if (
        articulacao.tagName === "down-bow" ||
        articulacao.tagName === "up-bow"
      ) {
        articulacao.remove();
      }
    }
    if (articulations.children.length === 0) articulations.remove();
  }
  if (notations.children.length === 0) notations.remove();
}

/** No silêncio ficam só fermata e vírgula; o resto é sinal de som. */
function limparNotacoesParaSilencio(el: Element) {
  const notations = filho(el, "notations");
  if (!notations) return;
  for (const filhoNotations of Array.from(notations.children)) {
    if (filhoNotations.tagName === "articulations") {
      for (const articulacao of Array.from(filhoNotations.children)) {
        if (articulacao.tagName !== "breath-mark") articulacao.remove();
      }
      if (filhoNotations.children.length === 0) filhoNotations.remove();
    } else if (filhoNotations.tagName !== "fermata") {
      filhoNotations.remove();
    }
  }
  if (notations.children.length === 0) notations.remove();
}

/**
 * Altura de entrada da figura de som criada de um silêncio: a nota
 * vizinha da mesma voz, se houver; senão o Dó da pauta (clave de
 * sol: Dó 5; clave de fá: Dó 3; clave de dó: Dó 4), pronto para
 * ajustar com as setas.
 */
function alturaPadrao(
  doc: Document,
  el: Element,
  fifths: number,
): { passo: string; alteracao: number; oitava: number } {
  const local = localizarElemento(doc, el);
  if (local) {
    const voz = vozDoElemento(el);
    const sequencia: Element[] = [];
    for (const compassoEl of compassos(local.parteEl)) {
      for (const nota of notasDoCompasso(compassoEl)) {
        if (vozDoElemento(nota) === voz && !filho(nota, "chord")) {
          sequencia.push(nota);
        }
      }
    }
    const indice = sequencia.indexOf(el);
    const vizinha =
      sequencia
        .slice(0, indice)
        .reverse()
        .find((nota) => filho(nota, "pitch")) ??
      sequencia.slice(indice + 1).find((nota) => filho(nota, "pitch"));
    const pitchVizinha = vizinha ? filho(vizinha, "pitch") : null;
    if (pitchVizinha) {
      return {
        passo: texto(filho(pitchVizinha, "step")) || "C",
        alteracao: Number(texto(filho(pitchVizinha, "alter"))) || 0,
        oitava: Number(texto(filho(pitchVizinha, "octave"))) || 4,
      };
    }
    // sem vizinha: Dó da pauta pela clave vigente
    const staff = staffDoElemento(el);
    let sinalClave = "";
    const listaCompassos = compassos(local.parteEl);
    for (let i = 0; i <= Math.min(local.compasso, listaCompassos.length - 1); i++) {
      const compassoEl = listaCompassos[i];
      if (!compassoEl) continue;
      for (const attr of filhos(compassoEl, "attributes")) {
        for (const clef of filhos(attr, "clef")) {
          const numero = clef.getAttribute("number");
          if (!staff || !numero || numero === staff) {
            sinalClave = texto(filho(clef, "sign")) || sinalClave;
          }
        }
      }
    }
    const oitava = sinalClave === "G" ? 5 : sinalClave === "F" ? 3 : 4;
    return {
      passo: "C",
      alteracao: alteracaoDaArmadura(fifths, "C"),
      oitava,
    };
  }
  return { passo: "C", alteracao: alteracaoDaArmadura(fifths, "C"), oitava: 4 };
}

function converterParaSom(doc: Document, el: Element, fifths: number): Element {
  if (!ehPausaElemento(el)) return el;
  for (const rest of filhos(el, "rest")) rest.remove();
  for (const stem of filhos(el, "stem")) stem.remove();
  // arcada gravada em pausa não aparece na folha; não nasce com a nota
  removerArcadas(el);
  const altura = alturaPadrao(doc, el, fifths);
  aplicarAltura(doc, el, altura.passo, altura.alteracao, altura.oitava, fifths);
  return el;
}

function converterParaSilencio(doc: Document, el: Element): Element {
  if (ehPausaElemento(el)) return el;
  if (filho(el, "chord")) {
    // altura do acorde vira silêncio saindo do acorde; a seleção
    // fica na nota principal dele
    let principal = el.previousElementSibling;
    while (
      principal &&
      !(principal.tagName === "note" && !filho(principal, "chord"))
    ) {
      principal = principal.previousElementSibling;
    }
    el.remove();
    return principal ?? el;
  }
  // acorde inteiro virando silêncio: as outras alturas saem junto
  let seguinte = el.nextElementSibling;
  while (
    seguinte &&
    seguinte.tagName === "note" &&
    filho(seguinte, "chord")
  ) {
    const proximo = seguinte.nextElementSibling;
    seguinte.remove();
    seguinte = proximo;
  }
  for (const pitch of filhos(el, "pitch")) pitch.remove();
  for (const acc of filhos(el, "accidental")) acc.remove();
  for (const tie of filhos(el, "tie")) tie.remove();
  for (const stem of filhos(el, "stem")) stem.remove();
  for (const beam of filhos(el, "beam")) beam.remove();
  limparNotacoesParaSilencio(el);
  const rest = doc.createElement("rest");
  el.insertBefore(rest, el.firstChild);
  return el;
}


/**
 * Combo figura de SOM / figura de SILÊNCIO: vale para TODAS as
 * figuras selecionadas, mantendo valor e posição de cada uma. A
 * nota criada entra na altura padrão (vizinha ou Dó da pauta) e a
 * seleção continua nela para ajustar a altura.
 */
export function definirTipoFiguras(
  doc: Document,
  refs: NotaRef[],
  pausa: boolean,
  refPrincipal: NotaRef | null,
  fifths: number,
): ResultadoFiguras {
  const vistos = new Set<string>();
  const itens: { ref: NotaRef; el: Element; resultante: Element }[] = [];
  for (const ref of refs) {
    const chave = `${ref.parte}:${ref.compasso}:${ref.indice}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const el = elementoNota(doc, ref);
    if (el) itens.push({ ref, el, resultante: el });
  }
  if (itens.length === 0) {
    throw new Error("Selecione uma figura da folha para trocar o tipo.");
  }
  let mudaram = 0;
  // de trás para frente: altura de acorde que sai não anda o
  // endereço das anteriores
  const ordenados = [...itens].sort(
    (a, b) =>
      b.ref.compasso - a.ref.compasso ||
      b.ref.parte - a.ref.parte ||
      b.ref.indice - a.ref.indice,
  );
  for (const item of ordenados) {
    const eraPausa = ehPausaElemento(item.el);
    if (eraPausa === pausa) continue;
    mudaram += 1;
    item.resultante = pausa
      ? converterParaSilencio(doc, item.el)
      : converterParaSom(doc, item.el, fifths);
  }
  const refsResultantes: NotaRef[] = [];
  const chavesResultantes = new Set<string>();
  for (const item of itens) {
    const ref = refDoElemento(doc, item.resultante);
    if (!ref) continue;
    const chave = `${ref.parte}:${ref.compasso}:${ref.indice}`;
    if (chavesResultantes.has(chave)) continue;
    chavesResultantes.add(chave);
    refsResultantes.push(ref);
  }
  const itemPrincipal =
    itens.find(
      (item) =>
        refPrincipal !== null &&
        item.ref.parte === refPrincipal.parte &&
        item.ref.compasso === refPrincipal.compasso &&
        item.ref.indice === refPrincipal.indice,
    ) ?? itens[0];
  const tipoNome = pausa ? "silêncio" : "som";
  const mensagem =
    mudaram === 0
      ? itens.length === 1
        ? `A figura selecionada já é de ${tipoNome}. Nada mudou.`
        : `As ${itens.length} figuras selecionadas já são de ${tipoNome}. Nada mudou.`
      : mudaram === 1
        ? `1 figura virou figura de ${tipoNome}. Ctrl+Z desfaz.`
        : `${mudaram} figuras viraram figuras de ${tipoNome}. Ctrl+Z desfaz.`;
  return {
    mensagem,
    refs: refsResultantes,
    refPrincipal: itemPrincipal
      ? refDoElemento(doc, itemPrincipal.resultante)
      : (refsResultantes[0] ?? null),
  };
}

/** Transforma pausa em nota e vice-versa (uma figura). */
export function alternarPausa(
  doc: Document,
  ref: NotaRef,
  atual: NotaInfo,
  fifths: number,
) {
  definirTipoFiguras(doc, [ref], !atual.pausa, ref, fifths);
}

export function editarArmadura(doc: Document, fifths: number) {
  let achou = false;
  for (const el of Array.from(doc.getElementsByTagName("fifths"))) {
    el.textContent = String(fifths);
    achou = true;
  }
  if (achou) return;
  // sem armadura no arquivo: cria no primeiro compasso de cada parte
  for (const parte of partes(doc)) {
    const primeiro = compassos(parte)[0];
    if (!primeiro) continue;
    let attr = filho(primeiro, "attributes");
    if (!attr) {
      attr = doc.createElement("attributes");
      primeiro.insertBefore(attr, primeiro.firstChild);
    }
    const key = doc.createElement("key");
    const f = doc.createElement("fifths");
    f.textContent = String(fifths);
    key.appendChild(f);
    const divisions = filho(attr, "divisions");
    if (divisions?.nextSibling) attr.insertBefore(key, divisions.nextSibling);
    else attr.appendChild(key);
  }
}

function elementoDirecao(doc: Document, din: DinamicaInfo): Element | null {
  const parte = partes(doc)[din.parte];
  if (!parte) return null;
  const compasso = compassos(parte)[din.compasso];
  if (!compasso) return null;
  return filhos(compasso, "direction")[din.direcao] ?? null;
}

export function editarDinamica(doc: Document, din: DinamicaInfo, valor: string) {
  const direcao = elementoDirecao(doc, din);
  const dyn = direcao?.getElementsByTagName("dynamics")[0];
  if (!dyn) return;
  dyn.textContent = "";
  dyn.appendChild(doc.createElement(valor));
}

export function excluirDinamica(doc: Document, din: DinamicaInfo) {
  elementoDirecao(doc, din)?.remove();
}

export function adicionarDinamica(doc: Document, ref: NotaRef, valor: string) {
  const nota = elementoNota(doc, ref);
  if (!nota) return;
  const direcao = doc.createElement("direction");
  direcao.setAttribute("placement", "below");
  const tipo = doc.createElement("direction-type");
  const dyn = doc.createElement("dynamics");
  dyn.appendChild(doc.createElement(valor));
  tipo.appendChild(dyn);
  direcao.appendChild(tipo);
  // dinâmica nova mora na última parte, abaixo da última pauta, na
  // mesma faixa do regulador — o regulador fica na frente dela
  const ancora = parteAncoraRegulador(doc);
  const pauta = numeroUltimaPauta(doc, ancora);
  const staff = doc.createElement("staff");
  staff.textContent = String(pauta);
  direcao.appendChild(staff);
  try {
    inserirDirecaoRegulador(
      doc,
      ancora,
      ref.compasso,
      posicaoDaNota(doc, ref),
      direcao,
    );
  } catch {
    // última parte sem este compasso: fica na parte da nota mesmo
    const parte = partes(doc)[ref.parte];
    const compasso = parte ? compassos(parte)[ref.compasso] : undefined;
    staff.textContent = "1";
    compasso?.insertBefore(direcao, nota);
  }
}

/**
 * Parte onde dinâmica e regulador moram: a última, com
 * placement="below" — o sinal sai abaixo da última pauta do
 * sistema (no Hinário de Cordas, abaixo do violoncelo; em pauta
 * única, abaixo dela), nunca em cima das notas. O desenho ainda
 * desce a faixa para baixo do último objeto (nota grave, haste,
 * arco) e põe o regulador na frente da dinâmica.
 */
function parteAncoraRegulador(doc: Document): number {
  return Math.max(0, partes(doc).length - 1);
}

/** Número da última pauta da parte (piano tem 2; cordas, 1). */
function numeroUltimaPauta(doc: Document, parteIndice: number): number {
  const parte = partes(doc)[parteIndice];
  if (!parte) return 1;
  let pautas = 1;
  for (const compasso of compassos(parte)) {
    for (const attr of filhos(compasso, "attributes")) {
      const quantidade = Number(texto(filho(attr, "staves")));
      if (quantidade > pautas) pautas = quantidade;
    }
  }
  return pautas;
}

/** Posição (em tempos dentro do compasso) da nota apontada. */
function posicaoDaNota(doc: Document, ref: NotaRef): number {
  const parte = partes(doc)[ref.parte];
  const compasso = parte ? compassos(parte)[ref.compasso] : undefined;
  const nota = elementoNota(doc, ref);
  if (!parte || !compasso || !nota) return 0;
  const divisions = divisionsDaParte(parte, ref.compasso);
  return posicoesDoCompasso(compasso, divisions).get(nota) ?? 0;
}

function direcaoRegulador(
  doc: Document,
  tipo: "crescendo" | "diminuendo" | "stop",
  numero: string,
  id: string,
  offsetDivisions: number,
  pauta = 1,
): Element {
  const direcao = doc.createElement("direction");
  direcao.setAttribute("placement", "below");
  direcao.setAttribute("id", id);
  const tipoEl = doc.createElement("direction-type");
  const wedge = doc.createElement("wedge");
  wedge.setAttribute("type", tipo);
  wedge.setAttribute("number", numero);
  if (tipo !== "stop") wedge.setAttribute("spread", "18");
  tipoEl.appendChild(wedge);
  direcao.appendChild(tipoEl);
  if (offsetDivisions !== 0) {
    const offset = doc.createElement("offset");
    offset.textContent = String(Math.round(offsetDivisions));
    direcao.appendChild(offset);
  }
  const staff = doc.createElement("staff");
  staff.textContent = String(pauta);
  direcao.appendChild(staff);
  return direcao;
}

/**
 * Insere a direção do regulador no compasso da parte âncora, antes
 * da primeira nota que começa no tempo alvo ou depois dele, com
 * <offset> para a ponta cair exatamente na coluna da nota
 * selecionada (a parte âncora pode ter outro ritmo).
 */
function inserirDirecaoRegulador(
  doc: Document,
  ancora: number,
  compassoIndice: number,
  posicaoAlvo: number,
  direcao: Element,
) {
  const parte = partes(doc)[ancora];
  const compasso = parte ? compassos(parte)[compassoIndice] : undefined;
  if (!parte || !compasso) {
    throw new Error("Não achei o compasso para pôr o regulador.");
  }
  const divisions = divisionsDaParte(parte, compassoIndice);
  const posicoes = posicoesDoCompasso(compasso, divisions);
  const notas = notasDoCompasso(compasso);
  const alvo = notas.find(
    (nota) => (posicoes.get(nota) ?? 0) >= posicaoAlvo - 0.001,
  );
  const posicaoBase = alvo
    ? (posicoes.get(alvo) ?? 0)
    : Math.max(0, ...notas.map((nota) => posicoes.get(nota) ?? 0), 0);
  const offset = (posicaoAlvo - posicaoBase) * divisions;
  if (Math.round(offset) !== 0) {
    const offsetEl = doc.createElement("offset");
    offsetEl.textContent = String(Math.round(offset));
    const staff = filho(direcao, "staff");
    if (staff) direcao.insertBefore(offsetEl, staff);
    else direcao.appendChild(offsetEl);
  }
  if (alvo) {
    compasso.insertBefore(direcao, alvo);
  } else {
    const barra = filhos(compasso, "barline").at(-1);
    if (barra) compasso.insertBefore(direcao, barra);
    else compasso.appendChild(direcao);
  }
}

/**
 * Cria o regulador < (crescendo) ou > (diminuendo) esticado da
 * primeira à última nota selecionada: no >, a abertura maior fica
 * na primeira nota e a ponta, na última; no <, o contrário. O
 * sinal é gravado como wedge do MusicXML (exporta e reabre) na
 * última parte, desenhado abaixo do último objeto do sistema, na
 * frente da dinâmica se houver.
 */
export function criarRegulador(
  doc: Document,
  refs: NotaRef[],
  tipo: "crescendo" | "diminuendo",
): string {
  const unicas = [
    ...new Map(
      refs.map((r) => [`${r.parte}:${r.compasso}:${r.indice}`, r]),
    ).values(),
  ];
  if (unicas.length < 2) {
    throw new Error(
      "Selecione pelo menos 2 notas (Shift+clique) para criar o regulador: ele vai da primeira à última nota selecionada.",
    );
  }
  const comPosicao = unicas
    .map((ref) => ({ ref, posicao: posicaoDaNota(doc, ref) }))
    .sort(
      (a, b) =>
        a.ref.compasso - b.ref.compasso ||
        a.posicao - b.posicao ||
        a.ref.parte - b.ref.parte ||
        a.ref.indice - b.ref.indice,
    );
  const primeira = comPosicao[0];
  const ultima = comPosicao[comPosicao.length - 1];
  if (!primeira || !ultima) {
    throw new Error("Selecione pelo menos 2 notas para criar o regulador.");
  }
  if (
    primeira.ref.compasso === ultima.ref.compasso &&
    Math.abs(primeira.posicao - ultima.posicao) < 0.001
  ) {
    throw new Error(
      "As notas selecionadas estão todas no mesmo tempo. Selecione notas em tempos diferentes para o regulador esticar da primeira à última.",
    );
  }
  const ancora = parteAncoraRegulador(doc);
  const pauta = numeroUltimaPauta(doc, ancora);
  // número livre entre os reguladores que se cruzam com este
  const existentes = informacoes(doc).reguladores.filter(
    (reg) =>
      reg.parte === ancora &&
      reg.compassoInicio <= ultima.ref.compasso &&
      reg.compassoFim >= primeira.ref.compasso,
  );
  let numero = 1;
  while (existentes.some((reg) => reg.numero === String(numero))) numero++;
  const idNotas = `n-${primeira.ref.parte}-${primeira.ref.compasso}-${primeira.ref.indice}-n-${ultima.ref.parte}-${ultima.ref.compasso}-${ultima.ref.indice}`;
  // a ponta final entra primeiro: inserir o início depois não
  // desloca o elemento de referência do fim
  inserirDirecaoRegulador(
    doc,
    ancora,
    ultima.ref.compasso,
    ultima.posicao,
    direcaoRegulador(doc, "stop", String(numero), `regulador-stop-${idNotas}`, 0, pauta),
  );
  inserirDirecaoRegulador(
    doc,
    ancora,
    primeira.ref.compasso,
    primeira.posicao,
    direcaoRegulador(doc, tipo, String(numero), `regulador-${tipo}-${idNotas}`, 0, pauta),
  );
  const sinal = tipo === "crescendo" ? "<" : ">";
  const nome = tipo === "crescendo" ? "crescendo" : "diminuendo";
  const trecho =
    primeira.ref.compasso === ultima.ref.compasso
      ? `no compasso ${primeira.ref.compasso + 1}`
      : `dos compassos ${primeira.ref.compasso + 1} a ${ultima.ref.compasso + 1}`;
  return `Regulador ${sinal} (${nome}) criado ${trecho}, da primeira à última nota selecionada, abaixo do último objeto, na frente da dinâmica se houver. A seleção fica; Esc limpa. Ctrl+Z desfaz.`;
}

function elementoDirecaoRegulador(
  doc: Document,
  reg: ReguladorInfo,
  ponta: "inicio" | "fim",
): Element | null {
  const parte = partes(doc)[reg.parte];
  if (!parte) return null;
  const compasso =
    compassos(parte)[ponta === "inicio" ? reg.compassoInicio : reg.compassoFim];
  if (!compasso) return null;
  return (
    filhos(compasso, "direction")[
      ponta === "inicio" ? reg.direcaoInicio : reg.direcaoFim
    ] ?? null
  );
}

/** Apaga o regulador inteiro (as duas direções do wedge). */
export function excluirRegulador(doc: Document, reg: ReguladorInfo): string {
  elementoDirecaoRegulador(doc, reg, "fim")?.remove();
  elementoDirecaoRegulador(doc, reg, "inicio")?.remove();
  const sinal = reg.tipo === "crescendo" ? "<" : ">";
  return `Regulador ${sinal} apagado. Ctrl+Z desfaz.`;
}

/** Vira o regulador: < vira > e > vira <. */
export function inverterRegulador(doc: Document, reg: ReguladorInfo): string {
  const direcao = elementoDirecaoRegulador(doc, reg, "inicio");
  const wedge = direcao?.getElementsByTagName("wedge")[0];
  if (!direcao || !wedge) {
    throw new Error("Não achei este regulador na partitura.");
  }
  const novoTipo = reg.tipo === "crescendo" ? "diminuendo" : "crescendo";
  wedge.setAttribute("type", novoTipo);
  const id = direcao.getAttribute("id") ?? "";
  if (id.includes(reg.tipo)) {
    direcao.setAttribute("id", id.replace(reg.tipo, novoTipo));
  }
  const sinal = novoTipo === "crescendo" ? "<" : ">";
  const nome = novoTipo === "crescendo" ? "crescendo" : "diminuendo";
  return `Regulador agora é ${sinal} (${nome}). Ctrl+Z desfaz.`;
}

export function editarTitulo(doc: Document, titulo: string) {
  let work = doc.getElementsByTagName("work")[0];
  if (!work) {
    work = doc.createElement("work");
    const raiz = doc.documentElement;
    raiz.insertBefore(work, raiz.firstChild);
  }
  definirTexto(doc, work, "work-title", titulo);
}

/** Soma de tempos do compasso (voz principal) para avisar figura que não fecha. */
export function somaCompasso(
  info: PartituraInfo,
  parte: number,
  compasso: number,
): { soma: number; esperado: number | null } {
  const notas = info.notas.filter(
    (n) => n.ref.parte === parte && n.ref.compasso === compasso && !n.acorde,
  );
  const vozes = [...new Set(notas.map((n) => n.voz))];
  let soma = 0;
  for (const voz of vozes) {
    const total = notas
      .filter((n) => n.voz === voz)
      .reduce((acc, n) => acc + n.duracao / n.divisions, 0);
    soma = Math.max(soma, total);
  }
  const esperado = info.formula
    ? info.formula.numerador * (4 / info.formula.denominador)
    : null;
  return { soma, esperado };
}

// ---------- juntar notas: quiáltera, ligadura, agrupar valores ----------
//
// As três operações trabalham sobre uma seleção múltipla de notas e
// validam antes de mexer: seleção inválida lança Error com a explicação
// em português e a partitura fica intacta. A duração gravada no
// MusicXML é sempre a real (a que soa), então player, Estudo, MIDI e
// MusicXML exportado respeitam a tercina sem nenhum caminho especial.

const NOMES_QUIALTERA: Record<number, string> = {
  2: "duína",
  3: "tercina",
  4: "quartina",
  5: "quintina",
  6: "sextina",
  7: "septina",
};

export function nomeQuialtera(reais: number): string {
  return NOMES_QUIALTERA[reais] ?? `quiáltera de ${reais}`;
}

/** Razões sensatas (notas normais) para cada quantidade selecionada. */
export function opcoesQuialtera(reais: number): number[] {
  const tabela: Record<number, number[]> = {
    2: [3],
    3: [2],
    4: [3, 2],
    5: [4, 3],
    6: [4, 5, 3],
    7: [4, 6, 5],
  };
  return tabela[reais] ?? [Math.max(1, reais - 1)];
}

function ordenarRefs(refs: NotaRef[]): NotaRef[] {
  const vistos = new Set<string>();
  return refs
    .filter((r) => {
      const chave = `${r.parte}:${r.compasso}:${r.indice}`;
      if (vistos.has(chave)) return false;
      vistos.add(chave);
      return true;
    })
    .sort(
      (a, b) =>
        a.parte - b.parte || a.compasso - b.compasso || a.indice - b.indice,
    );
}

function notasDaSelecao(info: PartituraInfo, refs: NotaRef[]): NotaInfo[] {
  const ordenadas = ordenarRefs(refs);
  if (ordenadas.length < 2) {
    throw new Error(
      "Selecione pelo menos 2 notas (Shift+clique, modo seleção ou Shift+→) para juntar.",
    );
  }
  const notas = ordenadas.map((ref) => {
    const nota = info.notas.find(
      (n) =>
        n.ref.parte === ref.parte &&
        n.ref.compasso === ref.compasso &&
        n.ref.indice === ref.indice,
    );
    if (!nota) throw new Error("Uma das notas selecionadas não existe mais. Selecione de novo.");
    return nota;
  });
  if (notas.some((n) => n.acorde)) {
    throw new Error(
      "A seleção tem nota de acorde (duas alturas ao mesmo tempo). Para juntar, selecione notas de uma linha só, sem acordes.",
    );
  }
  const primeira = notas[0];
  if (!primeira) throw new Error("Selecione pelo menos 2 notas para juntar.");
  if (notas.some((n) => n.ref.parte !== primeira.ref.parte)) {
    throw new Error(
      "As notas selecionadas são de vozes/pautas diferentes. Selecione notas de uma voz só para juntar.",
    );
  }
  if (notas.some((n) => n.voz !== primeira.voz)) {
    throw new Error(
      "As notas selecionadas são de vozes diferentes dentro da pauta. Selecione notas de uma voz só para juntar.",
    );
  }
  return notas;
}

/** Exige mesmo compasso e índices colados (sem nota no meio). */
function exigirMesmoCompassoConsecutivas(notas: NotaInfo[], acao: string) {
  const primeira = notas[0];
  if (!primeira) return;
  if (notas.some((n) => n.ref.compasso !== primeira.ref.compasso)) {
    throw new Error(
      `Para ${acao}, as notas precisam estar no mesmo compasso. A seleção atravessa compassos diferentes — ajuste a seleção ou use Ligar notas, que aceita atravessar a barra.`,
    );
  }
  for (let i = 1; i < notas.length; i++) {
    const anterior = notas[i - 1];
    const atual = notas[i];
    if (!anterior || !atual || atual.ref.indice !== anterior.ref.indice + 1) {
      throw new Error(
        `Para ${acao}, as notas precisam ser consecutivas, sem outra nota ou pausa no meio. Selecione um trecho colado da mesma voz.`,
      );
    }
  }
}

function formatarTempos(tempos: number): string {
  return tempos.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}

/**
 * Multiplica as divisions do compasso por `fator` (e todas as durações
 * dele) para a duração real da quiáltera caber em número inteiro, e
 * restaura as divisions originais no compasso seguinte, se ele ainda
 * não declarar as suas.
 */
function escalarDivisionsDoCompasso(
  doc: Document,
  parte: Element,
  indiceCompasso: number,
  fator: number,
) {
  if (fator <= 1) return;
  const lista = compassos(parte);
  const compasso = lista[indiceCompasso];
  if (!compasso) return;
  const divisionsAntes = divisionsDaParte(parte, indiceCompasso);
  for (const el of Array.from(compasso.children)) {
    if (el.tagName === "note" || el.tagName === "backup" || el.tagName === "forward") {
      const dur = filho(el, "duration");
      const valor = Number(texto(dur));
      if (dur && valor > 0) dur.textContent = String(valor * fator);
    }
    if (el.tagName === "direction") {
      const offset = filho(el, "offset");
      const valor = Number(texto(offset));
      if (offset && valor !== 0) offset.textContent = String(valor * fator);
    }
  }
  let attr = filho(compasso, "attributes");
  if (!attr) {
    attr = doc.createElement("attributes");
    compasso.insertBefore(attr, compasso.firstChild);
  }
  let divisions = filho(attr, "divisions");
  if (!divisions) {
    divisions = doc.createElement("divisions");
    attr.insertBefore(divisions, attr.firstChild);
  }
  divisions.textContent = String(divisionsAntes * fator);
  const proximo = lista[indiceCompasso + 1];
  if (proximo) {
    const attrProximo = filho(proximo, "attributes");
    if (!attrProximo || !filho(attrProximo, "divisions")) {
      let attrNovo = attrProximo;
      if (!attrNovo) {
        attrNovo = doc.createElement("attributes");
        proximo.insertBefore(attrNovo, proximo.firstChild);
      }
      const divisionsNovo = doc.createElement("divisions");
      divisionsNovo.textContent = String(divisionsAntes);
      attrNovo.insertBefore(divisionsNovo, attrNovo.firstChild);
    }
  }
}

function inserirTimeModification(
  doc: Document,
  nota: Element,
  reais: number,
  normais: number,
) {
  for (const tm of filhos(nota, "time-modification")) tm.remove();
  const tm = doc.createElement("time-modification");
  const actual = doc.createElement("actual-notes");
  actual.textContent = String(reais);
  const normal = doc.createElement("normal-notes");
  normal.textContent = String(normais);
  tm.appendChild(actual);
  tm.appendChild(normal);
  // ordem do MusicXML: ... type, dot*, accidental, time-modification, stem...
  const depoisDe =
    filho(nota, "accidental") ??
    filhos(nota, "dot").at(-1) ??
    filho(nota, "type") ??
    filho(nota, "voice");
  if (depoisDe?.nextSibling) nota.insertBefore(tm, depoisDe.nextSibling);
  else nota.appendChild(tm);
}

function inserirTupletNotacao(
  doc: Document,
  nota: Element,
  tipo: "start" | "stop",
  reais: number,
) {
  const notations = notationsDaNota(doc, nota);
  const tuplet = doc.createElement("tuplet");
  tuplet.setAttribute("type", tipo);
  tuplet.setAttribute("bracket", "yes");
  tuplet.setAttribute("show-number", "actual");
  if (tipo === "start") {
    const actual = doc.createElement("tuplet-actual");
    const numero = doc.createElement("tuplet-number");
    numero.textContent = String(reais);
    actual.appendChild(numero);
    tuplet.appendChild(actual);
  }
  // dentro de <notations>: tied*, slur*, tuplet* vêm antes do resto
  const referencia = Array.from(notations.children).find(
    (c) => c.tagName !== "tied" && c.tagName !== "slur",
  );
  if (referencia) notations.insertBefore(tuplet, referencia);
  else notations.appendChild(tuplet);
}

/** Normaliza as barras de ligação do grupo (colcheias/semicolcheias). */
function normalizarBarras(doc: Document, elementos: Element[], figura: string) {
  const niveis =
    figura === "eighth" ? 1 : figura === "16th" ? 2 : figura === "32nd" ? 3 : 0;
  if (niveis === 0) return;
  elementos.forEach((nota, i) => {
    for (const beam of filhos(nota, "beam")) beam.remove();
    const valor =
      i === 0 ? "begin" : i === elementos.length - 1 ? "end" : "continue";
    // beam vem depois de staff e antes de notations
    const notations = filho(nota, "notations");
    for (let nivel = 1; nivel <= niveis; nivel++) {
      const beam = doc.createElement("beam");
      beam.setAttribute("number", String(nivel));
      beam.textContent = valor;
      if (notations) nota.insertBefore(beam, notations);
      else nota.appendChild(beam);
    }
  });
}

/**
 * Junta as notas selecionadas numa quiáltera: `reais` figuras no tempo
 * de `normais` (3 colcheias viram tercina de colcheias, ocupando o
 * tempo de 2). A duração real de cada nota é multiplicada por
 * normais/reais. Devolve a mensagem de sucesso (com aviso se o
 * compasso ficar curto); lança Error sem alterar nada se a seleção
 * não formar quiáltera válida.
 */
export function juntarEmQuialtera(
  doc: Document,
  refs: NotaRef[],
  normais: number,
): string {
  const info = informacoes(doc);
  const notas = notasDaSelecao(info, refs);
  exigirMesmoCompassoConsecutivas(notas, "montar a quiáltera");
  const reais = notas.length;
  if (reais > 9) {
    throw new Error(
      `Quiáltera de ${reais} notas é grande demais para montar de uma vez. Selecione de 2 a 7 notas.`,
    );
  }
  if (!opcoesQuialtera(reais).includes(normais)) {
    throw new Error(
      `${reais} notas no tempo de ${normais} não é uma quiáltera usual. Escolha uma das razões oferecidas no painel.`,
    );
  }
  if (notas.some((n) => n.quialtera)) {
    throw new Error(
      "Parte da seleção já está numa quiáltera. Desfaça com Ctrl+Z ou selecione notas fora dela para montar outra.",
    );
  }
  const primeira = notas[0];
  if (!primeira) throw new Error("Selecione pelo menos 2 notas para juntar.");
  const somaAntes = somaCompasso(info, primeira.ref.parte, primeira.ref.compasso);
  const totalSelecionado = notas.reduce(
    (acc, n) => acc + n.duracao / n.divisions,
    0,
  );
  const totalDepois = somaAntes.soma - totalSelecionado + (totalSelecionado * normais) / reais;
  if (somaAntes.esperado !== null && totalDepois > somaAntes.esperado + 0.001) {
    throw new Error(
      `Não cabe: o compasso ficaria com ${formatarTempos(totalDepois)} tempos e a fórmula pede ${formatarTempos(somaAntes.esperado)}. Selecione figuras menores ou ajuste o compasso antes.`,
    );
  }
  const parte = partes(doc)[primeira.ref.parte];
  if (!parte) throw new Error("Voz não encontrada na partitura.");
  // divisions × reais garante duração real inteira para cada nota
  escalarDivisionsDoCompasso(doc, parte, primeira.ref.compasso, reais);
  const elementos = notas.map((n) => elementoNota(doc, n.ref));
  notas.forEach((nota, i) => {
    const el = elementos[i];
    if (!el) return;
    const dur = filho(el, "duration");
    if (dur) {
      // a duração já foi multiplicada por `reais` na escala acima;
      // agora × normais/reais = × normais sobre o valor original
      dur.textContent = String(Math.round(nota.duracao * normais));
    }
    inserirTimeModification(doc, el, reais, normais);
  });
  const primeiroEl = elementos[0];
  const ultimoEl = elementos[elementos.length - 1];
  if (primeiroEl) inserirTupletNotacao(doc, primeiroEl, "start", reais);
  if (ultimoEl) inserirTupletNotacao(doc, ultimoEl, "stop", reais);
  if (notas.every((n) => n.figura === primeira.figura && !n.pausa)) {
    normalizarBarras(
      doc,
      elementos.filter((e): e is Element => e !== null),
      primeira.figura,
    );
  }
  const nome = nomeQuialtera(reais);
  const base = `${reais} figuras juntadas em ${nome} (${reais} no tempo de ${normais}) no compasso ${primeira.ref.compasso + 1}. O player e a exportação já tocam a duração real da ${nome}.`;
  if (somaAntes.esperado !== null && totalDepois < somaAntes.esperado - 0.001) {
    return `${base} Atenção: o compasso agora soma ${formatarTempos(totalDepois)} de ${formatarTempos(somaAntes.esperado)} tempos — ajuste as outras figuras se a soma não for a da partitura original.`;
  }
  return base;
}

function definirLigadura(doc: Document, nota: Element, tipo: "start" | "stop") {
  if (filhos(nota, "tie").some((t) => t.getAttribute("type") === tipo)) {
    // já tem o <tie>; garante também o desenho em <notations>
  } else {
    const tie = doc.createElement("tie");
    tie.setAttribute("type", tipo);
    const dur = filho(nota, "duration");
    if (dur?.nextSibling) nota.insertBefore(tie, dur.nextSibling);
    else nota.appendChild(tie);
  }
  const notations = notationsDaNota(doc, nota);
  if (
    !Array.from(notations.children).some(
      (c) => c.tagName === "tied" && c.getAttribute("type") === tipo,
    )
  ) {
    const tied = doc.createElement("tied");
    tied.setAttribute("type", tipo);
    notations.insertBefore(tied, notations.firstChild);
  }
}

/**
 * Liga as notas selecionadas com ligadura de prolongação (tie).
 * Precisam ser consecutivas na mesma voz e da mesma altura; pode
 * atravessar a barra de compasso.
 */
export function ligarNotas(doc: Document, refs: NotaRef[]): string {
  const info = informacoes(doc);
  const notas = notasDaSelecao(info, refs);
  const primeira = notas[0];
  if (!primeira) throw new Error("Selecione pelo menos 2 notas para ligar.");
  if (notas.some((n) => n.pausa)) {
    throw new Error("Ligadura só liga notas, não pausas. Tire a pausa da seleção.");
  }
  const altura = (n: NotaInfo) => midiDaNota(n.passo, n.alteracao, n.oitava);
  if (notas.some((n) => altura(n) !== altura(primeira))) {
    throw new Error(
      "Ligadura de prolongação só junta notas da mesma altura. A seleção tem alturas diferentes — para fraseado, use o Arco de frase (tecla S) do toolbox.",
    );
  }
  // consecutivas na sequência da voz (pode atravessar o compasso)
  const sequencia = info.notas.filter(
    (n) =>
      n.ref.parte === primeira.ref.parte && n.voz === primeira.voz && !n.acorde,
  );
  const posicoes = notas.map((n) =>
    sequencia.findIndex(
      (s) => s.ref.compasso === n.ref.compasso && s.ref.indice === n.ref.indice,
    ),
  );
  for (let i = 1; i < posicoes.length; i++) {
    const anterior = posicoes[i - 1];
    const atual = posicoes[i];
    if (anterior === undefined || atual === undefined || atual !== anterior + 1) {
      throw new Error(
        "Para ligar, as notas precisam ser consecutivas na mesma voz, sem outra nota ou pausa no meio.",
      );
    }
  }
  const jaLigadas = notas.every((n, i) =>
    i === 0 ? true : n.ligadaFim,
  ) && notas.every((n, i) => (i === notas.length - 1 ? true : n.ligadaInicio));
  if (jaLigadas) {
    throw new Error("Essas notas já estão ligadas. Nada foi alterado.");
  }
  notas.forEach((nota, i) => {
    const el = elementoNota(doc, nota.ref);
    if (!el) return;
    if (i < notas.length - 1) definirLigadura(doc, el, "start");
    if (i > 0) definirLigadura(doc, el, "stop");
  });
  return `${notas.length} notas de ${nomeNota(primeira.passo, primeira.alteracao, primeira.oitava)} ligadas. No player elas soam como um som só, somando os valores.`;
}


// ---------- toolbox: arcos, ligaduras, acidentes e sinais ----------

/** Sequência da voz (sem notas de acorde), na ordem escrita. */
function sequenciaDaVoz(info: PartituraInfo, nota: NotaInfo): NotaInfo[] {
  return info.notas.filter(
    (n) => n.ref.parte === nota.ref.parte && n.voz === nota.voz && !n.acorde,
  );
}

function posicaoNaVoz(info: PartituraInfo, nota: NotaInfo): number {
  return sequenciaDaVoz(info, nota).findIndex(
    (s) => s.ref.compasso === nota.ref.compasso && s.ref.indice === nota.ref.indice,
  );
}

/**
 * Cria um arco de frase entre a primeira e a última nota selecionada
 * (mesma pauta e mesma voz; pode atravessar compassos). O arco ganha
 * um número livre no trecho, para não parear com o arco da outra voz
 * na mesma pauta (baixo × tenor dobrado no violoncelo).
 */
export function criarArcoFrase(doc: Document, refs: NotaRef[]): string {
  const info = informacoes(doc);
  const notas = notasDaSelecao(info, refs).filter((n) => !n.pausa);
  const primeira = notas[0];
  const ultima = notas[notas.length - 1];
  if (!primeira || !ultima || primeira === ultima) {
    throw new Error(
      "Para o arco de frase, selecione pelo menos 2 notas da mesma voz (Shift+clique ou Shift+→).",
    );
  }
  if (posicaoNaVoz(info, ultima) <= posicaoNaVoz(info, primeira)) {
    throw new Error("O fim do arco precisa vir depois do início, na mesma voz.");
  }
  const parte = partes(doc)[primeira.ref.parte];
  const usados = new Set<string>();
  if (parte) {
    compassos(parte).forEach((compasso, mi) => {
      if (mi < primeira.ref.compasso || mi > ultima.ref.compasso) return;
      for (const slur of Array.from(compasso.getElementsByTagName("slur"))) {
        usados.add(slur.getAttribute("number") ?? "1");
      }
    });
  }
  let numero = 1;
  while (numero <= 6 && usados.has(String(numero))) numero++;
  if (numero > 6) numero = 1;
  const marcar = (nota: NotaInfo, tipo: "start" | "stop") => {
    const el = elementoNota(doc, nota.ref);
    if (!el) return;
    const notations = notationsDaNota(doc, el);
    const slur = doc.createElement("slur");
    slur.setAttribute("type", tipo);
    slur.setAttribute("number", String(numero));
    notations.appendChild(slur);
  };
  marcar(primeira, "start");
  marcar(ultima, "stop");
  return `Arco de frase do compasso ${primeira.ref.compasso + 1} ao ${ultima.ref.compasso + 1}, ancorado só nas notas desta voz. Shift+S apaga o arco das notas selecionadas; Ctrl+Z desfaz.`;
}

/**
 * Apaga os arcos de frase que tocam as notas selecionadas — o par
 * inteiro (início e fim), para não sobrar ponta órfã pareando com o
 * arco da outra voz.
 */
export function apagarArcos(doc: Document, refs: NotaRef[]): string {
  const info = informacoes(doc);
  const selecionadas = new Set(
    ordenarRefs(refs).map((r) => `${r.parte}:${r.compasso}:${r.indice}`),
  );
  let apagados = 0;
  partes(doc).forEach((parte, pi) => {
    // pares por número, na ordem escrita da pauta
    const abertos = new Map<string, { chave: string; el: Element }[]>();
    const pares: { inicio: Element | null; fim: Element | null; toca: boolean }[] =
      [];
    compassos(parte).forEach((compasso, mi) => {
      notasDoCompasso(compasso).forEach((nota, ni) => {
        const chave = `${pi}:${mi}:${ni}`;
        const notations = filho(nota, "notations");
        if (!notations) return;
        for (const slur of filhos(notations, "slur")) {
          const numero = slur.getAttribute("number") ?? "1";
          if (slur.getAttribute("type") === "start") {
            const pilha = abertos.get(numero) ?? [];
            pilha.push({ chave, el: slur });
            abertos.set(numero, pilha);
          } else if (slur.getAttribute("type") === "stop") {
            const inicio = abertos.get(numero)?.pop();
            pares.push({
              inicio: inicio?.el ?? null,
              fim: slur,
              toca:
                selecionadas.has(chave) ||
                (inicio ? selecionadas.has(inicio.chave) : false),
            });
          }
        }
      });
    });
    for (const pilha of abertos.values()) {
      for (const aberto of pilha) {
        pares.push({
          inicio: aberto.el,
          fim: null,
          toca: selecionadas.has(aberto.chave),
        });
      }
    }
    for (const par of pares) {
      if (!par.toca) continue;
      par.inicio?.remove();
      par.fim?.remove();
      apagados++;
    }
  });
  if (apagados === 0) {
    throw new Error(
      "Nenhum arco de frase nas notas selecionadas. Selecione uma nota do arco (início ou fim) e tente de novo.",
    );
  }
  void info;
  return apagados === 1
    ? "Arco de frase apagado (início e fim). Ctrl+Z desfaz."
    : `${apagados} arcos de frase apagados (início e fim de cada um). Ctrl+Z desfaz.`;
}

/**
 * Apaga as ligaduras de prolongação que tocam as notas selecionadas,
 * incluindo a ponta na nota vizinha da mesma voz.
 */
export function apagarLigaduras(doc: Document, refs: NotaRef[]): string {
  const info = informacoes(doc);
  const alvos = new Map<string, NotaRef>();
  const chave = (r: NotaRef) => `${r.parte}:${r.compasso}:${r.indice}`;
  for (const ref of ordenarRefs(refs)) {
    const nota = info.notas.find(
      (n) =>
        n.ref.parte === ref.parte &&
        n.ref.compasso === ref.compasso &&
        n.ref.indice === ref.indice,
    );
    if (!nota || (!nota.ligadaInicio && !nota.ligadaFim)) continue;
    alvos.set(chave(nota.ref), nota.ref);
    const sequencia = sequenciaDaVoz(info, nota);
    const pos = posicaoNaVoz(info, nota);
    if (nota.ligadaFim) {
      const anterior = sequencia[pos - 1];
      if (anterior) alvos.set(chave(anterior.ref), anterior.ref);
    }
    if (nota.ligadaInicio) {
      const proxima = sequencia[pos + 1];
      if (proxima) alvos.set(chave(proxima.ref), proxima.ref);
    }
  }
  if (alvos.size === 0) {
    throw new Error(
      "Nenhuma ligadura de prolongação nas notas selecionadas. Selecione uma nota ligada e tente de novo.",
    );
  }
  for (const ref of alvos.values()) {
    const el = elementoNota(doc, ref);
    if (!el) continue;
    for (const tie of filhos(el, "tie")) tie.remove();
    const notations = filho(el, "notations");
    if (notations) {
      for (const tied of filhos(notations, "tied")) tied.remove();
    }
  }
  return "Ligadura de prolongação apagada das notas selecionadas (e da ponta vizinha). Ctrl+Z desfaz.";
}

export type SinalFerramenta =
  | "fermata"
  | "fermata-invertida"
  | "respiracao"
  | "arcada-baixo"
  | "arcada-cima"
  | "staccato"
  | "staccatissimo"
  | "acento"
  | "tenuto"
  | "marcato"
  | "caesura";

const TAG_SINAL: Record<SinalFerramenta, string> = {
  fermata: "fermata",
  "fermata-invertida": "fermata",
  respiracao: "breath-mark",
  "arcada-baixo": "down-bow",
  "arcada-cima": "up-bow",
  staccato: "staccato",
  staccatissimo: "staccatissimo",
  acento: "accent",
  tenuto: "tenuto",
  marcato: "strong-accent",
  caesura: "caesura",
};

const NOME_SINAL: Record<SinalFerramenta, string> = {
  fermata: "Fermata",
  "fermata-invertida": "Fermata invertida",
  respiracao: "Vírgula de respiração",
  "arcada-baixo": "Arcada para baixo ⊓",
  "arcada-cima": "Arcada para cima ∨",
  staccato: "Staccato",
  staccatissimo: "Staccatissimo",
  acento: "Acento",
  tenuto: "Tenuto",
  marcato: "Marcato",
  caesura: "Cesura //",
};

function notaTemSinal(nota: Element, sinal: SinalFerramenta): boolean {
  if (sinal === "fermata" || sinal === "fermata-invertida") {
    return Array.from(nota.getElementsByTagName("fermata")).some(
      (el) =>
        (el.getAttribute("type") === "inverted") ===
        (sinal === "fermata-invertida"),
    );
  }
  return nota.getElementsByTagName(TAG_SINAL[sinal]).length > 0;
}

function removerSinal(nota: Element, sinal: SinalFerramenta) {
  for (const el of Array.from(nota.getElementsByTagName(TAG_SINAL[sinal]))) {
    if (
      (sinal === "fermata" || sinal === "fermata-invertida") &&
      (el.getAttribute("type") === "inverted") !==
        (sinal === "fermata-invertida")
    ) {
      continue;
    }
    el.remove();
  }
  // arcada antiga gravada em <technical> também sai
  if (sinal === "arcada-baixo" || sinal === "arcada-cima") {
    const notations = filho(nota, "notations");
    if (notations) {
      for (const tech of filhos(notations, "technical")) {
        for (const el of filhos(tech, TAG_SINAL[sinal])) el.remove();
      }
    }
  }
}

function adicionarSinal(doc: Document, nota: Element, sinal: SinalFerramenta) {
  const notations = notationsDaNota(doc, nota);
  if (sinal === "fermata" || sinal === "fermata-invertida") {
    if (!notaTemSinal(nota, sinal)) {
      const el = doc.createElement("fermata");
      if (sinal === "fermata-invertida") el.setAttribute("type", "inverted");
      notations.appendChild(el);
    }
    return;
  }
  let art = filho(notations, "articulations");
  if (!art) {
    art = doc.createElement("articulations");
    notations.appendChild(art);
  }
  // arcada é uma só: baixo e cima se substituem
  if (sinal === "arcada-baixo") removerSinal(nota, "arcada-cima");
  if (sinal === "arcada-cima") removerSinal(nota, "arcada-baixo");
  const el = doc.createElement(TAG_SINAL[sinal]);
  // Arcada, staccato e vírgula moram acima da haste/cabeça. Acento,
  // marcato, tenuto e staccatissimo NÃO ganham placement: sem ele o
  // desenhador põe o sinal do lado da cabeça (haste para cima,
  // acento embaixo da pauta — como na parte de violino, onde a
  // arcada ∨ fica em cima e o acento > embaixo; gravar "above"
  // juntava os dois do mesmo lado e viravam a mesma coisa).
  if (
    sinal === "arcada-baixo" ||
    sinal === "arcada-cima" ||
    sinal === "staccato" ||
    sinal === "respiracao"
  ) {
    el.setAttribute("placement", "above");
  }
  if (sinal === "respiracao") el.textContent = "comma";
  art.appendChild(el);
}

/**
 * Liga/desliga um sinal nas notas selecionadas (fermata, vírgula,
 * arcadas, staccato, acento, tenuto, marcato): se todas já têm,
 * tira de todas; senão, põe nas que faltam.
 */
export function alternarSinal(
  doc: Document,
  refs: NotaRef[],
  sinal: SinalFerramenta,
): string {
  const elementos = ordenarRefs(refs)
    .map((ref) => elementoNota(doc, ref))
    .filter((el): el is Element => el !== null);
  if (elementos.length === 0) {
    throw new Error("Selecione uma nota na folha para aplicar o sinal.");
  }
  const todasTem = elementos.every((el) => notaTemSinal(el, sinal));
  // arcada/articulação em pausa não é desenhada pelo Verovio: gravar
  // criaria um sinal invisível e não selecionável na partitura
  // (apagar um sinal já gravado numa pausa continua permitido)
  if (
    !todasTem &&
    sinal !== "fermata" &&
    sinal !== "fermata-invertida" &&
    sinal !== "respiracao" &&
    elementos.every((el) => filho(el, "rest") !== null)
  ) {
    throw new Error(
      `${NOME_SINAL[sinal]} só vai em nota, não em pausa — o sinal ficaria invisível. Selecione a nota.`,
    );
  }
  for (const el of elementos) {
    if (todasTem) removerSinal(el, sinal);
    else if (
      !notaTemSinal(el, sinal) &&
      (sinal === "fermata" ||
        sinal === "fermata-invertida" ||
        sinal === "respiracao" ||
        !filho(el, "rest"))
    ) {
      adicionarSinal(doc, el, sinal);
    }
  }
  const nome = NOME_SINAL[sinal];
  return todasTem
    ? `${nome} removido${elementos.length > 1 ? ` de ${elementos.length} notas` : ""}. Ctrl+Z desfaz.`
    : `${nome} aplicado${elementos.length > 1 ? ` em ${elementos.length} notas` : ""}. Ctrl+Z desfaz.`;
}

/**
 * Põe um sinal numa nota, substituindo o contrário quando é arcada
 * (baixo ↔ cima). É o caminho do clique direto no sinal desenhado:
 * clicar na arcada seleciona, clicar de novo (ou no botão) vira.
 */
export function definirSinal(
  doc: Document,
  ref: NotaRef,
  sinal: SinalFerramenta,
): string {
  const nota = elementoNota(doc, ref);
  if (!nota) throw new Error("Nota do sinal não encontrada na partitura.");
  // nota com as DUAS arcadas gravadas (existe na base: hinos 12, 40,
  // 270): virar precisa tirar a contrária mesmo se a nova já estiver
  // lá, senão as duas ficam desenhadas e a virada "não funciona"
  if (sinal === "arcada-baixo") removerSinal(nota, "arcada-cima");
  if (sinal === "arcada-cima") removerSinal(nota, "arcada-baixo");
  if (!notaTemSinal(nota, sinal)) adicionarSinal(doc, nota, sinal);
  return `${NOME_SINAL[sinal]} na nota do compasso ${ref.compasso + 1}. Ctrl+Z desfaz.`;
}

/** Apaga um sinal específico da nota (Delete com o sinal selecionado). */
export function apagarSinal(
  doc: Document,
  ref: NotaRef,
  sinal: SinalFerramenta,
): string {
  const nota = elementoNota(doc, ref);
  if (!nota || !notaTemSinal(nota, sinal)) {
    throw new Error(`${NOME_SINAL[sinal]} não está nesta nota. Nada foi alterado.`);
  }
  removerSinal(nota, sinal);
  return `${NOME_SINAL[sinal]} apagado da nota do compasso ${ref.compasso + 1}. A nota fica. Ctrl+Z desfaz.`;
}

/**
 * Troca um sinal por outro nas notas indicadas, só onde o sinal de
 * origem existe: é o conserto da transcrição que lê a arcada ∨ de
 * ponta-cabeça como acento > (ou marcato/staccatissimo/trinado) —
 * clica no sinal errado, troca para ⊓/∨/> e a nota fica intacta.
 * Com várias notas selecionadas, troca em todas de uma vez. Os
 * outros sinais da nota (ex.: o acento embaixo que já estava certo)
 * não são tocados.
 */
export function converterSinal(
  doc: Document,
  refs: NotaRef[],
  de: SinalFerramenta | "ornamento",
  para: SinalFerramenta,
): string {
  const temOrigem = (el: Element) =>
    de === "ornamento"
      ? el.getElementsByTagName("ornaments").length > 0
      : notaTemSinal(el, de);
  const alvos = ordenarRefs(refs)
    .map((ref) => elementoNota(doc, ref))
    .filter(
      (el): el is Element =>
        el !== null && !filho(el, "rest") && temOrigem(el),
    );
  if (alvos.length === 0) {
    throw new Error(
      "Nenhuma das notas selecionadas tem esse sinal para trocar. Nada foi alterado.",
    );
  }
  for (const el of alvos) {
    if (de === "ornamento") {
      const notations = filho(el, "notations");
      if (notations) {
        for (const orn of filhos(notations, "ornaments")) orn.remove();
      }
    } else {
      removerSinal(el, de);
    }
    if (!notaTemSinal(el, para)) adicionarSinal(doc, el, para);
  }
  const nomeDe = de === "ornamento" ? "Ornamento" : NOME_SINAL[de];
  return alvos.length > 1
    ? `${nomeDe} trocado para ${NOME_SINAL[para]} em ${alvos.length} notas. As notas ficam; Ctrl+Z desfaz.`
    : `${nomeDe} trocado para ${NOME_SINAL[para]}. A nota fica; Ctrl+Z desfaz.`;
}

/**
 * Vira o lado de um sinal de articulação (acento/marcato/tenuto/
 * staccatissimo): grava placement contrário ao lado em que ele está
 * desenhado agora. É o conserto do acento que a transcrição pôs do
 * lado errado da pauta.
 */
export function alternarLadoSinal(
  doc: Document,
  ref: NotaRef,
  sinal: SinalFerramenta,
  ladoAtual: "above" | "below",
): string {
  const nota = elementoNota(doc, ref);
  const el = nota?.getElementsByTagName(TAG_SINAL[sinal])[0];
  if (!nota || !el) {
    throw new Error(`${NOME_SINAL[sinal]} não está nesta nota. Nada foi alterado.`);
  }
  const novoLado = ladoAtual === "above" ? "below" : "above";
  el.setAttribute("placement", novoLado);
  return `${NOME_SINAL[sinal]} agora ${novoLado === "below" ? "embaixo" : "em cima"} da nota do compasso ${ref.compasso + 1}. Ctrl+Z desfaz.`;
}

/**
 * Move um sinal para a nota anterior/seguinte da mesma voz (mesma
 * pauta, mesma voz, sem pular para outra voz). Devolve o endereço
 * novo para a seleção acompanhar o sinal.
 */
export function moverSinal(
  doc: Document,
  ref: NotaRef,
  sinal: SinalFerramenta,
  direcao: -1 | 1,
): { mensagem: string; ref: NotaRef } {
  const info = informacoes(doc);
  const atual = info.notas.find(
    (n) =>
      n.ref.parte === ref.parte &&
      n.ref.compasso === ref.compasso &&
      n.ref.indice === ref.indice,
  );
  if (!atual) throw new Error("Nota do sinal não encontrada na partitura.");
  const sequencia = sequenciaDaVoz(info, atual);
  const pos = posicaoNaVoz(info, atual);
  const destino = sequencia[pos + direcao];
  if (!destino) {
    throw new Error(
      direcao < 0
        ? "Não há nota anterior nesta voz para mover o sinal."
        : "Não há nota seguinte nesta voz para mover o sinal.",
    );
  }
  const elAtual = elementoNota(doc, ref);
  const elDestino = elementoNota(doc, destino.ref);
  if (!elAtual || !elDestino) {
    throw new Error("Nota do sinal não encontrada na partitura.");
  }
  removerSinal(elAtual, sinal);
  if (!notaTemSinal(elDestino, sinal)) adicionarSinal(doc, elDestino, sinal);
  return {
    mensagem: `${NOME_SINAL[sinal]} movido para a nota do compasso ${destino.ref.compasso + 1}, na mesma voz. Ctrl+Z desfaz.`,
    ref: destino.ref,
  };
}

/**
 * Acidente direto na nota selecionada (bemol −1, bequadro 0,
 * sustenido +1), mantendo passo e oitava. O sinal é sempre desenhado
 * (inclusive de cortesia, quando a armadura já traz a alteração).
 */
export function definirAcidente(
  doc: Document,
  ref: NotaRef,
  alteracao: number,
  atual: NotaInfo,
  fifths: number,
): string {
  const nota = elementoNota(doc, ref);
  if (!nota || atual.pausa) {
    throw new Error("Acidente só em nota, não em pausa. Selecione uma nota.");
  }
  aplicarAltura(doc, nota, atual.passo, alteracao, atual.oitava, fifths);
  // toolbox desenha o sinal mesmo quando a armadura já o traz
  if (!filho(nota, "accidental")) {
    const acc = doc.createElement("accidental");
    acc.textContent = NOME_ACIDENTE[alteracao] ?? "natural";
    const depoisDe =
      filhos(nota, "dot").at(-1) ?? filho(nota, "type") ?? filho(nota, "voice");
    if (depoisDe?.nextSibling) nota.insertBefore(acc, depoisDe.nextSibling);
    else nota.appendChild(acc);
  }
  const nome =
    alteracao === -2
      ? "Dobrado bemol 𝄫"
      : alteracao === -1
        ? "Bemol ♭"
        : alteracao === 2
          ? "Dobrado sustenido 𝄪"
          : alteracao === 1
            ? "Sustenido ♯"
            : "Bequadro ♮";
  return `${nome} em ${nomeNota(atual.passo, alteracao, atual.oitava)}. Ctrl+Z desfaz.`;
}

/**
 * Apaga o acidente desenhado (Delete com o acidente selecionado): a
 * nota volta à alteração da armadura e o sinal some da folha. Se o
 * acidente era só de cortesia, sai só o sinal.
 */
export function apagarAcidente(
  doc: Document,
  ref: NotaRef,
  atual: NotaInfo,
  fifths: number,
): string {
  const nota = elementoNota(doc, ref);
  if (!nota || atual.pausa) {
    throw new Error("Acidente só em nota, não em pausa. Selecione uma nota.");
  }
  const daArmadura = alteracaoDaArmadura(fifths, atual.passo);
  aplicarAltura(doc, nota, atual.passo, daArmadura, atual.oitava, fifths);
  for (const acc of filhos(nota, "accidental")) acc.remove();
  return `Acidente apagado: a nota volta a ${nomeNota(atual.passo, daArmadura, atual.oitava)} (armadura). Ctrl+Z desfaz.`;
}

/**
 * Acidente de cortesia (advertência): o sinal entre parênteses que
 * lembra a alteração sem mudar a altura. Liga/desliga nas notas
 * selecionadas; sem acidente desenhado, desenha o da altura atual
 * já como cortesia.
 */
export function alternarAcidenteCortesia(
  doc: Document,
  refs: NotaRef[],
  notas: NotaInfo[],
): string {
  let ligou = false;
  let mexeu = 0;
  for (const ref of ordenarRefs(refs)) {
    const nota = notas.find(
      (n) =>
        n.ref.parte === ref.parte &&
        n.ref.compasso === ref.compasso &&
        n.ref.indice === ref.indice,
    );
    const el = elementoNota(doc, ref);
    if (!nota || !el || nota.pausa) continue;
    let acc = filho(el, "accidental");
    if (!acc) {
      acc = doc.createElement("accidental");
      acc.textContent = NOME_ACIDENTE[nota.alteracao] ?? "natural";
      const depoisDe =
        filhos(el, "dot").at(-1) ?? filho(el, "type") ?? filho(el, "voice");
      if (depoisDe?.nextSibling) el.insertBefore(acc, depoisDe.nextSibling);
      else el.appendChild(acc);
    }
    if (acc.getAttribute("cautionary") === "yes") {
      acc.removeAttribute("cautionary");
      acc.removeAttribute("parentheses");
    } else {
      acc.setAttribute("cautionary", "yes");
      acc.setAttribute("parentheses", "yes");
      ligou = true;
    }
    mexeu++;
  }
  if (mexeu === 0) {
    throw new Error("Acidente de cortesia só em nota. Selecione uma nota.");
  }
  return ligou
    ? `Acidente de cortesia (entre parênteses) em ${mexeu} nota${mexeu > 1 ? "s" : ""}. Ctrl+Z desfaz.`
    : `Acidente de cortesia retirado de ${mexeu} nota${mexeu > 1 ? "s" : ""}. Ctrl+Z desfaz.`;
}

// ---------- ornamentos, linhas e textos (curso UFMA 1A/1B) ----------

export type OrnamentoFerramenta =
  | "trill-mark"
  | "mordent"
  | "inverted-mordent"
  | "turn"
  | "inverted-turn"
  | "tremolo"
  | "arpeggiate"
  | "arpeggiate-down";

const NOME_ORNAMENTO: Record<OrnamentoFerramenta, string> = {
  "trill-mark": "Trinado tr",
  mordent: "Mordente",
  "inverted-mordent": "Mordente invertido",
  turn: "Grupeto",
  "inverted-turn": "Grupeto invertido",
  tremolo: "Tremolo",
  arpeggiate: "Arpejo",
  "arpeggiate-down": "Arpejo reverso",
};

/**
 * Liga/desliga um ornamento nas notas selecionadas (trinado,
 * mordente, grupeto, tremolo, arpejo — UFMA 1B, itens 7–13).
 * Arpejo mora direto em <notations>; os outros em <ornaments>.
 */
export function alternarOrnamento(
  doc: Document,
  refs: NotaRef[],
  ornamento: OrnamentoFerramenta,
): string {
  const elementos = ordenarRefs(refs)
    .map((ref) => elementoNota(doc, ref))
    .filter((el): el is Element => el !== null && !filho(el, "rest"));
  if (elementos.length === 0) {
    throw new Error(
      `${NOME_ORNAMENTO[ornamento]} só vai em nota, não em pausa. Selecione a nota.`,
    );
  }
  const tag = ornamento === "arpeggiate-down" ? "arpeggiate" : ornamento;
  const tem = (el: Element) =>
    Array.from(el.getElementsByTagName(tag)).some((o) =>
      ornamento === "arpeggiate-down"
        ? o.getAttribute("direction") === "down"
        : ornamento === "arpeggiate"
          ? o.getAttribute("direction") !== "down"
          : true,
    );
  const todasTem = elementos.every(tem);
  for (const el of elementos) {
    if (todasTem) {
      for (const o of Array.from(el.getElementsByTagName(tag))) {
        if (
          ornamento === "arpeggiate-down" &&
          o.getAttribute("direction") !== "down"
        ) {
          continue;
        }
        if (
          ornamento === "arpeggiate" &&
          o.getAttribute("direction") === "down"
        ) {
          continue;
        }
        o.remove();
      }
      const notations = filho(el, "notations");
      const orns = notations ? filho(notations, "ornaments") : null;
      if (orns && orns.children.length === 0) orns.remove();
      if (notations && notations.children.length === 0) notations.remove();
    } else if (!tem(el)) {
      const notations = notationsDaNota(doc, el);
      if (ornamento === "arpeggiate" || ornamento === "arpeggiate-down") {
        const arp = doc.createElement("arpeggiate");
        if (ornamento === "arpeggiate-down")
          arp.setAttribute("direction", "down");
        notations.appendChild(arp);
      } else {
        let orns = filho(notations, "ornaments");
        if (!orns) {
          orns = doc.createElement("ornaments");
          notations.appendChild(orns);
        }
        const o = doc.createElement(ornamento);
        if (ornamento === "tremolo") {
          o.setAttribute("type", "single");
          o.textContent = "3";
        }
        orns.appendChild(o);
      }
    }
  }
  const nome = NOME_ORNAMENTO[ornamento];
  return todasTem
    ? `${nome} removido de ${elementos.length} nota${elementos.length > 1 ? "s" : ""}. Ctrl+Z desfaz.`
    : `${nome} aplicado em ${elementos.length} nota${elementos.length > 1 ? "s" : ""}. Ctrl+Z desfaz.`;
}

/**
 * Glissando entre a primeira e a última nota selecionada (UFMA 1B,
 * item 11): linha ondulada ligando as cabeças. Aplicar de novo com
 * as mesmas pontas apaga.
 */
export function alternarGlissando(doc: Document, refs: NotaRef[]): string {
  const ordenadas = ordenarRefs(refs);
  const primeira = ordenadas[0];
  const ultima = ordenadas.at(-1);
  if (!primeira || !ultima || ordenadas.length < 2) {
    throw new Error(
      "Glissando liga duas notas: selecione a primeira e a última (Shift+clique).",
    );
  }
  if (primeira.parte !== ultima.parte) {
    throw new Error("Glissando fica dentro da mesma voz/pauta.");
  }
  const elInicio = elementoNota(doc, primeira);
  const elFim = elementoNota(doc, ultima);
  if (!elInicio || !elFim || filho(elInicio, "rest") || filho(elFim, "rest")) {
    throw new Error("Glissando só entre notas, não em pausa.");
  }
  const gliss = (el: Element, tipo: string) =>
    Array.from(el.getElementsByTagName("glissando")).find(
      (g) => g.getAttribute("type") === tipo,
    );
  if (gliss(elInicio, "start") && gliss(elFim, "stop")) {
    gliss(elInicio, "start")?.remove();
    gliss(elFim, "stop")?.remove();
    return "Glissando apagado. Ctrl+Z desfaz.";
  }
  for (const [el, tipo] of [
    [elInicio, "start"],
    [elFim, "stop"],
  ] as [Element, string][]) {
    if (!gliss(el, tipo)) {
      const notations = notationsDaNota(doc, el);
      const g = doc.createElement("glissando");
      g.setAttribute("type", tipo);
      g.setAttribute("line-type", "wavy");
      g.setAttribute("number", "1");
      notations.appendChild(g);
    }
  }
  return `Glissando do compasso ${primeira.compasso + 1} ao ${ultima.compasso + 1}. Ctrl+Z desfaz.`;
}

/** Apaga só os ornamentos/arpejo da nota (Delete no sinal). */
export function apagarOrnamentos(doc: Document, ref: NotaRef): string {
  const el = elementoNota(doc, ref);
  const notations = el ? filho(el, "notations") : null;
  if (!el || !notations) throw new Error("Ornamento não está nesta nota.");
  let apagou = false;
  for (const tag of ["ornaments", "arpeggiate"]) {
    for (const o of filhos(notations, tag)) {
      o.remove();
      apagou = true;
    }
  }
  if (!apagou) throw new Error("Ornamento não está nesta nota.");
  if (notations.children.length === 0) notations.remove();
  return `Ornamento apagado da nota do compasso ${ref.compasso + 1}. A nota fica. Ctrl+Z desfaz.`;
}

/** Apaga o glissando entre as duas pontas (Delete no sinal). */
export function apagarGlissando(
  doc: Document,
  ref: NotaRef,
  refFim: NotaRef | null,
): string {
  let apagou = false;
  for (const r of [ref, ...(refFim ? [refFim] : [])]) {
    const el = elementoNota(doc, r);
    if (!el) continue;
    for (const g of Array.from(el.getElementsByTagName("glissando"))) {
      g.remove();
      apagou = true;
    }
  }
  if (!apagou) throw new Error("Glissando não está nestas notas.");
  return "Glissando apagado. As notas ficam. Ctrl+Z desfaz.";
}

/**
 * Apojatura antes da nota selecionada, como no material de
 * ornamentos do Kauan: curta/breve = colcheia pequena COM corte
 * na haste (slash); real/longa = semínima pequena SEM corte,
 * roubando valor da nota real. As duas nascem um grau abaixo da
 * principal, ligadas a ela por arco, sem contar tempo no
 * compasso. Nasce selecionada para ajustar a altura; Delete
 * apaga só ela (e o arco junto).
 */
export function inserirApojatura(
  doc: Document,
  ref: NotaRef,
  atual: NotaInfo,
  fifths: number,
  curta = true,
): { mensagem: string; ref: NotaRef } {
  const parte = partes(doc)[ref.parte];
  const compasso = parte ? compassos(parte)[ref.compasso] : null;
  const alvo = elementoNota(doc, ref);
  if (!parte || !compasso || !alvo || atual.pausa) {
    throw new Error("Apojatura vai antes de uma nota. Selecione a nota.");
  }
  const idx = ORDEM_PASSOS.indexOf(atual.passo);
  const passo =
    idx > 0 ? (ORDEM_PASSOS[idx - 1] ?? "C") : "B";
  const oitava = idx > 0 ? atual.oitava : atual.oitava - 1;
  const nota = doc.createElement("note");
  const grace = doc.createElement("grace");
  if (curta) grace.setAttribute("slash", "yes");
  nota.appendChild(grace);
  const pitch = doc.createElement("pitch");
  const step = doc.createElement("step");
  step.textContent = passo;
  pitch.appendChild(step);
  const alteracao = alteracaoDaArmadura(fifths, passo);
  if (alteracao !== 0) {
    const alter = doc.createElement("alter");
    alter.textContent = String(alteracao);
    pitch.appendChild(alter);
  }
  const octave = doc.createElement("octave");
  octave.textContent = String(oitava);
  pitch.appendChild(octave);
  nota.appendChild(pitch);
  const voice = doc.createElement("voice");
  voice.textContent = atual.voz;
  nota.appendChild(voice);
  const type = doc.createElement("type");
  type.textContent = curta ? "eighth" : "quarter";
  nota.appendChild(type);
  const staff = staffDoElemento(alvo);
  if (staff) {
    const staffEl = doc.createElement("staff");
    staffEl.textContent = staff;
    nota.appendChild(staffEl);
  }
  // arco da apojatura para a nota real, com número livre no compasso
  const usados = new Set(
    Array.from(compasso.getElementsByTagName("slur")).map(
      (slur) => slur.getAttribute("number") ?? "1",
    ),
  );
  let numero = 1;
  while (numero <= 6 && usados.has(String(numero))) numero++;
  if (numero > 6) numero = 1;
  const notationsGrace = doc.createElement("notations");
  const slurInicio = doc.createElement("slur");
  slurInicio.setAttribute("type", "start");
  slurInicio.setAttribute("number", String(numero));
  notationsGrace.appendChild(slurInicio);
  nota.appendChild(notationsGrace);
  const slurFim = doc.createElement("slur");
  slurFim.setAttribute("type", "stop");
  slurFim.setAttribute("number", String(numero));
  notationsDaNota(doc, alvo).appendChild(slurFim);
  compasso.insertBefore(nota, alvo);
  return {
    mensagem: curta
      ? `Apojatura curta ${nomeNota(passo, alteracao, oitava)} (colcheia pequena com corte) antes da nota do compasso ${ref.compasso + 1} — não conta tempo. Ajuste a altura se quiser. Ctrl+Z desfaz.`
      : `Apojatura real ${nomeNota(passo, alteracao, oitava)} (semínima pequena sem corte) antes da nota do compasso ${ref.compasso + 1} — rouba valor da nota real. Ajuste a altura se quiser. Ctrl+Z desfaz.`,
    ref: { ...ref },
  };
}

function direcaoTexto(
  doc: Document,
  textoDirecao: string,
  placement: "above" | "below",
  italico: boolean,
): Element {
  const direcao = doc.createElement("direction");
  direcao.setAttribute("placement", placement);
  const tipo = doc.createElement("direction-type");
  const words = doc.createElement("words");
  if (italico) words.setAttribute("font-style", "italic");
  words.textContent = textoDirecao;
  tipo.appendChild(words);
  direcao.appendChild(tipo);
  return direcao;
}

/**
 * Texto de técnica/expressão/andamento na nota selecionada
 * (pizz., arco, dolce, rit.… — UFMA 1B, itens 20–22). Aplicar o
 * mesmo texto de novo no mesmo compasso apaga.
 */
export function alternarTextoDirecao(
  doc: Document,
  ref: NotaRef,
  textoDirecao: string,
  placement: "above" | "below" = "above",
): string {
  const parte = partes(doc)[ref.parte];
  const compasso = parte ? compassos(parte)[ref.compasso] : null;
  const alvo = elementoNota(doc, ref);
  if (!parte || !compasso || !alvo) {
    throw new Error("Selecione uma nota para pôr o texto.");
  }
  for (const direcao of filhos(compasso, "direction")) {
    const words = direcao.getElementsByTagName("words")[0];
    if (words && texto(words) === textoDirecao) {
      direcao.remove();
      return `“${textoDirecao}” apagado do compasso ${ref.compasso + 1}. Ctrl+Z desfaz.`;
    }
  }
  compasso.insertBefore(
    direcaoTexto(doc, textoDirecao, placement, true),
    alvo,
  );
  return `“${textoDirecao}” no compasso ${ref.compasso + 1}. Ctrl+Z desfaz.`;
}

export type SaltoFerramenta =
  | "segno"
  | "coda"
  | "dc"
  | "dc-fine"
  | "dc-coda"
  | "dc-segno-coda"
  | "ds"
  | "ds-fine"
  | "ds-coda"
  | "fine"
  | "to-coda";

const NOME_SALTO: Record<SaltoFerramenta, string> = {
  segno: "Sinal 𝄋 (segno)",
  coda: "Coda 𝄌",
  dc: "D.C.",
  "dc-fine": "D.C. al Fine",
  "dc-coda": "D.C. al Coda",
  "dc-segno-coda": "D.C. al Segno e poi la Coda",
  ds: "D.S.",
  "ds-fine": "D.S. al Fine",
  "ds-coda": "D.S. al Coda",
  fine: "Fine",
  "to-coda": "To Coda",
};

/**
 * Saltos de repetição (UFMA 1B, item 5): segno, coda, D.C./D.S.
 * (al Fine/al Coda), Fine e To Coda, gravados como direction +
 * sound do MusicXML na nota selecionada. Repetir o mesmo apaga.
 */
export function alternarSalto(
  doc: Document,
  ref: NotaRef,
  salto: SaltoFerramenta,
): string {
  const parte = partes(doc)[ref.parte];
  const compasso = parte ? compassos(parte)[ref.compasso] : null;
  const alvo = elementoNota(doc, ref);
  if (!parte || !compasso || !alvo) {
    throw new Error("Selecione uma nota para pôr o salto.");
  }
  // Cada salto é único na partitura: repetir no mesmo compasso
  // apaga; pôr em outro compasso move o que já existia (inclusive
  // o que veio de fora, sem o id deste app) em vez de duplicar —
  // dois "D.S. al Coda" ou duas codas confundiam o player.
  let compassoAnterior: number | null = null;
  for (const outraParte of partes(doc)) {
    compassos(outraParte).forEach((outroCompasso, mi) => {
      for (const direcao of filhos(outroCompasso, "direction")) {
        if (classificarSalto(direcao) !== salto) continue;
        if (outroCompasso === compasso) {
          direcao.remove();
          compassoAnterior = -1;
        } else {
          direcao.remove();
          compassoAnterior = mi;
        }
      }
    });
  }
  if (compassoAnterior === -1) {
    return `${NOME_SALTO[salto]} apagado do compasso ${ref.compasso + 1}. Ctrl+Z desfaz.`;
  }
  const direcao = doc.createElement("direction");
  direcao.setAttribute("placement", "above");
  direcao.setAttribute("id", `salto-${salto}`);
  const tipo = doc.createElement("direction-type");
  const sound = doc.createElement("sound");
  if (salto === "segno" || salto === "coda") {
    tipo.appendChild(doc.createElement(salto));
    sound.setAttribute(salto, salto);
  } else {
    const words = doc.createElement("words");
    words.setAttribute("font-style", "italic");
    words.setAttribute("font-weight", "bold");
    words.textContent = NOME_SALTO[salto];
    tipo.appendChild(words);
    // sound conforme o MusicXML: dacapo/dalsegno é a volta,
    // tocoda mora no ponto "To Coda" (o pulo para a seção Coda,
    // na segunda passagem) e fine mora no marcador Fine — não na
    // direção D.S./D.C., senão o player parava/pulava no lugar errado
    if (salto.startsWith("dc")) sound.setAttribute("dacapo", "yes");
    if (salto.startsWith("ds")) sound.setAttribute("dalsegno", "segno");
    if (salto === "fine") sound.setAttribute("fine", "yes");
    if (salto === "to-coda") sound.setAttribute("tocoda", "coda");
  }
  direcao.appendChild(tipo);
  direcao.appendChild(sound);
  compasso.insertBefore(direcao, alvo);
  return compassoAnterior !== null
    ? `${NOME_SALTO[salto]} movido do compasso ${compassoAnterior + 1} para o compasso ${ref.compasso + 1}. Ctrl+Z desfaz.`
    : `${NOME_SALTO[salto]} no compasso ${ref.compasso + 1}. O player segue o salto; Ctrl+Z desfaz.`;
}

/**
 * Linha de oitava 8va/8vb sobre o trecho selecionado (UFMA 1A,
 * item 11). Aplicar de novo no mesmo trecho apaga.
 */
export function alternarLinhaOitava(
  doc: Document,
  refs: NotaRef[],
  tipo: "8va" | "8vb",
): string {
  const ordenadas = ordenarRefs(refs);
  const primeira = ordenadas[0];
  const ultima = ordenadas.at(-1);
  if (!primeira || !ultima || ordenadas.length < 2) {
    throw new Error(
      `Linha ${tipo} cobre um trecho: selecione a primeira e a última nota (Shift+clique).`,
    );
  }
  if (primeira.parte !== ultima.parte) {
    throw new Error(`Linha ${tipo} fica dentro da mesma voz/pauta.`);
  }
  const parte = partes(doc)[primeira.parte];
  if (!parte) throw new Error("Parte não encontrada.");
  const id = `oitava-${tipo}-${primeira.compasso}-${primeira.indice}-${ultima.compasso}-${ultima.indice}`;
  let apagou = false;
  for (const compasso of compassos(parte)) {
    for (const direcao of filhos(compasso, "direction")) {
      if ((direcao.getAttribute("id") ?? "").startsWith(id)) {
        direcao.remove();
        apagou = true;
      }
    }
  }
  if (apagou) return `Linha ${tipo} apagada. Ctrl+Z desfaz.`;
  const direcaoOitava = (parada: "start" | "stop") => {
    const direcao = doc.createElement("direction");
    direcao.setAttribute("placement", tipo === "8va" ? "above" : "below");
    direcao.setAttribute("id", `${id}-${parada}`);
    const tipoEl = doc.createElement("direction-type");
    const shift = doc.createElement("octave-shift");
    shift.setAttribute("type", parada);
    if (parada === "start") {
      shift.setAttribute("size", "8");
      shift.setAttribute("number", "1");
    }
    tipoEl.appendChild(shift);
    direcao.appendChild(tipoEl);
    return direcao;
  };
  const elInicio = elementoNota(doc, primeira);
  const elFim = elementoNota(doc, ultima);
  const compInicio = compassos(parte)[primeira.compasso];
  const compFim = compassos(parte)[ultima.compasso];
  if (!elInicio || !elFim || !compInicio || !compFim) {
    throw new Error("Notas do trecho não encontradas.");
  }
  compInicio.insertBefore(direcaoOitava("start"), elInicio);
  if (elFim.nextSibling) compFim.insertBefore(direcaoOitava("stop"), elFim.nextSibling);
  else compFim.appendChild(direcaoOitava("stop"));
  return `Linha ${tipo} do compasso ${primeira.compasso + 1} ao ${ultima.compasso + 1}. Ctrl+Z desfaz.`;
}

/**
 * Troca a clave da pauta da nota selecionada a partir do compasso
 * dela (Sol, Fá, Dó na 3ª/4ª — UFMA 1A, item 6). A altura escrita
 * não muda; muda a leitura da pauta dali em diante.
 */
export function definirClave(
  doc: Document,
  ref: NotaRef,
  sinal: "G" | "F" | "C",
  linha: number,
): string {
  const parte = partes(doc)[ref.parte];
  const compasso = parte ? compassos(parte)[ref.compasso] : null;
  const alvo = elementoNota(doc, ref);
  if (!parte || !compasso || !alvo) {
    throw new Error("Selecione uma nota da pauta para trocar a clave.");
  }
  const pauta = staffDoElemento(alvo) ?? "1";
  let attr = filhos(compasso, "attributes")[0] ?? null;
  if (!attr) {
    attr = doc.createElement("attributes");
    compasso.insertBefore(attr, compasso.firstChild);
  }
  for (const clef of filhos(attr, "clef")) {
    if ((clef.getAttribute("number") ?? "1") === pauta) clef.remove();
  }
  const clef = doc.createElement("clef");
  if (pauta !== "1") clef.setAttribute("number", pauta);
  const sign = doc.createElement("sign");
  sign.textContent = sinal;
  clef.appendChild(sign);
  const line = doc.createElement("line");
  line.textContent = String(linha);
  clef.appendChild(line);
  attr.appendChild(clef);
  const nome =
    sinal === "G"
      ? "Clave de Sol 𝄞"
      : sinal === "F"
        ? "Clave de Fá 𝄢"
        : `Clave de Dó na ${linha}ª linha 𝄡`;
  return `${nome} a partir do compasso ${ref.compasso + 1} nesta pauta. Ctrl+Z desfaz.`;
}

/**
 * Dedilhado de cordas (0 = corda solta, 1–4 = dedos), acima da
 * nota. Mesmo dedo de novo apaga; outro dedo substitui.
 */
export function alternarDedilhado(
  doc: Document,
  refs: NotaRef[],
  dedo: string,
): string {
  const elementos = ordenarRefs(refs)
    .map((ref) => elementoNota(doc, ref))
    .filter((el): el is Element => el !== null && !filho(el, "rest"));
  if (elementos.length === 0) {
    throw new Error("Dedilhado só vai em nota. Selecione a nota.");
  }
  const todasTem = elementos.every(
    (el) => texto(el.getElementsByTagName("fingering")[0]) === dedo,
  );
  for (const el of elementos) {
    const notations = filho(el, "notations");
    if (notations) {
      for (const tech of filhos(notations, "technical")) {
        for (const f of filhos(tech, "fingering")) f.remove();
        if (tech.children.length === 0) tech.remove();
      }
      if (notations.children.length === 0) notations.remove();
    }
    if (!todasTem) {
      const notationsNova = notationsDaNota(doc, el);
      const tech = doc.createElement("technical");
      const fingering = doc.createElement("fingering");
      fingering.setAttribute("placement", "above");
      fingering.textContent = dedo;
      tech.appendChild(fingering);
      notationsNova.appendChild(tech);
    }
  }
  return todasTem
    ? `Dedilhado ${dedo} apagado. Ctrl+Z desfaz.`
    : `Dedilhado ${dedo}${dedo === "0" ? " (corda solta)" : ""} em ${elementos.length} nota${elementos.length > 1 ? "s" : ""}. Ctrl+Z desfaz.`;
}

/**
 * Sinal de repetição de compasso inteiro (% — UFMA 1B, item 3) na
 * pauta da nota selecionada. De novo apaga. As notas continuam
 * gravadas (o player toca o compasso como escrito).
 */
export function alternarRepeticaoCompasso(
  doc: Document,
  ref: NotaRef,
): string {
  const parte = partes(doc)[ref.parte];
  const compasso = parte ? compassos(parte)[ref.compasso] : null;
  if (!parte || !compasso) throw new Error("Compasso não encontrado.");
  if (ref.compasso === 0) {
    throw new Error(
      "Repetição de compasso (%) repete o compasso anterior — o primeiro não tem anterior.",
    );
  }
  let attr = filhos(compasso, "attributes")[0] ?? null;
  const estilo = attr ? filho(attr, "measure-style") : null;
  const repeticao = estilo ? filho(estilo, "measure-repeat") : null;
  if (repeticao) {
    repeticao.remove();
    if (estilo && estilo.children.length === 0) estilo.remove();
    return `Repetição de compasso (%) apagada do compasso ${ref.compasso + 1}. Ctrl+Z desfaz.`;
  }
  if (!attr) {
    attr = doc.createElement("attributes");
    compasso.insertBefore(attr, compasso.firstChild);
  }
  const estiloNovo = filho(attr, "measure-style") ?? doc.createElement("measure-style");
  if (!estiloNovo.parentElement) attr.appendChild(estiloNovo);
  const el = doc.createElement("measure-repeat");
  el.setAttribute("type", "start");
  el.textContent = "1";
  estiloNovo.appendChild(el);
  return `Compasso ${ref.compasso + 1} marcado para repetir o anterior (%). Ctrl+Z desfaz.`;
}

/**
 * Feixe (travessão) das figuras selecionadas: unir num feixe só ou
 * separar (bandeirolas individuais) — UFMA 1A, item 19.
 */
export function definirFeixe(
  doc: Document,
  refs: NotaRef[],
  modo: "unir" | "separar",
): string {
  const elementos = ordenarRefs(refs)
    .map((ref) => elementoNota(doc, ref))
    .filter((el): el is Element => el !== null && !filho(el, "rest"));
  if (elementos.length < 2) {
    throw new Error("Selecione pelo menos 2 figuras para o feixe (Shift+clique).");
  }
  for (const el of elementos) {
    for (const beam of filhos(el, "beam")) beam.remove();
  }
  if (modo === "unir") {
    elementos.forEach((el, i) => {
      const beam = doc.createElement("beam");
      beam.setAttribute("number", "1");
      beam.textContent =
        i === 0 ? "begin" : i === elementos.length - 1 ? "end" : "continue";
      el.appendChild(beam);
    });
    return `Feixe unindo ${elementos.length} figuras. Ctrl+Z desfaz.`;
  }
  return `Feixe separado em ${elementos.length} figuras (bandeirolas). Ctrl+Z desfaz.`;
}

/** Direção da haste da nota selecionada (para cima/para baixo). */
export function definirHaste(
  doc: Document,
  refs: NotaRef[],
  direcao: "up" | "down",
): string {
  const elementos = ordenarRefs(refs)
    .map((ref) => elementoNota(doc, ref))
    .filter((el): el is Element => el !== null && !filho(el, "rest"));
  if (elementos.length === 0) {
    throw new Error("Haste só em nota. Selecione a nota.");
  }
  for (const el of elementos) {
    let stem = filho(el, "stem");
    if (!stem) {
      stem = doc.createElement("stem");
      el.appendChild(stem);
    }
    stem.textContent = direcao;
  }
  return `Haste para ${direcao === "up" ? "cima" : "baixo"} em ${elementos.length} nota${elementos.length > 1 ? "s" : ""}. Ctrl+Z desfaz.`;
}

/**
 * Reescreve a nota pelo enarmônico (mesmo som, outra grafia:
 * Dó♯ ↔ Ré♭ — UFMA 1A, item 28). Aplicar de novo volta.
 */
export function reescreverEnarmonico(
  doc: Document,
  ref: NotaRef,
  atual: NotaInfo,
  fifths: number,
): string {
  const nota = elementoNota(doc, ref);
  if (!nota || atual.pausa) {
    throw new Error("Enarmônico só em nota. Selecione a nota.");
  }
  const idx = ORDEM_PASSOS.indexOf(atual.passo);
  const candidatos: [string, number, number][] = [
    // passo seguinte, dois semitons a menos de alteração
    [
      ORDEM_PASSOS[(idx + 1) % 7] ?? "C",
      atual.alteracao - (SEMITOM_PASSO[ORDEM_PASSOS[(idx + 1) % 7] ?? "C"]! - (SEMITOM_PASSO[atual.passo] ?? 0) + (idx === 6 ? 12 : 0)),
      atual.oitava + (idx === 6 ? 1 : 0),
    ],
    // passo anterior, dois semitons a mais
    [
      ORDEM_PASSOS[(idx + 6) % 7] ?? "C",
      atual.alteracao + ((SEMITOM_PASSO[atual.passo] ?? 0) - SEMITOM_PASSO[ORDEM_PASSOS[(idx + 6) % 7] ?? "C"]! + (idx === 0 ? 12 : 0)),
      atual.oitava - (idx === 0 ? 1 : 0),
    ],
  ];
  const alvo = candidatos
    .filter(([, alteracao]) => alteracao >= -2 && alteracao <= 2)
    .sort((a, b) => Math.abs(a[1]) - Math.abs(b[1]))[0];
  if (!alvo) {
    throw new Error("Esta nota não tem enarmônico simples (dentro de dobrado bemol/sustenido).");
  }
  const [passo, alteracao, oitava] = alvo;
  aplicarAltura(doc, nota, passo, alteracao, oitava, fifths);
  if (!filho(nota, "accidental") && alteracao !== alteracaoDaArmadura(fifths, passo)) {
    const acc = doc.createElement("accidental");
    acc.textContent = NOME_ACIDENTE[alteracao] ?? "natural";
    nota.appendChild(acc);
  }
  return `${nomeNota(atual.passo, atual.alteracao, atual.oitava)} reescrito como ${nomeNota(passo, alteracao, oitava)} (enarmônico, mesmo som). Ctrl+Z desfaz.`;
}

/**
 * Agrupa os valores selecionados numa figura só (ex.: duas semínimas
 * da mesma altura viram uma mínima), quando a soma é uma figura
 * válida com até 2 pontos. A soma do compasso não muda.
 */
export function agruparValores(
  doc: Document,
  refs: NotaRef[],
): { mensagem: string; ref: NotaRef } {
  const info = informacoes(doc);
  const notas = notasDaSelecao(info, refs);
  exigirMesmoCompassoConsecutivas(notas, "agrupar os valores");
  const primeira = notas[0];
  if (!primeira) throw new Error("Selecione pelo menos 2 notas para agrupar.");
  if (notas.some((n) => n.quialtera)) {
    throw new Error(
      "A seleção tem nota de quiáltera (tercina etc.). Agrupar valores vale para figuras comuns, fora de quiáltera.",
    );
  }
  const todasPausas = notas.every((n) => n.pausa);
  if (!todasPausas) {
    if (notas.some((n) => n.pausa)) {
      throw new Error(
        "A seleção mistura nota e pausa. Para agrupar, selecione só notas da mesma altura ou só pausas.",
      );
    }
    const altura = (n: NotaInfo) => midiDaNota(n.passo, n.alteracao, n.oitava);
    if (notas.some((n) => altura(n) !== altura(primeira))) {
      throw new Error(
        "Agrupar valores junta figuras da mesma altura numa figura maior. A seleção tem alturas diferentes — para manter alturas diferentes, use a tercina/quiáltera.",
      );
    }
  }
  const somaTempos = notas.reduce((acc, n) => acc + n.duracao / n.divisions, 0);
  let figuraAlvo: { valor: string; nome: string; pontos: number } | null = null;
  for (const figura of FIGURAS) {
    for (const pontos of [0, 1, 2]) {
      const fator = pontos === 1 ? 1.5 : pontos === 2 ? 1.75 : 1;
      if (Math.abs(figura.tempos * fator - somaTempos) < 0.001) {
        figuraAlvo = { valor: figura.valor, nome: figura.nome, pontos };
      }
    }
  }
  if (!figuraAlvo) {
    throw new Error(
      `A soma das figuras selecionadas é ${formatarTempos(somaTempos)} tempos, que não forma uma figura válida (semibreve, mínima, semínima, colcheia… com até 2 pontos). Nada foi alterado.`,
    );
  }
  const elPrimeira = elementoNota(doc, primeira.ref);
  if (!elPrimeira) throw new Error("Nota não encontrada na partitura.");
  // fermata de qualquer membro fica na figura agrupada
  const temFermata = notas.some((n) => n.fermata);
  const ultima = notas[notas.length - 1];
  const ligaduraSaindo = ultima?.ligadaInicio ?? false;
  editarFigura(doc, primeira.ref, figuraAlvo.valor, figuraAlvo.pontos, primeira);
  // duração exata da soma (editarFigura arredonda pela figura; a soma
  // já é a figura, mas garante o valor em divisions do compasso)
  const dur = filho(elPrimeira, "duration");
  if (dur) dur.textContent = String(Math.round(somaTempos * primeira.divisions));
  for (const beam of filhos(elPrimeira, "beam")) beam.remove();
  // ligaduras internas somem; a que sai da última passa para a agrupada
  for (const tie of filhos(elPrimeira, "tie")) {
    if (tie.getAttribute("type") === "start") tie.remove();
  }
  const notations = filho(elPrimeira, "notations");
  if (notations) {
    for (const tied of Array.from(notations.children)) {
      if (tied.tagName === "tied" && tied.getAttribute("type") === "start") {
        tied.remove();
      }
    }
  }
  if (ligaduraSaindo && !todasPausas) definirLigadura(doc, elPrimeira, "start");
  if (temFermata && !primeira.fermata) {
    const notationsFermata = notationsDaNota(doc, elPrimeira);
    notationsFermata.appendChild(doc.createElement("fermata"));
  }
  // remove as demais figuras, da última para a primeira
  for (let i = notas.length - 1; i >= 1; i--) {
    const nota = notas[i];
    if (nota) elementoNota(doc, nota.ref)?.remove();
  }
  const rotulo = todasPausas
    ? `pausa de ${figuraAlvo.nome.toLowerCase()}`
    : `${figuraAlvo.nome.toLowerCase()} de ${nomeNota(primeira.passo, primeira.alteracao, primeira.oitava)}`;
  return {
    mensagem: `${notas.length} figuras agrupadas numa ${rotulo}${figuraAlvo.pontos > 0 ? ` com ${figuraAlvo.pontos} ponto${figuraAlvo.pontos > 1 ? "s" : ""}` : ""}, no compasso ${primeira.ref.compasso + 1}. A soma do compasso não mudou.`,
    ref: primeira.ref,
  };
}

// ---------- barras: dupla, final, ritornelo e casas ----------
//
// Modelo: cada divisa entre compassos (0 = início da peça, i = entre o
// compasso i-1 e o i, N = fim) pode ter uma barra. No MusicXML ela mora
// em <barline>: o ritornelo frontal |: é location="left" no compasso
// seguinte (heavy-light + repeat forward, pontos à direita da barra);
// o traseiro :| é location="right" no compasso anterior (light-heavy +
// repeat backward, pontos à esquerda); dupla é light-light (duas linhas
// finas) e final é light-heavy (fina + grossa), ambas à direita. As
// casas de 1ª/2ª/3ª vez são <ending> sobre os compassos. O atributo
// times do repeat backward é o total de passagens pelo trecho (times=2
// toca 2 vezes = repete 1 vez; nas casas 1.2./3. do Hinário 5, times=3,
// uma passagem por estrofe). Também aceitamos a saída do motor OMR:
// repeat sem bar-style e sem times, casa com número sequencial — sem
// times, o total é inferido da maior casa (ou 2, o padrão).

export type TipoBarra =
  | "simples"
  | "dupla"
  | "final"
  | "ritornelo-inicial"
  | "ritornelo-final"
  | "inicial-e-final"
  | "remover";

export const ROTULO_BARRA: Record<TipoBarra, string> = {
  simples: "Simples",
  dupla: "Dupla (transicional)",
  final: "Final (fina + grossa)",
  "ritornelo-inicial": "Ritornelo inicial |:",
  "ritornelo-final": "Ritornelo final :|",
  "inicial-e-final": "Inicial + final :|:",
  remover: "Remover barra",
};

export interface BarraInfo {
  /** 0 = início, i = entre os compassos i-1 e i, N = fim da peça */
  divisa: number;
  tipo: Exclude<TipoBarra, "remover">;
  /** total de passagens do ritornelo final (times), se houver */
  vezes: number | null;
}

export interface CasaInfo {
  /** primeiro compasso da casa (0-based) */
  compasso: number;
  /** último compasso da casa (0-based, inclusive) */
  fim: number;
  /** número como gravado no MusicXML, ex.: "1,2" ou "3" */
  numero: string;
  numeros: number[];
  /** texto impresso da casa, ex.: "1.2." */
  texto: string;
}

export interface BarrasInfo {
  totalCompassos: number;
  /** só as divisas com barra especial (dupla, final ou ritornelo) */
  barras: BarraInfo[];
  casas: CasaInfo[];
  temRepeticoes: boolean;
}

interface BarraBruta {
  estiloDireita: string | null;
  estiloEsquerda: string | null;
  inicial: boolean;
  traseiro: boolean;
  vezes: number | null;
}

function numerosDaCasa(numero: string, textoCasa: string): number[] {
  const fonte = /\d/.test(numero) ? numero : textoCasa;
  return [...fonte.matchAll(/\d+/g)].map((m) => Number(m[0]));
}

/** Lê barras e casas de todas as vozes (a primeira que declara vale). */
export function barrasDaPartitura(doc: Document): BarrasInfo {
  const listaPartes = partes(doc);
  const totalCompassos = Math.max(
    0,
    ...listaPartes.map((p) => compassos(p).length),
  );
  const brutas = new Map<number, BarraBruta>();
  const bruta = (divisa: number): BarraBruta => {
    let b = brutas.get(divisa);
    if (!b) {
      b = {
        estiloDireita: null,
        estiloEsquerda: null,
        inicial: false,
        traseiro: false,
        vezes: null,
      };
      brutas.set(divisa, b);
    }
    return b;
  };
  const casasPorInicio = new Map<number, CasaInfo>();

  for (const parte of listaPartes) {
    compassos(parte).forEach((compasso, mi) => {
      for (const barra of filhos(compasso, "barline")) {
        const location = barra.getAttribute("location") ?? "right";
        const estilo = texto(filho(barra, "bar-style")) || null;
        const repeat = filho(barra, "repeat");
        const direcao = repeat?.getAttribute("direction");
        const ending = filho(barra, "ending");
        if (location === "left") {
          const b = bruta(mi);
          if (estilo) b.estiloEsquerda = estilo;
          if (direcao === "forward") b.inicial = true;
          if (ending?.getAttribute("type") === "start" && !casasPorInicio.has(mi)) {
            const numero = ending.getAttribute("number") ?? "";
            const textoCasa = texto(ending);
            casasPorInicio.set(mi, {
              compasso: mi,
              fim: mi,
              numero,
              numeros: numerosDaCasa(numero, textoCasa),
              texto: textoCasa || `${numero.replace(/,/g, ".")}.`,
            });
          }
        } else {
          const b = bruta(mi + 1);
          if (estilo) b.estiloDireita = estilo;
          if (direcao === "backward") {
            b.traseiro = true;
            const times = Number(repeat?.getAttribute("times"));
            if (times > 0) b.vezes = Math.max(b.vezes ?? 0, Math.round(times));
          }
          if (ending && ending.getAttribute("type") !== "start") {
            // fecha a casa aberta mais recente ainda sem fim definido
            const abertas = [...casasPorInicio.values()]
              .filter((c) => c.compasso <= mi && c.fim === c.compasso)
              .sort((a, b2) => b2.compasso - a.compasso);
            const casa = abertas[0];
            if (casa) casa.fim = mi;
          }
        }
      }
    });
  }

  const casas = [...casasPorInicio.values()].sort(
    (a, b) => a.compasso - b.compasso,
  );
  const barras: BarraInfo[] = [];
  for (const [divisa, b] of [...brutas.entries()].sort((a, b2) => a[0] - b2[0])) {
    let tipo: BarraInfo["tipo"] = "simples";
    if (b.inicial && b.traseiro) tipo = "inicial-e-final";
    else if (b.inicial) tipo = "ritornelo-inicial";
    else if (b.traseiro) tipo = "ritornelo-final";
    else if (b.estiloDireita === "light-light") tipo = "dupla";
    else if (b.estiloDireita === "light-heavy") tipo = "final";
    else if (b.estiloEsquerda === "light-light") tipo = "dupla";
    else if (b.estiloEsquerda === "heavy-light") tipo = "dupla";
    if (tipo !== "simples") {
      barras.push({ divisa, tipo, vezes: b.traseiro ? b.vezes : null });
    }
  }
  return {
    totalCompassos,
    barras,
    casas,
    temRepeticoes:
      casas.length > 0 ||
      barras.some(
        (b) =>
          b.tipo === "ritornelo-inicial" ||
          b.tipo === "ritornelo-final" ||
          b.tipo === "inicial-e-final",
      ),
  };
}

export function rotuloDivisa(divisa: number, totalCompassos: number): string {
  if (divisa <= 0) return "início da peça";
  if (divisa >= totalCompassos) return "fim da peça";
  return `entre os compassos ${divisa} e ${divisa + 1}`;
}

/** Descrição curta das barras/casas para a tela e para os avisos. */
export function resumoBarras(info: BarrasInfo): string[] {
  const itens: string[] = [];
  for (const barra of info.barras) {
    const onde = rotuloDivisa(barra.divisa, info.totalCompassos);
    if (barra.tipo === "ritornelo-final" || barra.tipo === "inicial-e-final") {
      const vezes = barra.vezes ?? 2;
      itens.push(
        `${ROTULO_BARRA[barra.tipo]} ${onde} (toca o trecho ${vezes} vezes)`,
      );
    } else {
      itens.push(`${ROTULO_BARRA[barra.tipo]} ${onde}`);
    }
  }
  for (const casa of info.casas) {
    itens.push(
      `casa ${casa.texto} no compasso ${casa.compasso + 1}${
        casa.fim > casa.compasso ? `–${casa.fim + 1}` : ""
      }`,
    );
  }
  return itens;
}

function elementoBarline(
  doc: Document,
  compasso: Element,
  location: "left" | "right",
  criar: boolean,
): Element | null {
  const existente = filhos(compasso, "barline").find(
    (b) => (b.getAttribute("location") ?? "right") === location,
  );
  if (existente || !criar) return existente ?? null;
  const barra = doc.createElement("barline");
  barra.setAttribute("location", location);
  if (location === "left") compasso.insertBefore(barra, compasso.firstChild);
  else compasso.appendChild(barra);
  return barra;
}

/**
 * Reescreve uma <barline> mantendo a <ending> que já estiver nela.
 * Ordem dos filhos conforme o MusicXML: bar-style, ending, repeat.
 */
function definirBarline(
  doc: Document,
  compasso: Element,
  location: "left" | "right",
  estilo: string | null,
  repeat: { direcao: "forward" | "backward"; vezes?: number } | null,
) {
  const barra = elementoBarline(doc, compasso, location, estilo !== null || repeat !== null);
  if (!barra) return;
  const ending = filho(barra, "ending");
  barra.textContent = "";
  if (estilo) {
    const el = doc.createElement("bar-style");
    el.textContent = estilo;
    barra.appendChild(el);
  }
  if (ending) barra.appendChild(ending);
  if (repeat) {
    const el = doc.createElement("repeat");
    el.setAttribute("direction", repeat.direcao);
    if (repeat.direcao === "backward" && repeat.vezes) {
      el.setAttribute("times", String(repeat.vezes));
    }
    barra.appendChild(el);
  }
  if (barra.children.length === 0) barra.remove();
}

/**
 * Aplica uma barra numa divisa, em todas as vozes. `vezesTotal` é o
 * total de passagens do ritornelo final (2 = repete 1 vez). Lança Error
 * com a explicação, sem alterar nada, quando a barra não cabe na divisa.
 */
export function aplicarBarra(
  doc: Document,
  divisa: number,
  tipo: TipoBarra,
  vezesTotal = 2,
): string {
  const info = barrasDaPartitura(doc);
  const total = info.totalCompassos;
  if (total === 0) throw new Error("A partitura não tem compassos.");
  if (divisa < 0 || divisa > total) {
    throw new Error("Escolha uma divisa entre o início e o fim da peça.");
  }
  const temInicial = tipo === "ritornelo-inicial" || tipo === "inicial-e-final";
  const temTraseiro = tipo === "ritornelo-final" || tipo === "inicial-e-final";
  if (temInicial && divisa >= total) {
    throw new Error(
      "Ritornelo inicial |: marca onde a repetição recomeça, então ele fica antes de um compasso — não no fim da peça. Escolha uma divisa anterior.",
    );
  }
  if ((temTraseiro || tipo === "dupla" || tipo === "final") && divisa === 0) {
    throw new Error(
      tipo === "dupla" || tipo === "final"
        ? "Barra dupla/final fecha um trecho, então ela fica depois de um compasso — não no início da peça."
        : "Ritornelo final :| faz voltar, então ele fica depois de um compasso — não no início da peça.",
    );
  }
  const vezes = Math.min(16, Math.max(2, Math.round(vezesTotal) || 2));
  for (const parte of partes(doc)) {
    const lista = compassos(parte);
    if (divisa >= 1) {
      const compasso = lista[divisa - 1];
      if (compasso) {
        if (tipo === "dupla") definirBarline(doc, compasso, "right", "light-light", null);
        else if (tipo === "final") definirBarline(doc, compasso, "right", "light-heavy", null);
        else if (temTraseiro) {
          definirBarline(doc, compasso, "right", "light-heavy", {
            direcao: "backward",
            vezes,
          });
        } else definirBarline(doc, compasso, "right", null, null);
      }
    }
    if (divisa < lista.length) {
      const compasso = lista[divisa];
      if (compasso) {
        if (temInicial) {
          definirBarline(doc, compasso, "left", "heavy-light", {
            direcao: "forward",
          });
        } else {
          definirBarline(doc, compasso, "left", null, null);
        }
      }
    }
  }
  const onde = rotuloDivisa(divisa, total);
  if (tipo === "remover" || tipo === "simples") {
    return `Barra ${tipo === "remover" ? "removida" : "simples"} ${onde}. Ctrl+Z desfaz.`;
  }
  if (temTraseiro) {
    return `${ROTULO_BARRA[tipo]} ${onde}: o trecho toca ${vezes} vezes (repete ${vezes - 1} ${vezes - 1 === 1 ? "vez" : "vezes"}), voltando ao ritornelo inicial |: mais próximo — ou ao início da peça, se não houver. Ctrl+Z desfaz.`;
  }
  if (temInicial) {
    return `Ritornelo inicial |: ${onde}: é daqui que a repetição recomeça quando o player encontra o :|. Ctrl+Z desfaz.`;
  }
  return `Barra ${ROTULO_BARRA[tipo].toLowerCase()} ${onde}. Ctrl+Z desfaz.`;
}

/**
 * Marca (ou remove, com numero null) a casa de vez sobre um compasso,
 * em todas as vozes. `numero` como no MusicXML: "1", "2", "3", "1,2".
 */
export function aplicarCasa(
  doc: Document,
  compasso: number,
  numero: string | null,
  comprimento = 1,
): string {
  const info = barrasDaPartitura(doc);
  const total = info.totalCompassos;
  if (compasso < 0 || compasso >= total) {
    throw new Error("Escolha um compasso da peça para a casa.");
  }
  const fim = Math.min(total - 1, compasso + Math.max(1, comprimento) - 1);
  for (const parte of partes(doc)) {
    const lista = compassos(parte);
    // remove a casa que começa neste compasso (start + stop dela)
    const alvo = lista[compasso];
    if (alvo) {
      const esquerda = elementoBarline(doc, alvo, "left", false);
      const ending = esquerda ? filho(esquerda, "ending") : null;
      if (ending?.getAttribute("type") === "start") {
        ending.remove();
        if (esquerda && esquerda.children.length === 0) esquerda.remove();
        for (let mi = compasso; mi < lista.length; mi++) {
          const c = lista[mi];
          if (!c) break;
          const direita = elementoBarline(doc, c, "right", false);
          const fecha = direita ? filho(direita, "ending") : null;
          if (fecha && fecha.getAttribute("type") !== "start") {
            fecha.remove();
            if (direita && direita.children.length === 0) direita.remove();
            break;
          }
          if (mi > compasso) {
            const prox = elementoBarline(doc, c, "left", false);
            if (prox && filho(prox, "ending")?.getAttribute("type") === "start") break;
          }
        }
      }
    }
    if (numero && alvo) {
      const textoCasa = `${numero.replace(/,/g, ".")}.`;
      const esquerda = elementoBarline(doc, alvo, "left", true);
      if (esquerda) {
        const ending = doc.createElement("ending");
        ending.setAttribute("number", numero);
        ending.setAttribute("type", "start");
        ending.textContent = textoCasa;
        const repeat = filho(esquerda, "repeat");
        if (repeat) esquerda.insertBefore(ending, repeat);
        else esquerda.appendChild(ending);
      }
      const ultimo = lista[fim];
      if (ultimo) {
        const direita = elementoBarline(doc, ultimo, "right", true);
        if (direita) {
          const ending = doc.createElement("ending");
          ending.setAttribute("number", numero);
          // casa que inclui a 1ª vez fecha com gancho (stop); as
          // seguintes ficam abertas (discontinue), como no impresso
          ending.setAttribute(
            "type",
            numerosDaCasa(numero, "").includes(1) ? "stop" : "discontinue",
          );
          const repeat = filho(direita, "repeat");
          if (repeat) direita.insertBefore(ending, repeat);
          else direita.appendChild(ending);
        }
      }
    }
  }
  if (!numero) {
    return `Casa removida do compasso ${compasso + 1}. Ctrl+Z desfaz.`;
  }
  return `Casa ${numero.replace(/,/g, ".")}. marcada no compasso ${compasso + 1}${fim > compasso ? `–${fim + 1}` : ""}: ela só toca na(s) passagem(ns) ${numero.replace(/,/g, " e ")} do ritornelo. Ctrl+Z desfaz.`;
}

/**
 * Copia só as barras e casas de outra partitura (ex.: o original da
 * biblioteca) para esta, compasso a compasso, sem tocar nas notas.
 * Exige o mesmo número de compassos em cada voz.
 */
export function aplicarBarrasDeOutra(doc: Document, outroXml: string): string {
  const outro = analisar(outroXml);
  const partesDoc = partes(doc);
  const partesOutro = partes(outro);
  if (partesDoc.length !== partesOutro.length) {
    throw new Error(
      "A outra partitura tem um número de vozes diferente; não copiei as barras.",
    );
  }
  for (let pi = 0; pi < partesDoc.length; pi++) {
    const a = partesDoc[pi];
    const b = partesOutro[pi];
    if (!a || !b || compassos(a).length !== compassos(b).length) {
      throw new Error(
        "A outra partitura tem um número de compassos diferente; não copiei as barras.",
      );
    }
  }
  let copiadas = 0;
  partesDoc.forEach((parte, pi) => {
    const outra = partesOutro[pi];
    if (!outra) return;
    compassos(parte).forEach((compasso, mi) => {
      for (const barra of filhos(compasso, "barline")) barra.remove();
      const origem = compassos(outra)[mi];
      if (!origem) return;
      for (const barra of filhos(origem, "barline")) {
        compasso.appendChild(doc.importNode(barra, true));
        copiadas++;
      }
    });
  });
  return `Barras e casas copiadas da outra partitura (${copiadas} marcações), sem tocar nas suas notas. Ctrl+Z desfaz.`;
}

export interface CompassoTocado {
  compasso: number;
  /** esta entrada veio de um salto do ritornelo final (volta) */
  salto: boolean;
}

/**
 * Ordem dos compassos na execução, respeitando ritornelos, casas e
 * saltos (segno/coda/To Coda/D.S./D.C. al Coda/Fine): ao chegar no
 * :| volta ao |: correspondente (ou ao início, ou ao fim da
 * repetição anterior), repete o total de vezes definido e depois
 * segue; na última passagem pula a casa 1 (ou 1,2) e toca a casa 2
 * (ou 3). No D.S./D.C. volta ao segno/início uma vez; na volta, o
 * "To Coda" pula para a seção Coda e o Fine encerra — na primeira
 * passagem os dois são ignorados, como na leitura da folha (ex.:
 * Marcha Imperial: …casa 2 com D.S. al Coda, volta ao segno, toca
 * até o To Coda e pula para a CODA). Repetição já cumprida não se
 * repete de novo na volta do D.S./D.C. Sem respeitar, é a ordem
 * escrita, compasso a compasso.
 */
export function ordemDeExecucao(
  doc: Document,
  respeitarRepeticoes = true,
): CompassoTocado[] {
  const info = barrasDaPartitura(doc);
  const total = info.totalCompassos;
  const sequencial = Array.from({ length: total }, (_, i) => ({
    compasso: i,
    salto: false,
  }));
  // saltos únicos por tipo+compasso (direção repetida em cada voz
  // da mesma pauta conta uma vez só)
  const saltos: SaltoInfo[] = [];
  for (const saltoInfo of informacoes(doc).saltos) {
    if (
      !saltos.some(
        (outro) =>
          outro.tipo === saltoInfo.tipo &&
          outro.compasso === saltoInfo.compasso,
      )
    ) {
      saltos.push(saltoInfo);
    }
  }
  if (
    !respeitarRepeticoes ||
    total === 0 ||
    (!info.temRepeticoes && saltos.length === 0)
  ) {
    return sequencial;
  }
  const compassoDoSalto = (tipo: SaltoFerramenta) =>
    saltos.find((saltoInfo) => saltoInfo.tipo === tipo);
  const segno = compassoDoSalto("segno");
  const coda = compassoDoSalto("coda");
  const toCoda = compassoDoSalto("to-coda");
  const fine = compassoDoSalto("fine");
  const volta = saltos.find((saltoInfo) =>
    ["dc", "dc-fine", "dc-coda", "dc-segno-coda", "ds", "ds-fine", "ds-coda"].includes(
      saltoInfo.tipo,
    ),
  );
  const modoVolta: "fine" | "coda" | "segno-coda" | null = !volta
    ? null
    : volta.tipo === "dc-segno-coda"
      ? "segno-coda"
      : volta.tipo.endsWith("coda")
        ? "coda"
        : volta.tipo.endsWith("fine")
          ? "fine"
          : null;
  const iniciais = new Set(
    info.barras
      .filter((b) => b.tipo === "ritornelo-inicial" || b.tipo === "inicial-e-final")
      .map((b) => b.divisa)
      .filter((d) => d < total),
  );
  const traseiros = new Map<number, number>(); // divisa -> total de passagens
  for (const b of info.barras) {
    if (b.tipo === "ritornelo-final" || b.tipo === "inicial-e-final") {
      traseiros.set(b.divisa, Math.min(32, Math.max(2, b.vezes ?? 2)));
    }
  }
  // grupos de casas consecutivas e o ritornelo que as governa
  const casaPorInicio = new Map(info.casas.map((c) => [c.compasso, c]));
  const grupoDaCasa = new Map<number, { maiorNumero: number; divisaTraseiro: number | null }>();
  for (let i = 0; i < info.casas.length; i++) {
    const primeira = info.casas[i];
    if (!primeira) continue;
    const grupo = [primeira];
    while (
      i + 1 < info.casas.length &&
      info.casas[i + 1] &&
      info.casas[i + 1]!.compasso === grupo[grupo.length - 1]!.fim + 1
    ) {
      i++;
      grupo.push(info.casas[i]!);
    }
    const maiorNumero = Math.max(...grupo.flatMap((c) => c.numeros), 1);
    let divisaTraseiro: number | null = null;
    for (const divisa of traseiros.keys()) {
      if (divisa > primeira.compasso && divisa <= grupo[grupo.length - 1]!.fim + 1) {
        divisaTraseiro = divisa;
        break;
      }
    }
    // sem times no :| (ex.: saída do motor), o total é a maior casa
    if (divisaTraseiro !== null) {
      const barra = info.barras.find((b) => b.divisa === divisaTraseiro);
      if (barra && barra.vezes === null) {
        traseiros.set(divisaTraseiro, Math.max(2, maiorNumero));
      }
    }
    for (const casa of grupo) {
      grupoDaCasa.set(casa.compasso, { maiorNumero, divisaTraseiro });
    }
  }

  const ordem: CompassoTocado[] = [];
  const voltasTomadas = new Map<number, number>();
  const repeticoesCumpridas = new Set<number>();
  let voltaTomada = false;
  let pulouParaCoda = false;
  const pilhaInicios: number[] = [0];
  let i = 0;
  let salto = false;
  let guarda = 0;
  const limite = Math.max(1000, total * 40);
  while (i < total && guarda++ < limite) {
    // pulo para a Coda antes de tocar o compasso: "To Coda" no
    // começo do compasso, ou o segno no D.C. al Segno e poi la Coda
    if (voltaTomada && !pulouParaCoda && coda) {
      const puloToCoda =
        modoVolta === "coda" &&
        toCoda !== undefined &&
        i === toCoda.compasso &&
        toCoda.posicao <= 0.01;
      const puloSegno =
        modoVolta === "segno-coda" &&
        segno !== undefined &&
        i === segno.compasso;
      if (puloToCoda || puloSegno) {
        pulouParaCoda = true;
        i = coda.compasso;
        salto = true;
        continue;
      }
    }
    if (iniciais.has(i) && pilhaInicios[pilhaInicios.length - 1] !== i) {
      pilhaInicios.push(i);
    }
    const casa = casaPorInicio.get(i);
    if (casa) {
      const grupo = grupoDaCasa.get(i);
      const tomadas = grupo?.divisaTraseiro
        ? (voltasTomadas.get(grupo.divisaTraseiro) ?? 0)
        : 0;
      // na volta do D.S./D.C., casa de repetição já cumprida toca
      // direto a última casa, sem repetir o trecho
      const passagem =
        voltaTomada &&
        grupo?.divisaTraseiro !== null &&
        grupo?.divisaTraseiro !== undefined &&
        repeticoesCumpridas.has(grupo.divisaTraseiro)
          ? (grupo?.maiorNumero ?? tomadas + 1)
          : tomadas + 1;
      if (casa.numeros.length > 0 && !casa.numeros.includes(passagem)) {
        // nesta passagem a casa não toca: pula para depois dela
        i = casa.fim + 1;
        salto = false;
        continue;
      }
    }
    ordem.push({ compasso: i, salto });
    salto = false;
    const divisa = i + 1;
    const vezes = traseiros.get(divisa);
    if (
      vezes !== undefined &&
      !(voltaTomada && repeticoesCumpridas.has(divisa))
    ) {
      const tomadas = voltasTomadas.get(divisa) ?? 0;
      if (tomadas < vezes - 1) {
        voltasTomadas.set(divisa, tomadas + 1);
        i = pilhaInicios[pilhaInicios.length - 1] ?? 0;
        salto = true;
        continue;
      }
      // repetição cumprida: a próxima, sem |: próprio, começa daqui;
      // se havia uma repetição externa aberta, volta a valer ela
      voltasTomadas.delete(divisa);
      repeticoesCumpridas.add(divisa);
      if (pilhaInicios.length > 1) pilhaInicios.pop();
      else pilhaInicios[0] = divisa;
    }
    // "To Coda" no meio/fim do compasso: toca o compasso e pula
    if (
      voltaTomada &&
      !pulouParaCoda &&
      modoVolta === "coda" &&
      toCoda &&
      coda &&
      i === toCoda.compasso &&
      toCoda.posicao > 0.01
    ) {
      pulouParaCoda = true;
      i = coda.compasso;
      salto = true;
      continue;
    }
    // Fine encerra na volta do D.S./D.C. al Fine
    if (voltaTomada && modoVolta === "fine" && fine && i === fine.compasso) {
      break;
    }
    // D.S./D.C.: volta uma vez, ao segno ou ao início
    if (volta && !voltaTomada && i === volta.compasso) {
      voltaTomada = true;
      i = volta.tipo.startsWith("ds") ? (segno?.compasso ?? 0) : 0;
      salto = true;
      continue;
    }
    i++;
  }
  return ordem.length > 0 ? ordem : sequencial;
}

// ---------- MIDI ----------

const VELOCIDADE: Record<string, number> = {
  ppp: 35,
  pp: 45,
  p: 58,
  mp: 72,
  mf: 86,
  f: 100,
  ff: 112,
  fff: 122,
  sfz: 115,
  fp: 95,
};

function vlq(valor: number): number[] {
  const bytes = [valor & 0x7f];
  let v = valor >> 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

interface EventoMidi {
  tick: number;
  ordem: number;
  bytes: number[];
}

/**
 * MIDI da partitura. Com `respeitarRepeticoes` (o padrão, e o mesmo
 * liga/desliga do player), o arquivo toca a forma repetida: os trechos
 * de ritornelo vêm repetidos no arquivo, com as casas certas em cada
 * passagem. Desligado, toca reto, como escrito. A fermata não entra no
 * MIDI (vale o valor escrito); no player ela segura +3 tempos.
 */
export function gerarMidi(doc: Document, respeitarRepeticoes = true): Uint8Array {
  const TPQ = 480;
  const reproducao = eventosDeReproducao(doc, {
    respeitarRepeticoes,
    fermata: false,
  });
  const bpm = reproducao.bpm ?? 100;
  const programas = Array.from(doc.getElementsByTagName("score-part")).map(
    (sp) => {
      const prog = sp.getElementsByTagName("midi-program")[0];
      return Math.min(127, Math.max(0, (Number(texto(prog)) || 1) - 1));
    },
  );
  const totalPartes = Math.max(
    programas.length,
    reproducao.eventos.reduce((max, e) => Math.max(max, e.parte + 1), 0),
    1,
  );

  const trilhas: number[][] = [];
  const micros = Math.round(60_000_000 / bpm);
  trilhas.push([
    0x00, 0xff, 0x51, 0x03,
    (micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff,
    0x00, 0xff, 0x2f, 0x00,
  ]);

  for (let pi = 0; pi < totalPartes; pi++) {
    const canal = pi % 16;
    const eventos: EventoMidi[] = [];
    let ordem = 0;
    eventos.push({
      tick: 0,
      ordem: ordem++,
      bytes: [0xc0 | canal, programas[pi] ?? 0],
    });
    for (const evento of reproducao.eventos) {
      if (evento.parte !== pi || evento.midi === null || evento.duracaoAudio <= 0) {
        continue;
      }
      const inicio = Math.round(evento.inicio * TPQ);
      const fim = Math.max(
        inicio + 1,
        Math.round((evento.inicio + evento.duracaoAudio) * TPQ),
      );
      const velocidade = Math.min(
        127,
        Math.max(1, Math.round(evento.velocidade * 127)),
      );
      eventos.push({
        tick: inicio,
        ordem: ordem++,
        bytes: [0x90 | canal, evento.midi, velocidade],
      });
      eventos.push({
        tick: fim,
        ordem: ordem++,
        bytes: [0x80 | canal, evento.midi, 0],
      });
    }
    eventos.sort((a, b) => a.tick - b.tick || a.ordem - b.ordem);
    const bytes: number[] = [];
    let ultimo = 0;
    for (const ev of eventos) {
      bytes.push(...vlq(Math.max(0, ev.tick - ultimo)), ...ev.bytes);
      ultimo = Math.max(ultimo, ev.tick);
    }
    bytes.push(0x00, 0xff, 0x2f, 0x00);
    trilhas.push(bytes);
  }

  const cabecalho = [
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
    0x00, 0x01,
    (trilhas.length >> 8) & 0xff, trilhas.length & 0xff,
    (TPQ >> 8) & 0xff, TPQ & 0xff,
  ];
  const corpo: number[] = [];
  for (const trilha of trilhas) {
    corpo.push(
      0x4d, 0x54, 0x72, 0x6b,
      (trilha.length >> 24) & 0xff,
      (trilha.length >> 16) & 0xff,
      (trilha.length >> 8) & 0xff,
      trilha.length & 0xff,
      ...trilha,
    );
  }
  return new Uint8Array([...cabecalho, ...corpo]);
}

// ---------- reprodução (player com marcador) ----------

export interface EventoReproducao {
  ref: NotaRef;
  parte: number;
  compasso: number;
  pausa: boolean;
  midi: number | null;
  /** tem fermata na partitura */
  fermata: boolean;
  /**
   * Início na linha do tempo da reprodução, em tempos (semínima = 1).
   * Já inclui as esperas das fermatas anteriores: o relógio segura na
   * fermata antes de avançar, então tudo o que vem depois atrasa junto,
   * em todas as vozes.
   */
  inicio: number;
  /**
   * Duração na reprodução, em tempos (para o marcador). Nota ou pausa
   * com fermata dura o valor escrito + 3 tempos fixos do andamento
   * (semínima de 1 tempo segura 4; mínima de 2 segura 5; colcheia de
   * meio tempo segura 3,5). O valor escrito na partitura e a
   * exportação não mudam.
   */
  duracao: number;
  /** duração do som em tempos, somando as notas ligadas; 0 = não ataca */
  duracaoAudio: number;
  /** intensidade 0..1 vinda da dinâmica vigente na voz */
  velocidade: number;
}

export interface Reproducao {
  eventos: EventoReproducao[];
  /** duração total da reprodução em tempos, já com as esperas das fermatas */
  totalTempos: number;
  /**
   * Posição de cada tempo escrito (0, 1, 2, …) na linha do tempo da
   * reprodução, para o metrônomo: ele clica nos tempos escritos e
   * espera junto durante a fermata, sem perder o acento do compasso.
   */
  batidas: number[];
  /** acento de cada batida (true no tempo 1 de cada compasso tocado) */
  batidasAcento: boolean[];
  /**
   * Compassos na ordem em que são tocados (com as repetições, quando
   * respeitadas), cada um com início/fim na linha do tempo da
   * reprodução — é o que o loop de estudo e a contagem de compassos
   * usam para acompanhar o ritornelo.
   */
  compassosTocados: { compasso: number; inicio: number; fim: number }[];
  /** a partitura tem ritornelo ou casa de vez */
  temRepeticoes: boolean;
  /** andamento escrito na partitura, se houver */
  bpm: number | null;
}

export interface OpcoesReproducao {
  /** tocar respeitando ritornelos e casas (padrão) ou reto, como escrito */
  respeitarRepeticoes?: boolean;
  /** fermata segura +3 tempos (padrão no player; fora no MIDI) */
  fermata?: boolean;
}

/**
 * Linha do tempo da partitura para o player: cada nota/pausa com início e
 * duração em tempos, respeitando acordes, vozes (backup/forward),
 * ligaduras e dinâmicas — o mesmo percurso da geração de MIDI.
 *
 * Ritornelos e casas: com `respeitarRepeticoes` (padrão), os compassos
 * entram na linha do tempo na ordem de execução (ver ordemDeExecucao):
 * o trecho repetido aparece de novo, a casa 1 (ou 1,2) é pulada na
 * última passagem e a casa 2 (ou 3) toca no lugar. O marcador e a
 * contagem de compassos acompanham porque cada evento guarda o
 * compasso escrito de onde veio. Desligado, toca reto, como escrito.
 *
 * Fermata: a nota ou pausa segura o valor dela + 3 tempos fixos do
 * andamento, independente da figura. A espera entra uma vez por ponto
 * — as vozes com fermata no mesmo ponto seguram juntas, não somam
 * esperas — e atrasa tudo o que vem depois, em todas as vozes, para
 * ninguém avançar antes da hora. Numa ligadura com fermata, o total
 * ligado recebe os +3 tempos uma vez só, sobre o total. Só a
 * reprodução muda: o valor escrito e a exportação ficam.
 */
export function eventosDeReproducao(
  doc: Document,
  opcoes: OpcoesReproducao = {},
): Reproducao {
  const respeitarRepeticoes = opcoes.respeitarRepeticoes ?? true;
  const comFermata = opcoes.fermata ?? true;
  let bpm: number | null = null;
  const perMinute = doc.getElementsByTagName("per-minute")[0];
  if (perMinute) {
    // o andamento impresso pode vir em mínima/colcheia/semínima
    // pontuada por minuto; o player conta em semínimas por minuto
    const metronome = perMinute.parentElement;
    const unidade = texto(
      metronome ? filho(metronome, "beat-unit") : null,
    );
    const ticksUnidade: Record<string, number> = {
      breve: 3840, whole: 1920, half: 960, quarter: 480,
      eighth: 240, "16th": 120,
    };
    let ticks = ticksUnidade[unidade] ?? 480;
    const pontos = metronome
      ? filhos(metronome, "beat-unit-dot").length
      : 0;
    if (pontos === 1) ticks *= 1.5;
    if (pontos === 2) ticks *= 1.75;
    const valor = Number(texto(perMinute)) || null;
    bpm = valor ? Math.round(((valor * ticks) / 480) * 10) / 10 : null;
  }
  const sound = Array.from(doc.getElementsByTagName("sound")).find((s) =>
    s.getAttribute("tempo"),
  );
  if (sound) bpm = Number(sound.getAttribute("tempo")) || bpm;

  const eventos: EventoReproducao[] = [];
  let totalEscrito = 0;
  // Ligaduras: ataque -> membros e total escrito, para a fermata segurar
  // o total ligado uma vez só. `ataqueDoEvento` liga cada membro ao ataque.
  const gruposLigadura = new Map<
    EventoReproducao,
    { membros: EventoReproducao[]; total: number; fermata: boolean }
  >();
  const ataqueDoEvento = new Map<EventoReproducao, EventoReproducao>();

  const barrasInfo = barrasDaPartitura(doc);
  const ordem = ordemDeExecucao(doc, respeitarRepeticoes);
  // duração escrita de cada compasso (a maior entre as vozes), para as
  // vozes andarem juntas mesmo quando uma delas é mais curta
  const duracaoCompasso: number[] = Array.from(
    { length: barrasInfo.totalCompassos },
    () => 0,
  );
  // dinâmica vigente no início escrito de cada compasso, por voz: ao
  // voltar pelo ritornelo (ou pular para a casa seguinte), a dinâmica
  // volta a ser a daquele ponto da partitura
  const velocidadeEscrita: number[][] = [];
  partes(doc).forEach((parte, pi) => {
    let velocidade = (VELOCIDADE.mf ?? 86) / 127;
    velocidadeEscrita[pi] = [];
    compassos(parte).forEach((compasso, mi) => {
      velocidadeEscrita[pi]![mi] = velocidade;
      const divisions = divisionsDaParte(parte, mi);
      let cursorLocal = 0;
      let anteriorLocal = 0;
      let fimLocal = 0;
      for (const el of Array.from(compasso.children)) {
        if (el.tagName === "direction") {
          const dyn = el.getElementsByTagName("dynamics")[0];
          const valor = dyn?.children[0]?.tagName;
          if (valor && VELOCIDADE[valor]) {
            velocidade = (VELOCIDADE[valor] ?? 86) / 127;
          }
        } else if (el.tagName === "backup") {
          cursorLocal = Math.max(
            0,
            cursorLocal - (Number(texto(filho(el, "duration"))) || 0) / divisions,
          );
        } else if (el.tagName === "forward") {
          cursorLocal += (Number(texto(filho(el, "duration"))) || 0) / divisions;
          fimLocal = Math.max(fimLocal, cursorLocal);
        } else if (el.tagName === "note" && !filho(el, "grace")) {
          const duracao =
            (Number(texto(filho(el, "duration"))) || divisions) / divisions;
          if (filho(el, "chord")) {
            fimLocal = Math.max(fimLocal, anteriorLocal + duracao);
          } else {
            anteriorLocal = cursorLocal;
            cursorLocal += duracao;
            fimLocal = Math.max(fimLocal, cursorLocal);
          }
        }
      }
      duracaoCompasso[mi] = Math.max(duracaoCompasso[mi] ?? 0, fimLocal);
    });
  });
  // início escrito de cada compasso tocado, na linha do tempo
  const inicioInstancia: number[] = [];
  {
    let acumulado = 0;
    for (const instancia of ordem) {
      inicioInstancia.push(acumulado);
      acumulado += duracaoCompasso[instancia.compasso] ?? 0;
    }
    totalEscrito = acumulado;
  }

  partes(doc).forEach((parte, pi) => {
    let velocidade = (VELOCIDADE.mf ?? 86) / 127;
    // ataque em aberto por voz e altura, para somar as notas ligadas
    const ataquesAbertos = new Map<string, EventoReproducao>();
    const listaCompassos = compassos(parte);

    ordem.forEach((instancia, ii) => {
      const mi = instancia.compasso;
      const compasso = listaCompassos[mi];
      if (!compasso) return;
      const base = inicioInstancia[ii] ?? 0;
      const anterior = ordem[ii - 1];
      if (ii > 0 && anterior && mi !== anterior.compasso + 1) {
        // salto do ritornelo ou pulo de casa: a dinâmica volta a ser a
        // escrita naquele ponto; ligadura aberta não atravessa a volta
        velocidade = velocidadeEscrita[pi]?.[mi] ?? velocidade;
        if (instancia.salto) ataquesAbertos.clear();
      }
      let cursor = base;
      let inicioAnterior = base;
      const divisions = divisionsDaParte(parte, mi);
      let indiceNota = 0;
      for (const el of Array.from(compasso.children)) {
        if (el.tagName === "direction") {
          const dyn = el.getElementsByTagName("dynamics")[0];
          const valor = dyn?.children[0]?.tagName;
          if (valor && VELOCIDADE[valor]) {
            velocidade = (VELOCIDADE[valor] ?? 86) / 127;
          }
        } else if (el.tagName === "backup") {
          cursor -= (Number(texto(filho(el, "duration"))) || 0) / divisions;
          if (cursor < base) cursor = base;
        } else if (el.tagName === "forward") {
          cursor += (Number(texto(filho(el, "duration"))) || 0) / divisions;
        } else if (el.tagName === "note") {
          const indice = indiceNota++;
          if (filho(el, "grace")) continue;
          const duracao =
            (Number(texto(filho(el, "duration"))) || divisions) / divisions;
          const ehAcorde = filho(el, "chord") !== null;
          const inicio = ehAcorde ? inicioAnterior : cursor;
          if (!ehAcorde) {
            inicioAnterior = cursor;
            cursor += duracao;
          }
          const pitch = filho(el, "pitch");
          const ref = { parte: pi, compasso: mi, indice };
          const fermata = el.getElementsByTagName("fermata").length > 0;
          if (!pitch) {
            eventos.push({
              ref,
              parte: pi,
              compasso: mi,
              pausa: true,
              midi: null,
              fermata,
              inicio,
              duracao,
              duracaoAudio: 0,
              velocidade,
            });
            continue;
          }
          const midi = midiDaNota(
            texto(filho(pitch, "step")) || "C",
            Number(texto(filho(pitch, "alter"))) || 0,
            Number(texto(filho(pitch, "octave"))) || 4,
          );
          const ties = filhos(el, "tie").map((t) => t.getAttribute("type"));
          const evento: EventoReproducao = {
            ref,
            parte: pi,
            compasso: mi,
            pausa: false,
            midi,
            fermata,
            inicio,
            duracao,
            duracaoAudio: duracao,
            velocidade,
          };
          const chaveLigadura = `${texto(filho(el, "voice")) || "1"}:${midi}`;
          const ataqueAberto = ataquesAbertos.get(chaveLigadura);
          if (ties.includes("stop") && ataqueAberto) {
            // continuação de ligadura: o marcador passa por ela, mas quem
            // soa é o ataque original, com a duração somada
            evento.duracaoAudio = 0;
            ataqueAberto.duracaoAudio += duracao;
            ataqueDoEvento.set(evento, ataqueAberto);
            const grupo = gruposLigadura.get(ataqueAberto);
            if (grupo) {
              grupo.membros.push(evento);
              grupo.total += duracao;
              grupo.fermata = grupo.fermata || fermata;
            }
            if (!ties.includes("start")) {
              ataquesAbertos.delete(chaveLigadura);
            }
          } else if (ties.includes("start")) {
            ataquesAbertos.set(chaveLigadura, evento);
            ataqueDoEvento.set(evento, evento);
            gruposLigadura.set(evento, {
              membros: [evento],
              total: duracao,
              fermata,
            });
          }
          eventos.push(evento);
        }
      }
    });
  });

  // ---- fermatas: da linha do tempo escrita para a da reprodução ----
  // Cada fermata vira uma espera fixa de 3 tempos do andamento, inserida
  // no fim do valor segurado: a nota/pausa dura o valor dela + 3 tempos
  // e tudo o que começa dali em diante atrasa junto, em todas as vozes.
  // Vozes com fermata no mesmo ponto geram uma espera só de 3 tempos,
  // nunca uma por voz.
  const EPS = 1e-6;
  const esperasPorPonto = new Map<string, { ponto: number; extra: number }>();
  function registrarEspera(ponto: number) {
    if (!comFermata) return;
    const chave = ponto.toFixed(6);
    if (!esperasPorPonto.has(chave)) {
      esperasPorPonto.set(chave, { ponto, extra: TEMPOS_EXTRA_FERMATA });
    }
  }
  for (const [ataque, grupo] of gruposLigadura) {
    // ligadura com fermata em qualquer membro: o total ligado recebe
    // os +3 tempos uma vez só, no fim da ligadura
    if (grupo.fermata) registrarEspera(ataque.inicio + grupo.total);
  }
  for (const evento of eventos) {
    if (evento.fermata && !ataqueDoEvento.has(evento)) {
      registrarEspera(evento.inicio + evento.duracao);
    }
  }
  const esperas = [...esperasPorPonto.values()].sort((a, b) => a.ponto - b.ponto);
  /** atraso acumulado para quem começa no tempo escrito `t` (esperas até ele) */
  const atrasoAte = (t: number) =>
    esperas.reduce((soma, e) => (e.ponto <= t + EPS ? soma + e.extra : soma), 0);
  /** esperas estritamente dentro do trecho escrito (inicio, fim) */
  const esperaDentro = (inicio: number, fim: number) =>
    esperas.reduce(
      (soma, e) =>
        e.ponto > inicio + EPS && e.ponto < fim - EPS ? soma + e.extra : soma,
      0,
    );

  // valores escritos, antes de mexer nos eventos
  const escrito = new Map(
    eventos.map((e) => [
      e,
      { inicio: e.inicio, duracao: e.duracao, duracaoAudio: e.duracaoAudio },
    ]),
  );
  for (const evento of eventos) {
    const antes = escrito.get(evento);
    if (!antes) continue;
    const inicioNovo = antes.inicio + atrasoAte(antes.inicio);
    const ataque = ataqueDoEvento.get(evento);
    const grupo = ataque ? gruposLigadura.get(ataque) : undefined;
    const indiceMembro = grupo ? grupo.membros.indexOf(evento) : -1;
    const proximoMembro = grupo?.membros[indiceMembro + 1];
    const proximoEscrito = proximoMembro ? escrito.get(proximoMembro) : undefined;
    // membro de ligadura que não é o último: o marcador fica nele até o
    // próximo membro começar, mesmo se uma espera cair entre os dois
    const duracaoAteProximo =
      proximoMembro && proximoEscrito
        ? Math.max(
            antes.duracao,
            proximoEscrito.inicio + atrasoAte(proximoEscrito.inicio) - inicioNovo,
          )
        : null;
    if (ataque && grupo?.fermata) {
      const ataqueEscrito = escrito.get(ataque);
      const inicioAtaque = ataqueEscrito
        ? ataqueEscrito.inicio + atrasoAte(ataqueEscrito.inicio)
        : inicioNovo;
      // o marcador anda pelos membros e segura no último, até fechar
      // o total ligado + 3 tempos; quem soa é o ataque, por esse total
      // (mais qualquer espera de fermata de outra voz no meio dele)
      const inicioEscritoAtaque = ataqueEscrito?.inicio ?? antes.inicio;
      const esperaNoMeio = esperaDentro(
        inicioEscritoAtaque,
        inicioEscritoAtaque + grupo.total,
      );
      evento.duracao =
        duracaoAteProximo ??
        Math.max(
          antes.duracao,
          inicioAtaque + grupo.total + (comFermata ? TEMPOS_EXTRA_FERMATA : 0) + esperaNoMeio - inicioNovo,
        );
      evento.duracaoAudio =
        evento === ataque
          ? grupo.total + (comFermata ? TEMPOS_EXTRA_FERMATA : 0) + esperaNoMeio
          : 0;
    } else if (evento.fermata && !ataque) {
      // nota ou pausa com fermata: segura o valor dela + 3 tempos
      // (mais qualquer espera de fermata de outra voz no meio dela)
      evento.duracao =
        antes.duracao +
        (comFermata ? TEMPOS_EXTRA_FERMATA : 0) +
        esperaDentro(antes.inicio, antes.inicio + antes.duracao);
      evento.duracaoAudio = evento.pausa ? 0 : evento.duracao;
    } else {
      // sem fermata: só estica se já estava soando quando uma espera de
      // outra voz caiu no meio dela; quem termina no ponto da fermata
      // termina no valor escrito e espera em silêncio, sincronizado
      evento.duracao =
        duracaoAteProximo ??
        antes.duracao + esperaDentro(antes.inicio, antes.inicio + antes.duracao);
      evento.duracaoAudio =
        antes.duracaoAudio > 0
          ? antes.duracaoAudio +
            esperaDentro(antes.inicio, antes.inicio + antes.duracaoAudio)
          : 0;
    }
    evento.inicio = inicioNovo;
  }

  const totalTempos = Math.max(
    totalEscrito + atrasoAte(totalEscrito),
    eventos.reduce((max, e) => Math.max(max, e.inicio + e.duracao), 0),
  );
  // metrônomo: um clique por tempo escrito de cada compasso tocado,
  // repetindo junto com o ritornelo e esperando junto na fermata
  const batidas: number[] = [];
  const batidasAcento: boolean[] = [];
  ordem.forEach((instancia, ii) => {
    const inicio = inicioInstancia[ii] ?? 0;
    const duracao = duracaoCompasso[instancia.compasso] ?? 0;
    for (let tempo = 0; tempo < duracao - EPS; tempo++) {
      batidas.push(inicio + tempo + atrasoAte(inicio + tempo));
      batidasAcento.push(tempo === 0);
    }
  });
  const compassosTocados = ordem.map((instancia, ii) => {
    const inicio = inicioInstancia[ii] ?? 0;
    const fim = inicio + (duracaoCompasso[instancia.compasso] ?? 0);
    return {
      compasso: instancia.compasso,
      inicio: inicio + atrasoAte(inicio),
      fim: ii === ordem.length - 1 ? totalTempos : fim + atrasoAte(fim),
    };
  });

  eventos.sort(
    (a, b) =>
      a.inicio - b.inicio || a.parte - b.parte || a.ref.indice - b.ref.indice,
  );
  return {
    eventos,
    totalTempos,
    batidas,
    batidasAcento,
    compassosTocados,
    temRepeticoes: barrasInfo.temRepeticoes,
    bpm,
  };
}

export function nomeArquivo(titulo: string, extensao: string): string {
  const base =
    titulo
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "partitura";
  return `${base}.${extensao}`;
}

// ---------- estudo: marcações, transposição, tônica ----------

export interface MarcacaoInfo {
  ref: NotaRef;
  tipo: "dedilhado" | "arcada-baixo" | "arcada-cima" | "respiracao" | "texto";
  valor: string;
}

export function marcacoesDaPartitura(doc: Document): MarcacaoInfo[] {
  const lista: MarcacaoInfo[] = [];
  partes(doc).forEach((parte, pi) => {
    compassos(parte).forEach((compasso, mi) => {
      notasDoCompasso(compasso).forEach((nota, ni) => {
        const ref = { parte: pi, compasso: mi, indice: ni };
        const notations = filho(nota, "notations");
        if (notations) {
          for (const tech of Array.from(notations.getElementsByTagName("technical"))) {
            const fing = filho(tech, "fingering");
            if (fing) lista.push({ ref, tipo: "dedilhado", valor: texto(fing) });
            if (filho(tech, "down-bow")) lista.push({ ref, tipo: "arcada-baixo", valor: "⊓" });
            if (filho(tech, "up-bow")) lista.push({ ref, tipo: "arcada-cima", valor: "∨" });
          }
          for (const art of Array.from(notations.getElementsByTagName("articulations"))) {
            if (filho(art, "breath-mark")) lista.push({ ref, tipo: "respiracao", valor: "respiração" });
            if (filho(art, "down-bow")) lista.push({ ref, tipo: "arcada-baixo", valor: "⊓" });
            if (filho(art, "up-bow")) lista.push({ ref, tipo: "arcada-cima", valor: "∨" });
          }
        }
      });
      filhos(compasso, "direction").forEach((direcao) => {
        const words = direcao.getElementsByTagName("words")[0];
        const valor = texto(words);
        if (valor.startsWith("✎ ")) {
          lista.push({ ref: { parte: pi, compasso: mi, indice: 0 }, tipo: "texto", valor: valor.slice(2) });
        }
      });
    });
  });
  return lista;
}

function notationsDaNota(doc: Document, nota: Element): Element {
  let notations = filho(nota, "notations");
  if (!notations) {
    notations = doc.createElement("notations");
    nota.appendChild(notations);
  }
  return notations;
}
function technicalDaNota(doc: Document, nota: Element): Element {
  const notations = notationsDaNota(doc, nota);
  let tech = filho(notations, "technical");
  if (!tech) { tech = doc.createElement("technical"); notations.appendChild(tech); }
  return tech;
}

export type TipoMarcacao = "dedilhado" | "arcada-baixo" | "arcada-cima" | "respiracao" | "texto";

export function aplicarMarcacao(doc: Document, ref: NotaRef, tipo: TipoMarcacao, valor: string) {
  if (tipo === "texto") {
    const parte = partes(doc)[ref.parte]; if (!parte) return;
    const compasso = compassos(parte)[ref.compasso];
    const nota = elementoNota(doc, ref); if (!compasso || !nota) return;
    const direcao = doc.createElement("direction");
    direcao.setAttribute("placement", "above");
    const dt = doc.createElement("direction-type");
    const words = doc.createElement("words");
    words.textContent = `✎ ${valor}`;
    dt.appendChild(words); direcao.appendChild(dt);
    compasso.insertBefore(direcao, nota);
    return;
  }
  const nota = elementoNota(doc, ref); if (!nota) return;
  if (tipo === "respiracao") {
    const notations = notationsDaNota(doc, nota);
    let art = filho(notations, "articulations");
    if (!art) { art = doc.createElement("articulations"); notations.appendChild(art); }
    if (!filho(art, "breath-mark")) art.appendChild(doc.createElement("breath-mark"));
    return;
  }
  if (tipo === "dedilhado") {
    const tech = technicalDaNota(doc, nota);
    for (const f of filhos(tech, "fingering")) f.remove();
    const f = doc.createElement("fingering"); f.textContent = valor; tech.appendChild(f);
  } else {
    // arcada em <articulations placement="above">, como na base do
    // Hinário 5: sinal sempre acima da haste/cabeça da nota
    removerSinal(nota, "arcada-baixo");
    removerSinal(nota, "arcada-cima");
    adicionarSinal(doc, nota, tipo);
  }
}

export function removerMarcacao(doc: Document, marcacao: MarcacaoInfo) {
  if (marcacao.tipo === "texto") {
    const parte = partes(doc)[marcacao.ref.parte]; if (!parte) return;
    const compasso = compassos(parte)[marcacao.ref.compasso]; if (!compasso) return;
    for (const direcao of filhos(compasso, "direction")) {
      if (texto(direcao.getElementsByTagName("words")[0]) === `✎ ${marcacao.valor}`) direcao.remove();
    }
    return;
  }
  const nota = elementoNota(doc, marcacao.ref); if (!nota) return;
  const notations = filho(nota, "notations"); if (!notations) return;
  if (marcacao.tipo === "respiracao") {
    removerSinal(nota, "respiracao");
    return;
  }
  if (marcacao.tipo === "arcada-baixo" || marcacao.tipo === "arcada-cima") {
    removerSinal(nota, marcacao.tipo);
    return;
  }
  const tech = filho(notations, "technical"); if (!tech) return;
  for (const el of filhos(tech, "fingering")) el.remove();
}

/** Tônica maior da armadura (para o drone): passo, alteração e MIDI base (oitava 3). */
export function tonicaDaArmadura(fifths: number): { passo: string; alteracao: number; midi: number; nome: string } {
  const tabela: Record<number, [string, number]> = {
    [-7]: ["C", -1], [-6]: ["G", -1], [-5]: ["D", -1], [-4]: ["A", -1],
    [-3]: ["E", -1], [-2]: ["B", -1], [-1]: ["F", 0], 0: ["C", 0],
    1: ["G", 0], 2: ["D", 0], 3: ["A", 0], 4: ["E", 0], 5: ["B", 0],
    6: ["F", 1], 7: ["C", 1],
  };
  const [passo, alteracao] = tabela[fifths] ?? ["C", 0];
  return { passo, alteracao, midi: midiDaNota(passo, alteracao, 3), nome: nomeNota(passo, alteracao, 3).replace(/ 3$/, "") };
}

/** Nova armadura após transpor `semitons`, escolhendo a grafia mais simples. */
export function fifthsAposTransposicao(fifths: number, semitons: number): number {
  let novo = fifths + semitons * 7;
  while (novo > 7) novo -= 12;
  while (novo < -7) novo += 12;
  // prefere a enarmônica com menos acidentes quando empatar em alcance
  const alt = novo > 0 ? novo - 12 : novo + 12;
  if (Math.abs(alt) < Math.abs(novo) && alt >= -7 && alt <= 7) return alt;
  return novo;
}

/** Transpõe todas as notas e a armadura. Grafia conforme a nova armadura. */
export function transpor(doc: Document, semitons: number, fifthsAtual: number): number {
  const novoFifths = fifthsAposTransposicao(fifthsAtual, semitons);
  editarArmadura(doc, novoFifths);
  const grafia = novoFifths < 0 ? GRAFIA_BEMOL : GRAFIA_SUSTENIDO;
  for (const nota of Array.from(doc.getElementsByTagName("note"))) {
    const pitch = filho(nota, "pitch"); if (!pitch) continue;
    const passo = texto(filho(pitch, "step")) || "C";
    const alteracao = Number(texto(filho(pitch, "alter"))) || 0;
    const oitava = Number(texto(filho(pitch, "octave"))) || 4;
    const alvo = midiDaNota(passo, alteracao, oitava) + semitons;
    const [novoPasso, novaAlteracao] = grafia[((alvo % 12) + 12) % 12] ?? ["C", 0];
    const novaOitava = Math.floor((alvo - novaAlteracao - (SEMITOM_PASSO[novoPasso] ?? 0)) / 12) - 1;
    aplicarAltura(doc, nota, novoPasso, novaAlteracao, novaOitava, novoFifths);
  }
  return novoFifths;
}

/**
 * Junta as páginas transcritas de um mesmo PDF numa partitura só:
 * os compassos de cada página entram em sequência, voz a voz, renumerados.
 * Devolve null quando a junção não é segura (número de vozes diferente
 * entre páginas, página sem compassos ou MusicXML inválido) — nesse caso
 * o chamador salva uma transcrição por página.
 */
export function juntarPaginas(xmls: string[]): string | null {
  const primeiro = xmls[0];
  if (!primeiro) return null;
  if (xmls.length === 1) return primeiro;
  let base: Document;
  const documentos: Document[] = [];
  try {
    base = analisar(primeiro);
    for (const xml of xmls.slice(1)) documentos.push(analisar(xml));
  } catch {
    return null;
  }
  const partesBase = partes(base);
  if (partesBase.length === 0) return null;
  if (partesBase.some((p) => compassos(p).length === 0)) return null;

  for (const doc of documentos) {
    const partesDoc = partes(doc);
    if (partesDoc.length !== partesBase.length) return null;
    if (partesDoc.some((p) => compassos(p).length === 0)) return null;
    for (let i = 0; i < partesBase.length; i++) {
      const parteBase = partesBase[i];
      const parteDoc = partesDoc[i];
      if (!parteBase || !parteDoc) return null;
      // A barra final da página anterior não encerra a peça no meio.
      const ultimo = compassos(parteBase).at(-1);
      if (ultimo) {
        for (const barra of filhos(ultimo, "barline")) {
          const estilo = texto(filho(barra, "bar-style"));
          if (estilo === "light-heavy" && !filho(barra, "repeat")) {
            barra.remove();
          }
        }
      }
      const novos = compassos(parteDoc);
      novos.forEach((compasso, indice) => {
        const importado = base.importNode(compasso, true) as Element;
        importado.removeAttribute("width");
        if (indice > 0) importado.removeAttribute("implicit");
        for (const impressao of filhos(importado, "print")) impressao.remove();
        if (indice === 0) {
          // No começo da página o motor repete armadura, fórmula e clave.
          // Mantém só divisions (unidade das durações desta página) e
          // staves; o resto já vale da página anterior.
          for (const attr of filhos(importado, "attributes")) {
            for (const filhoAttr of Array.from(attr.children)) {
              if (filhoAttr.tagName !== "divisions" && filhoAttr.tagName !== "staves") {
                filhoAttr.remove();
              }
            }
            if (attr.children.length === 0) attr.remove();
          }
        }
        parteBase.appendChild(importado);
      });
    }
  }

  for (const parte of partesBase) {
    compassos(parte).forEach((compasso, indice) => {
      compasso.setAttribute("number", String(indice + 1));
    });
  }
  return serializar(base);
}

// ---------- criar do zero, inserir e apagar ----------

export interface PautaNova {
  nome: string;
  clave: "sol" | "fa" | "do";
}

export interface ConfigPartituraNova {
  titulo: string;
  pautas: PautaNova[];
  fifths: number;
  formula: { numerador: number; denominador: number };
  bpm: number;
  compassos: number;
}

const CLAVES: Record<PautaNova["clave"], { sign: string; line: number }> = {
  sol: { sign: "G", line: 2 },
  fa: { sign: "F", line: 4 },
  do: { sign: "C", line: 3 },
};

const FIGURA_DO_DENOMINADOR: Record<number, string> = {
  1: "whole",
  2: "half",
  4: "quarter",
  8: "eighth",
  16: "16th",
};

/** Pausas que preenchem um compasso da fórmula, tempo a tempo. */
function pausasDoCompasso(formula: { numerador: number; denominador: number }) {
  const { numerador: num, denominador: den } = formula;
  const composto = (num === 6 || num === 9 || num === 12) && den === 8;
  if (composto) {
    // tempo = semínima pontuada (720 ticks)
    return Array.from({ length: num / 3 }, () => ({
      figura: "quarter",
      pontos: 1,
      duracao: 720,
    }));
  }
  const figura = FIGURA_DO_DENOMINADOR[den] ?? "quarter";
  return Array.from({ length: num }, () => ({
    figura,
    pontos: 0,
    duracao: 1920 / den,
  }));
}

function escaparXml(texto: string): string {
  return texto
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Partitura nova em branco, configurável: pautas/claves, armadura,
 * fórmula, andamento e número de compassos (preenchidos com pausas
 * tempo a tempo, prontos para selecionar e transformar/inserir).
 */
export function gerarPartituraEmBranco(config: ConfigPartituraNova): string {
  const { numerador: num, denominador: den } = config.formula;
  const pausas = pausasDoCompasso(config.formula)
    .map(
      (p) =>
        `<note><rest/><duration>${p.duracao}</duration><voice>1</voice>` +
        `<type>${p.figura}</type>${"<dot/>".repeat(p.pontos)}</note>`,
    )
    .join("");
  const lista = config.pautas
    .map(
      (pauta, i) =>
        `<score-part id="P${i + 1}"><part-name>${escaparXml(pauta.nome)}</part-name></score-part>`,
    )
    .join("");
  const partesXml = config.pautas
    .map((pauta, i) => {
      const clave = CLAVES[pauta.clave];
      const compassos: string[] = [];
      for (let mi = 0; mi < config.compassos; mi++) {
        let cabecalho = "";
        if (mi === 0) {
          cabecalho =
            `<attributes><divisions>480</divisions>` +
            `<key><fifths>${config.fifths}</fifths></key>` +
            `<time><beats>${num}</beats><beat-type>${den}</beat-type></time>` +
            `<clef><sign>${clave.sign}</sign><line>${clave.line}</line></clef></attributes>`;
          if (i === 0) {
            cabecalho +=
              `<direction placement="above"><direction-type><metronome>` +
              `<beat-unit>quarter</beat-unit><per-minute>${config.bpm}</per-minute>` +
              `</metronome></direction-type><sound tempo="${config.bpm}"/></direction>`;
          }
        }
        const barraFinal =
          mi === config.compassos - 1
            ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>'
            : "";
        compassos.push(
          `<measure number="${mi + 1}">${cabecalho}${pausas}${barraFinal}</measure>`,
        );
      }
      return `<part id="P${i + 1}">${compassos.join("")}</part>`;
    })
    .join("");
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<score-partwise version="3.1">' +
    `<work><work-title>${escaparXml(config.titulo)}</work-title></work>` +
    `<part-list>${lista}</part-list>${partesXml}</score-partwise>`
  );
}

export interface NotaParaInserir {
  passo: string;
  alteracao: number;
  oitava: number;
  figura: string;
  pontos: number;
  pausa: boolean;
}

function elementoNotaNova(
  doc: Document,
  nova: NotaParaInserir,
  divisions: number,
  voz: string,
  fifths: number,
  acorde: boolean,
  staff: string | null = null,
): Element {
  const nota = doc.createElement("note");
  if (acorde) nota.appendChild(doc.createElement("chord"));
  if (nova.pausa) {
    nota.appendChild(doc.createElement("rest"));
  } else {
    const pitch = doc.createElement("pitch");
    const step = doc.createElement("step");
    step.textContent = nova.passo;
    pitch.appendChild(step);
    if (nova.alteracao !== 0) {
      const alter = doc.createElement("alter");
      alter.textContent = String(nova.alteracao);
      pitch.appendChild(alter);
    }
    const octave = doc.createElement("octave");
    octave.textContent = String(nova.oitava);
    pitch.appendChild(octave);
    nota.appendChild(pitch);
  }
  const def = FIGURAS.find((f) => f.valor === nova.figura);
  const fator = nova.pontos === 1 ? 1.5 : nova.pontos === 2 ? 1.75 : 1;
  const duration = doc.createElement("duration");
  duration.textContent = String(
    Math.max(1, Math.round(divisions * (def?.tempos ?? 1) * fator)),
  );
  nota.appendChild(duration);
  const voice = doc.createElement("voice");
  voice.textContent = voz;
  nota.appendChild(voice);
  const type = doc.createElement("type");
  type.textContent = nova.figura;
  nota.appendChild(type);
  for (let i = 0; i < nova.pontos; i++) {
    nota.appendChild(doc.createElement("dot"));
  }
  if (!nova.pausa) {
    ajustarAcidente(doc, nota, nova.passo, nova.alteracao, fifths);
  }
  if (staff) {
    const staffEl = doc.createElement("staff");
    staffEl.textContent = staff;
    nota.appendChild(staffEl);
  }
  return nota;
}

/**
 * Insere nota/pausa antes ou depois da selecionada, substitui a
 * selecionada, ou adiciona uma altura ao acorde dela. Inserir e
 * substituir reorganizam o compasso para fechar na fórmula, igual
 * à troca de valor. Devolve o endereço da figura inserida (para
 * selecionar e continuar editando).
 */
export function inserirNota(
  doc: Document,
  ref: NotaRef,
  nova: NotaParaInserir,
  onde: "depois" | "antes" | "substituir" | "acorde",
  atual: NotaInfo,
  fifths: number,
): { mensagem: string; ref: NotaRef } {
  const parte = partes(doc)[ref.parte];
  const compasso = parte ? compassos(parte)[ref.compasso] : null;
  const alvo = elementoNota(doc, ref);
  if (!parte || !compasso || !alvo) {
    throw new Error("Selecione uma nota ou pausa da folha para inserir.");
  }
  const divisions = divisionsDaParte(parte, ref.compasso);
  if (onde === "acorde") {
    if (atual.pausa) {
      throw new Error("Acorde só em cima de nota, não de pausa.");
    }
    const elemento = elementoNotaNova(
      doc,
      { ...nova, figura: atual.figura, pontos: atual.pontos, pausa: false },
      divisions,
      atual.voz,
      fifths,
      true,
      staffDoElemento(alvo),
    );
    // duração do acorde = a da nota principal
    const dur = filho(elemento, "duration");
    if (dur) dur.textContent = String(atual.duracao);
    compasso.insertBefore(elemento, alvo.nextSibling);
    return {
      mensagem: `${nomeNota(nova.passo, nova.alteracao, nova.oitava)} adicionada ao acorde. Ctrl+Z desfaz.`,
      ref: { ...ref, indice: ref.indice + 1 },
    };
  }
  const elemento = elementoNotaNova(
    doc,
    nova,
    divisions,
    atual.voz,
    fifths,
    false,
    staffDoElemento(alvo),
  );
  const ctx = novoContextoRefluxo([elemento]);
  let mensagemBase: string;
  if (onde === "substituir") {
    compasso.insertBefore(elemento, alvo);
    // pausa no lugar de acorde: as outras alturas saem junto
    if (nova.pausa && !atual.acorde) {
      let seguinte = alvo.nextElementSibling;
      while (
        seguinte &&
        seguinte.tagName === "note" &&
        filho(seguinte, "chord")
      ) {
        const proximo = seguinte.nextElementSibling;
        seguinte.remove();
        seguinte = proximo;
      }
    }
    alvo.remove();
    trocarValorElemento(
      doc,
      elemento,
      nova.figura,
      nova.pontos,
      ctx,
      atual.duracao / atual.divisions,
    );
    mensagemBase = nova.pausa
      ? "Pausa no lugar da figura selecionada"
      : `${nomeNota(nova.passo, nova.alteracao, nova.oitava)} no lugar da figura selecionada`;
  } else {
    // inserir respeita o acorde inteiro: antes da principal ou
    // depois da última altura dele, nunca no meio
    const grupoAlvo = grupoDoElemento(compasso, alvo, atual.voz, divisions);
    if (onde === "antes") {
      compasso.insertBefore(elemento, grupoAlvo.principal);
      mensagemBase = nova.pausa
        ? "Pausa inserida antes da figura selecionada"
        : `${nomeNota(nova.passo, nova.alteracao, nova.oitava)} inserida antes da figura selecionada`;
    } else {
      const ultimoDoGrupo =
        grupoAlvo.elementos[grupoAlvo.elementos.length - 1] ?? alvo;
      compasso.insertBefore(elemento, ultimoDoGrupo.nextSibling);
      mensagemBase = nova.pausa
        ? "Pausa inserida depois da figura selecionada"
        : `${nomeNota(nova.passo, nova.alteracao, nova.oitava)} inserida depois da figura selecionada`;
    }
    // a figura inserida reorganiza o compasso igual à troca de
    // valor: ocupa silêncios, empurra o restante ou fecha o buraco
    // (meio tempo num buraco de 1 tempo gera 2 figuras)
    trocarValorElemento(doc, elemento, nova.figura, nova.pontos, ctx, 0, elemento);
  }
  const localElemento = localizarElemento(doc, elemento);
  const compassoFechado = localElemento
    ? Math.abs(
        somaVoz(
          localElemento.compassoEl,
          atual.voz,
          divisionsDaParte(localElemento.parteEl, localElemento.compasso),
        ) - capacidadeDoCompasso(localElemento.parteEl, localElemento.compasso),
      ) <= EPS_TEMPO
    : false;
  return {
    mensagem: compassoFechado
      ? `${mensagemBase}. Compasso fechado na fórmula${resumoRefluxo(ctx)}. Ctrl+Z desfaz.`
      : `${mensagemBase}. Compasso reorganizado${resumoRefluxo(ctx)}. Ctrl+Z desfaz.`,
    ref: refDoElemento(doc, elemento) ?? ref,
  };
}

/**
 * Apaga o elemento selecionado (tecla Delete) preenchendo o
 * compasso com figura de silêncio: nota vira pausa do MESMO valor
 * na mesma posição (compasso sempre fechando na fórmula, sem
 * buraco), altura de acorde sai do acorde (as outras continuam
 * preenchendo o tempo), apojatura sai de vez (não conta tempo) e
 * pausa apagada é mantida como silêncio — removê-la abriria o
 * buraco que o Kauan não quer. Falta prévia no compasso/voz
 * afetado fecha com silêncios (anacruse continua respeitada).
 * Arco/ligadura cuja ponta foi apagada perde a outra ponta junto,
 * sem órfão desenhado.
 */
export function apagarElemento(doc: Document, refs: NotaRef[]): string {
  const info = informacoes(doc);
  const listaPartes = partes(doc);
  // ordem das notas por parte antes de apagar, para achar a outra
  // ponta de arco/ligadura que ficou órfã
  const ordemPorParte = listaPartes.map((parte) =>
    compassos(parte).flatMap((compasso) => notasDoCompasso(compasso)),
  );
  const arcosRemovidos: { parte: number; el: Element; numero: string; tipo: string }[] = [];
  const ligadurasRemovidas: { parte: number; el: Element; tipo: string; altura: string }[] = [];
  const registrarSinaisRemovidos = (parte: number, el: Element) => {
    const notations = filho(el, "notations");
    if (notations) {
      for (const slur of filhos(notations, "slur")) {
        arcosRemovidos.push({
          parte,
          el,
          numero: slur.getAttribute("number") ?? "1",
          tipo: slur.getAttribute("type") ?? "",
        });
      }
      const pitch = filho(el, "pitch");
      const altura = pitch
        ? `${texto(filho(pitch, "step"))}:${texto(filho(pitch, "alter"))}:${texto(filho(pitch, "octave"))}`
        : "";
      for (const tied of filhos(notations, "tied")) {
        ligadurasRemovidas.push({
          parte,
          el,
          tipo: tied.getAttribute("type") ?? "",
          altura,
        });
      }
    }
  };
  const afetados = new Map<string, { parte: number; compasso: number; voz: string }>();
  let viraramPausa = 0;
  let pausasMantidas = 0;
  let alturasDeAcorde = 0;
  let apojaturas = 0;
  // de trás para frente, para os índices não andarem
  const ordenadas = ordenarRefs(refs).reverse();
  for (const ref of ordenadas) {
    const nota = info.notas.find(
      (n) =>
        n.ref.parte === ref.parte &&
        n.ref.compasso === ref.compasso &&
        n.ref.indice === ref.indice,
    );
    const el = elementoNota(doc, ref);
    if (!nota || !el) continue;
    afetados.set(`${ref.parte}:${ref.compasso}:${nota.voz}`, {
      parte: ref.parte,
      compasso: ref.compasso,
      voz: nota.voz,
    });
    if (nota.apojatura) {
      // não conta tempo: sai de vez, com o arco para a nota real
      registrarSinaisRemovidos(ref.parte, el);
      el.remove();
      apojaturas++;
      continue;
    }
    if (nota.pausa) {
      // a pausa já é a figura de silêncio que fecha o compasso:
      // apagar de vez abriria buraco. Fica, sem os sinais dela.
      registrarSinaisRemovidos(ref.parte, el);
      const notations = filho(el, "notations");
      if (notations) notations.remove();
      for (const beam of filhos(el, "beam")) beam.remove();
      pausasMantidas++;
      continue;
    }
    // nota que abre um acorde: a seguinte traz <chord/> e compartilha
    // o tempo dela. Apagar a primeira virando pausa deixaria o
    // <chord/> órfão colado numa pausa — ela sai de vez e a seguinte
    // assume o tempo sem o <chord/> (o acorde continua preenchendo)
    const seguinte = el.nextElementSibling;
    const abreAcorde =
      !nota.acorde &&
      seguinte?.tagName === "note" &&
      filho(seguinte, "chord") !== null;
    if (nota.acorde || abreAcorde) {
      registrarSinaisRemovidos(ref.parte, el);
      el.remove();
      if (abreAcorde && seguinte) filho(seguinte, "chord")?.remove();
      alturasDeAcorde++;
      continue;
    }
    // nota comum: vira figura de silêncio do mesmo valor, no lugar
    registrarSinaisRemovidos(ref.parte, el);
    for (const pitch of filhos(el, "pitch")) pitch.remove();
    for (const acc of filhos(el, "accidental")) acc.remove();
    for (const tie of filhos(el, "tie")) tie.remove();
    for (const beam of filhos(el, "beam")) beam.remove();
    for (const stem of filhos(el, "stem")) stem.remove();
    for (const notehead of filhos(el, "notehead")) notehead.remove();
    const notations = filho(el, "notations");
    if (notations) notations.remove();
    const rest = doc.createElement("rest");
    el.insertBefore(rest, el.firstChild);
    viraramPausa++;
  }
  const apagados = viraramPausa + pausasMantidas + alturasDeAcorde + apojaturas;
  if (apagados === 0) {
    throw new Error("Selecione uma nota ou pausa para apagar (Delete).");
  }
  // outra ponta do arco/ligadura apagado sai junto (sem órfão)
  for (const arco of arcosRemovidos) {
    if (arco.tipo !== "start" && arco.tipo !== "stop") continue;
    const ordem = ordemPorParte[arco.parte] ?? [];
    const posicao = ordem.indexOf(arco.el);
    const candidatos =
      arco.tipo === "start"
        ? ordem.slice(posicao + 1)
        : ordem.slice(0, posicao).reverse();
    for (const candidato of candidatos) {
      if (!candidato.isConnected) continue;
      const notations = filho(candidato, "notations");
      const ponta = notations
        ? filhos(notations, "slur").find(
            (slur) =>
              (slur.getAttribute("number") ?? "1") === arco.numero &&
              slur.getAttribute("type") ===
                (arco.tipo === "start" ? "stop" : "start"),
          )
        : undefined;
      if (ponta) {
        ponta.remove();
        break;
      }
    }
  }
  for (const ligadura of ligadurasRemovidas) {
    if (ligadura.tipo !== "start" && ligadura.tipo !== "stop") continue;
    const ordem = ordemPorParte[ligadura.parte] ?? [];
    const posicao = ordem.indexOf(ligadura.el);
    const candidatos =
      ligadura.tipo === "start"
        ? ordem.slice(posicao + 1)
        : ordem.slice(0, posicao).reverse();
    for (const candidato of candidatos) {
      if (!candidato.isConnected || filho(candidato, "rest")) continue;
      const pitch = filho(candidato, "pitch");
      const altura = pitch
        ? `${texto(filho(pitch, "step"))}:${texto(filho(pitch, "alter"))}:${texto(filho(pitch, "octave"))}`
        : "";
      if (altura !== ligadura.altura) continue;
      const notations = filho(candidato, "notations");
      const ponta = notations
        ? filhos(notations, "tied").find(
            (tied) =>
              tied.getAttribute("type") ===
              (ligadura.tipo === "start" ? "stop" : "start"),
          )
        : undefined;
      if (ponta) {
        ponta.remove();
        for (const tie of filhos(candidato, "tie")) {
          if (
            tie.getAttribute("type") ===
            (ligadura.tipo === "start" ? "stop" : "start")
          ) {
            tie.remove();
          }
        }
        break;
      }
    }
  }
  // falta prévia no compasso/voz afetado fecha com silêncios
  const ctx = novoContextoRefluxo();
  for (const afetado of afetados.values()) {
    const parteEl = listaPartes[afetado.parte];
    if (parteEl) {
      preencherFalta(doc, parteEl, afetado.compasso, afetado.voz, ctx, {
        permitirVariasVozes: true,
      });
    }
  }
  const partesMensagem: string[] = [];
  if (viraramPausa > 0) {
    partesMensagem.push(
      viraramPausa === 1
        ? "nota apagada virou figura de silêncio do mesmo valor"
        : `${viraramPausa} notas apagadas viraram figuras de silêncio do mesmo valor`,
    );
  }
  if (pausasMantidas > 0) {
    partesMensagem.push(
      pausasMantidas === 1
        ? "a pausa já é o silêncio que fecha o compasso e foi mantida"
        : `${pausasMantidas} pausas já são o silêncio que fecha o compasso e foram mantidas`,
    );
  }
  if (alturasDeAcorde > 0) {
    partesMensagem.push(
      alturasDeAcorde === 1
        ? "altura apagada do acorde (o restante continua preenchendo o compasso)"
        : `${alturasDeAcorde} alturas apagadas de acordes (o restante continua preenchendo o compasso)`,
    );
  }
  if (apojaturas > 0) {
    partesMensagem.push(
      apojaturas === 1 ? "apojatura apagada" : `${apojaturas} apojaturas apagadas`,
    );
  }
  if (ctx.preenchidos > EPS_TEMPO) {
    partesMensagem.push("falta do compasso fechada com silêncios");
  }
  const textoMensagem = partesMensagem.join("; ");
  return `${textoMensagem.charAt(0).toUpperCase()}${textoMensagem.slice(1)} — compasso fechado na fórmula. Ctrl+Z desfaz.`;
}

/** Apaga todos os sinais das notas selecionadas (Alt+Delete). */
export function apagarSinais(doc: Document, refs: NotaRef[]): string {
  let limpas = 0;
  for (const ref of ordenarRefs(refs)) {
    const el = elementoNota(doc, ref);
    if (!el) continue;
    let tinha = false;
    for (const tie of filhos(el, "tie")) {
      tie.remove();
      tinha = true;
    }
    const notations = filho(el, "notations");
    if (notations) {
      notations.remove();
      tinha = true;
    }
    if (tinha) limpas++;
  }
  if (limpas === 0) {
    throw new Error(
      "Nenhum sinal (arcada, arco, ligadura, fermata…) nas notas selecionadas.",
    );
  }
  return `Sinais apagados de ${limpas} nota${limpas > 1 ? "s" : ""} — arcadas, arcos, ligaduras, fermata e articulações. Ctrl+Z desfaz.`;
}

function renumerarCompassos(doc: Document) {
  for (const parte of partes(doc)) {
    compassos(parte).forEach((compasso, mi) => {
      compasso.setAttribute("number", String(mi + 1));
    });
  }
}

/**
 * Barra final automática (linha fina + linha grossa, light-heavy):
 * por padrão ela mora SÓ no último compasso. Ao adicionar/duplicar
 * compasso no fim (ou apagar o último), ela migra para o novo
 * último e o antigo fica com barra simples. Final ou transicional
 * (dupla) marcados à mão no meio pelo painel Barras são escolha do
 * usuário e nunca são removidos aqui; ritornelo (:|) e casa de vez
 * também ficam onde estão.
 */
function barraDireitaDoCompasso(compasso: Element): Element | null {
  return (
    filhos(compasso, "barline").find(
      (barra) => (barra.getAttribute("location") ?? "right") === "right",
    ) ?? null
  );
}

/** Tira a barra final simples (sem ritornelo nem casa) do compasso. */
function removerFinalSimples(compasso: Element) {
  const barra = barraDireitaDoCompasso(compasso);
  if (!barra) return;
  if (filho(barra, "repeat") || filho(barra, "ending")) return;
  if (texto(filho(barra, "bar-style")) !== "light-heavy") return;
  barra.remove();
}

/** Garante a barra final no último compasso de cada pauta. */
function garantirBarraFinalNoUltimo(doc: Document) {
  for (const parte of partes(doc)) {
    const ultimo = compassos(parte).at(-1);
    if (!ultimo) continue;
    const barra = barraDireitaDoCompasso(ultimo);
    if (barra) {
      // ritornelo final :| já fecha a peça; casa mantém o gancho e
      // só ganha o estilo final
      if (filho(barra, "repeat")) continue;
      let estilo = filho(barra, "bar-style");
      if (!estilo) {
        estilo = doc.createElement("bar-style");
        barra.insertBefore(estilo, barra.firstChild);
      }
      estilo.textContent = "light-heavy";
    } else {
      const nova = doc.createElement("barline");
      nova.setAttribute("location", "right");
      const estilo = doc.createElement("bar-style");
      estilo.textContent = "light-heavy";
      nova.appendChild(estilo);
      ultimo.appendChild(nova);
    }
  }
}

/** Novo compasso de pausas depois do compasso indicado, em todas as pautas. */
export function adicionarCompasso(
  doc: Document,
  depoisDoCompasso: number,
  formula: { numerador: number; denominador: number },
): string {
  const pausas = pausasDoCompasso(formula);
  let virouUltimo = false;
  for (const parte of partes(doc)) {
    const lista = compassos(parte);
    const referencia = lista[Math.min(depoisDoCompasso, lista.length - 1)];
    if (!referencia) continue;
    const referenciaEraUltima = referencia === lista[lista.length - 1];
    const divisions = divisionsDaParte(
      parte,
      Math.min(depoisDoCompasso, lista.length - 1),
    );
    const novo = doc.createElement("measure");
    for (const p of pausas) {
      const nota = doc.createElement("note");
      nota.appendChild(doc.createElement("rest"));
      const duration = doc.createElement("duration");
      duration.textContent = String(Math.round((p.duracao / 480) * divisions));
      nota.appendChild(duration);
      const voice = doc.createElement("voice");
      voice.textContent = "1";
      nota.appendChild(voice);
      const type = doc.createElement("type");
      type.textContent = p.figura;
      nota.appendChild(type);
      for (let i = 0; i < p.pontos; i++) {
        nota.appendChild(doc.createElement("dot"));
      }
      novo.appendChild(nota);
    }
    parte.insertBefore(novo, referencia.nextSibling);
    if (referenciaEraUltima) {
      // a barra final automática migra para o compasso novo
      removerFinalSimples(referencia);
      virouUltimo = true;
    }
  }
  if (virouUltimo) garantirBarraFinalNoUltimo(doc);
  renumerarCompassos(doc);
  return `Compasso novo inserido depois do compasso ${depoisDoCompasso + 1}, com pausas para preencher. Ctrl+Z desfaz.`;
}

/** Duplica o compasso indicado em todas as pautas. */
export function duplicarCompasso(doc: Document, compasso: number): string {
  let virouUltimo = false;
  for (const parte of partes(doc)) {
    const lista = compassos(parte);
    const original = lista[compasso];
    if (!original) continue;
    const originalEraUltimo = compasso === lista.length - 1;
    const copia = original.cloneNode(true) as Element;
    // a cópia não repete atributos de abertura nem as barras do
    // original (final, ritornelo e casa não se duplicam sozinhos)
    for (const attr of filhos(copia, "attributes")) attr.remove();
    for (const dir of filhos(copia, "direction")) dir.remove();
    for (const barra of filhos(copia, "barline")) barra.remove();
    parte.insertBefore(copia, original.nextSibling);
    if (originalEraUltimo) {
      removerFinalSimples(original);
      virouUltimo = true;
    }
  }
  if (virouUltimo) garantirBarraFinalNoUltimo(doc);
  renumerarCompassos(doc);
  return `Compasso ${compasso + 1} duplicado. Ctrl+Z desfaz.`;
}

/** Apaga o compasso indicado de todas as pautas (fica pelo menos um). */
export function apagarCompasso(doc: Document, compasso: number): string {
  const total = partes(doc)[0] ? compassos(partes(doc)[0]!).length : 0;
  if (total <= 1) {
    throw new Error("A partitura precisa de pelo menos um compasso.");
  }
  const apagouUltimo = compasso === total - 1;
  for (const parte of partes(doc)) {
    compassos(parte)[compasso]?.remove();
  }
  // apagou o último: a barra final passa para o novo último
  if (apagouUltimo) garantirBarraFinalNoUltimo(doc);
  renumerarCompassos(doc);
  return `Compasso ${compasso + 1} apagado de todas as pautas. Ctrl+Z desfaz.`;
}

/** Andamento (semínimas por minuto) no início da peça. */
export function definirAndamento(doc: Document, bpm: number): string {
  const parte = partes(doc)[0];
  const primeiro = parte ? compassos(parte)[0] : null;
  if (!primeiro) throw new Error("Partitura sem compassos.");
  for (const dir of filhos(primeiro, "direction")) {
    if (dir.getElementsByTagName("metronome").length > 0) dir.remove();
  }
  const direcao = doc.createElement("direction");
  direcao.setAttribute("placement", "above");
  const tipo = doc.createElement("direction-type");
  const metronome = doc.createElement("metronome");
  const beatUnit = doc.createElement("beat-unit");
  beatUnit.textContent = "quarter";
  const perMinute = doc.createElement("per-minute");
  perMinute.textContent = String(bpm);
  metronome.appendChild(beatUnit);
  metronome.appendChild(perMinute);
  tipo.appendChild(metronome);
  direcao.appendChild(tipo);
  const sound = doc.createElement("sound");
  sound.setAttribute("tempo", String(bpm));
  direcao.appendChild(sound);
  const attr = filho(primeiro, "attributes");
  if (attr?.nextSibling) primeiro.insertBefore(direcao, attr.nextSibling);
  else primeiro.insertBefore(direcao, primeiro.firstChild);
  return `Andamento ♩ = ${bpm} no início da peça; o player já toca nele. Ctrl+Z desfaz.`;
}

/** Fórmula de compasso no início da peça, em todas as pautas. */
export function definirFormula(
  doc: Document,
  numerador: number,
  denominador: number,
): string {
  for (const parte of partes(doc)) {
    const primeiro = compassos(parte)[0];
    if (!primeiro) continue;
    let attr = filho(primeiro, "attributes");
    if (!attr) {
      attr = doc.createElement("attributes");
      primeiro.insertBefore(attr, primeiro.firstChild);
    }
    let time = filho(attr, "time");
    if (!time) {
      time = doc.createElement("time");
      attr.appendChild(time);
    }
    definirTexto(doc, time, "beats", String(numerador));
    definirTexto(doc, time, "beat-type", String(denominador));
  }
  return `Fórmula ${numerador}/${denominador} no início da peça. Confira se os compassos fecham na nova fórmula. Ctrl+Z desfaz.`;
}
