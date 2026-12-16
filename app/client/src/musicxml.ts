// Leitura e edição do MusicXML no navegador (DOM de verdade).
// Cada nota é localizada por { parte, compasso, índice no compasso },
// o mesmo endereço que o clique na partitura desenhada devolve.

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
}

export interface DinamicaInfo {
  parte: number;
  compasso: number;
  /** índice entre os <direction> do compasso */
  direcao: number;
  valor: string;
}

export interface PartituraInfo {
  titulo: string;
  nomesPartes: string[];
  compassosPorParte: number[];
  notas: NotaInfo[]; // ordem parte a parte, compasso a compasso
  fifths: number;
  dinamicas: DinamicaInfo[];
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
  let formula: PartituraInfo["formula"] = null;

  listaPartes.forEach((parte, pi) => {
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
      filhos(compasso, "direction").forEach((direcao, di) => {
        const dyn = direcao.getElementsByTagName("dynamics")[0];
        const valor = dyn?.children[0]?.tagName;
        if (valor) {
          dinamicas.push({ parte: pi, compasso: mi, direcao: di, valor });
        }
      });
      const divisions = divisionsDaParte(parte, mi);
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
          duracao: Number(texto(filho(nota, "duration"))) || divisions,
          divisions,
          voz: texto(filho(nota, "voice")) || "1",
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

export function editarFigura(
  doc: Document,
  ref: NotaRef,
  figura: string,
  pontos: number,
  atual: NotaInfo,
) {
  const nota = elementoNota(doc, ref);
  if (!nota) return;
  const def = FIGURAS.find((f) => f.valor === figura);
  if (!def) return;
  const fator = pontos === 1 ? 1.5 : pontos === 2 ? 1.75 : 1;
  const duracao = Math.max(1, Math.round(atual.divisions * def.tempos * fator));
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

/** Transforma pausa em nota (Dó central ou altura vizinha) e vice-versa. */
export function alternarPausa(
  doc: Document,
  ref: NotaRef,
  atual: NotaInfo,
  fifths: number,
) {
  const nota = elementoNota(doc, ref);
  if (!nota) return;
  if (atual.pausa) {
    for (const rest of filhos(nota, "rest")) rest.remove();
    aplicarAltura(doc, nota, "C", alteracaoDaArmadura(fifths, "C"), 4, fifths);
  } else {
    for (const pitch of filhos(nota, "pitch")) pitch.remove();
    for (const acc of filhos(nota, "accidental")) acc.remove();
    for (const tie of filhos(nota, "tie")) tie.remove();
    const notations = filho(nota, "notations");
    if (notations) {
      for (const tied of Array.from(notations.getElementsByTagName("tied"))) {
        tied.remove();
      }
    }
    const rest = doc.createElement("rest");
    const chord = filho(nota, "chord");
    if (chord?.nextSibling) nota.insertBefore(rest, chord.nextSibling);
    else nota.insertBefore(rest, nota.firstChild);
  }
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
  const parte = partes(doc)[ref.parte];
  if (!parte) return;
  const compasso = compassos(parte)[ref.compasso];
  const nota = elementoNota(doc, ref);
  if (!compasso || !nota) return;
  const direcao = doc.createElement("direction");
  direcao.setAttribute("placement", "below");
  const tipo = doc.createElement("direction-type");
  const dyn = doc.createElement("dynamics");
  dyn.appendChild(doc.createElement(valor));
  tipo.appendChild(dyn);
  direcao.appendChild(tipo);
  const staff = doc.createElement("staff");
  staff.textContent = "1";
  direcao.appendChild(staff);
  compasso.insertBefore(direcao, nota);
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

export function gerarMidi(doc: Document): Uint8Array {
  const TPQ = 480;
  const listaPartes = partes(doc);
  // andamento: procura metronome/sound tempo, senão 100 bpm
  let bpm = 100;
  const perMinute = doc.getElementsByTagName("per-minute")[0];
  if (perMinute) bpm = Number(texto(perMinute)) || bpm;
  const sound = Array.from(doc.getElementsByTagName("sound")).find((s) =>
    s.getAttribute("tempo"),
  );
  if (sound) bpm = Number(sound.getAttribute("tempo")) || bpm;

  const programas = Array.from(doc.getElementsByTagName("score-part")).map(
    (sp) => {
      const prog = sp.getElementsByTagName("midi-program")[0];
      return Math.min(127, Math.max(0, (Number(texto(prog)) || 1) - 1));
    },
  );

  const trilhas: number[][] = [];

  // trilha de andamento
  const micros = Math.round(60_000_000 / bpm);
  trilhas.push([
    0x00, 0xff, 0x51, 0x03,
    (micros >> 16) & 0xff, (micros >> 8) & 0xff, micros & 0xff,
    0x00, 0xff, 0x2f, 0x00,
  ]);

  listaPartes.forEach((parte, pi) => {
    const canal = pi % 16;
    const eventos: EventoMidi[] = [];
    let ordem = 0;
    eventos.push({
      tick: 0,
      ordem: ordem++,
      bytes: [0xc0 | canal, programas[pi] ?? 0],
    });
    let cursor = 0;
    let inicioAnterior = 0;
    let velocidade = VELOCIDADE.mf ?? 86;
    // notas ligadas em aberto: midi -> tick de início
    const ligadas = new Map<number, number>();

    compassos(parte).forEach((compasso, mi) => {
      const divisions = divisionsDaParte(parte, mi);
      const paraTicks = (dur: number) =>
        Math.max(1, Math.round((dur / divisions) * TPQ));
      for (const el of Array.from(compasso.children)) {
        if (el.tagName === "direction") {
          const dyn = el.getElementsByTagName("dynamics")[0];
          const valor = dyn?.children[0]?.tagName;
          if (valor && VELOCIDADE[valor]) velocidade = VELOCIDADE[valor];
        } else if (el.tagName === "backup") {
          cursor -= paraTicks(Number(texto(filho(el, "duration"))) || 0);
          if (cursor < 0) cursor = 0;
        } else if (el.tagName === "forward") {
          cursor += paraTicks(Number(texto(filho(el, "duration"))) || 0);
        } else if (el.tagName === "note") {
          if (filho(el, "grace")) continue;
          const durTicks = paraTicks(
            Number(texto(filho(el, "duration"))) || divisions,
          );
          const ehAcorde = filho(el, "chord") !== null;
          const inicio = ehAcorde ? inicioAnterior : cursor;
          if (!ehAcorde) {
            inicioAnterior = cursor;
            cursor += durTicks;
          }
          const pitch = filho(el, "pitch");
          if (!pitch) continue;
          const midi = midiDaNota(
            texto(filho(pitch, "step")) || "C",
            Number(texto(filho(pitch, "alter"))) || 0,
            Number(texto(filho(pitch, "octave"))) || 4,
          );
          const ties = filhos(el, "tie").map((t) => t.getAttribute("type"));
          const tieStop = ties.includes("stop");
          const tieStart = ties.includes("start");
          if (tieStop && ligadas.has(midi)) {
            if (!tieStart) {
              eventos.push({
                tick: inicio + durTicks,
                ordem: ordem++,
                bytes: [0x80 | canal, midi, 0],
              });
              ligadas.delete(midi);
            }
            continue;
          }
          eventos.push({
            tick: inicio,
            ordem: ordem++,
            bytes: [0x90 | canal, midi, velocidade],
          });
          if (tieStart) {
            ligadas.set(midi, inicio);
          } else {
            eventos.push({
              tick: inicio + durTicks,
              ordem: ordem++,
              bytes: [0x80 | canal, midi, 0],
            });
          }
        }
      }
    });

    eventos.sort((a, b) => a.tick - b.tick || a.ordem - b.ordem);
    const bytes: number[] = [];
    let ultimo = 0;
    for (const ev of eventos) {
      bytes.push(...vlq(Math.max(0, ev.tick - ultimo)), ...ev.bytes);
      ultimo = Math.max(ultimo, ev.tick);
    }
    bytes.push(0x00, 0xff, 0x2f, 0x00);
    trilhas.push(bytes);
  });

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
