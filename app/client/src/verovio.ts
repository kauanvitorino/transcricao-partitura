// Desenho da partitura com o Verovio (MusicXML -> SVG) e o mapa
// clique -> nota. Para ligar cada nota desenhada à nota do MusicXML,
// carimbamos um id em cada <note> antes de entregar ao Verovio: ele
// preserva o id no MEI e no SVG, então o mapa é exato nota a nota.
// (Conferir por posição quebrava em partituras com pausa de vários
// compassos, vozes com <forward>, acordes ou pautas de piano: a
// contagem do MEI divergia da do MusicXML e o mapa inteiro era
// descartado — sem marcador do player, sem rolagem e sem clique.)
import {
analisar,
chaveRegulador,
informacoes,
type DinamicaInfo,
type NotaInfo,
type NotaRef,
type ReguladorInfo,
} from "./musicxml";

export interface Desenho {
  paginas: string[];
  /** id do elemento SVG -> endereço da nota no MusicXML */
  mapaClique: Map<string, NotaRef>;
  /** endereço da nota -> id do elemento SVG (para destacar) */
  mapaDestaque: Map<string, string>;
  cliqueConfiavel: boolean;
}

export function chaveRef(ref: NotaRef): string {
  return `${ref.parte}:${ref.compasso}:${ref.indice}`;
}

type Toolkit = {
  setOptions: (opcoes: Record<string, unknown>) => boolean;
  loadData: (dados: string) => boolean;
  getPageCount: () => number;
  renderToSVG: (pagina: number) => string;
  getMEI: () => string;
};

let toolkitPromise: Promise<Toolkit> | null = null;

async function carregarToolkit(): Promise<Toolkit> {
  if (!toolkitPromise) {
    toolkitPromise = (async () => {
      const [{ default: criarModulo }, { VerovioToolkit }] = await Promise.all([
        import("verovio/wasm"),
        import("verovio/esm"),
      ]);
      const modulo = await criarModulo();
      return new VerovioToolkit(modulo) as unknown as Toolkit;
    })();
  }
  return toolkitPromise;
}

interface NotaMei {
  id: string;
  pausa: boolean;
  passo: string;
  oitava: string;
  /** pausa de vários compassos desenhada como um símbolo só */
  multipla: boolean;
}

function notasDoMei(mei: string): NotaMei[] {
  const doc = new DOMParser().parseFromString(mei, "text/xml");
  const resultado: NotaMei[] = [];
  const compassos = Array.from(doc.getElementsByTagName("measure"));
  for (const compasso of compassos) {
    const pautas = Array.from(compasso.children).filter(
      (c) => c.tagName === "staff",
    );
    for (const pauta of pautas) {
      const camadas = Array.from(pauta.children).filter(
        (c) => c.tagName === "layer",
      );
      for (const camada of camadas) {
        for (const el of Array.from(camada.getElementsByTagName("*"))) {
          if (el.tagName === "note") {
            resultado.push({
              id: el.getAttribute("xml:id") ?? "",
              pausa: false,
              passo: (el.getAttribute("pname") ?? "").toUpperCase(),
              oitava: el.getAttribute("oct") ?? "",
              multipla: false,
            });
          } else if (el.tagName === "rest" || el.tagName === "mRest") {
            resultado.push({
              id: el.getAttribute("xml:id") ?? "",
              pausa: true,
              passo: "",
              oitava: "",
              multipla: false,
            });
          } else if (el.tagName === "multiRest") {
            resultado.push({
              id: el.getAttribute("xml:id") ?? "",
              pausa: true,
              passo: "",
              oitava: "",
              multipla: true,
            });
          }
        }
      }
    }
  }
  return resultado;
}

const PADRAO_ID_NOTA = /^n-(\d+)-(\d+)-(\d+)$/;

/**
 * Carimba `id="n-parte-compasso-índice"` em cada nota de uma cópia do
 * MusicXML (o guardado não muda) e devolve também os trechos de pausa
 * múltipla: compassos cujas pausas o Verovio desenha como um símbolo
 * só (multiRest, com id próprio dele), para o marcador acender nele
 * durante toda a espera.
 */
function carimbarIds(musicxml: string): {
  xml: string;
  pausasMultiplas: { parte: number; compasso: number; quantidade: number }[];
} {
  const doc = new DOMParser().parseFromString(musicxml, "text/xml");
  const pausasMultiplas: {
    parte: number;
    compasso: number;
    quantidade: number;
  }[] = [];
  const partes = Array.from(doc.getElementsByTagName("part")).filter(
    (p) => p.parentElement?.tagName === "score-partwise",
  );
  partes.forEach((parte, pi) => {
    const compassos = Array.from(parte.children).filter(
      (c) => c.tagName === "measure",
    );
    compassos.forEach((compasso, mi) => {
      for (const attr of Array.from(compasso.children).filter(
        (c) => c.tagName === "attributes",
      )) {
        const estilo = Array.from(attr.children).find(
          (c) => c.tagName === "measure-style",
        );
        const multipla = estilo
          ? Array.from(estilo.children).find(
              (c) => c.tagName === "multiple-rest",
            )
          : undefined;
        const quantidade = Number(multipla?.textContent);
        if (quantidade > 1) {
          pausasMultiplas.push({ parte: pi, compasso: mi, quantidade });
        }
      }
      Array.from(compasso.children)
        .filter((c) => c.tagName === "note")
        .forEach((nota, ni) => {
          nota.setAttribute("id", `n-${pi}-${mi}-${ni}`);
        });
    });
  });
  // ordem do MEI: compasso a compasso, pauta a pauta
  pausasMultiplas.sort(
    (a, b) => a.compasso - b.compasso || a.parte - b.parte,
  );
  return { xml: new XMLSerializer().serializeToString(doc), pausasMultiplas };
}


/**
 * Arcada sempre acima da haste/cabeça da nota (pedido do Kauan): o
 * Verovio põe o sinal acima da pauta, mas em nota de haste longa para
 * cima o sinal cai encostado no meio da haste. Aqui, depois do
 * desenho, cada sinal de arcada (glifos E610/E612) que não estiver
 * claramente acima da ponta da haste e da cabeça é levantado até
 * ficar acima das duas, com folga. Só o desenho muda; o MusicXML
 * guardado não muda.
 */
function translateDe(el: Element | null): [number, number] | null {
  const m = /translate\((-?[\d.]+)[, ]+(-?[\d.]+)\)/.exec(
    el?.getAttribute("transform") ?? "",
  );
  return m ? [Number(m[1]), Number(m[2])] : null;
}

function levantarArcadasDoc(doc: Document): boolean {
  const translate = translateDe;
  let mudou = false;
  // nota solta e acorde: no acorde, a arcada da primeira nota é
  // filha direta do g.chord (não do g.note), e a haste/cabeças são
  // do conjunto — sem tratar o acorde, essa arcada ficava no meio
  // da haste e sem clique (bug relatado pelo Kauan)
  for (const nota of Array.from(doc.querySelectorAll("g.note, g.chord"))) {
    const cabecas = Array.from(nota.querySelectorAll("g.notehead > use"))
      .map((uso) => translate(uso))
      .filter((pos): pos is [number, number] => pos !== null);
    if (cabecas.length === 0) continue;
    let topo = Math.min(...cabecas.map((pos) => pos[1]));
    for (const haste of Array.from(nota.querySelectorAll("g.stem > path"))) {
      const d = haste.getAttribute("d") ?? "";
      const ys = Array.from(d.matchAll(/[ML]([\d.]+) ([\d.]+)/g)).map((m) =>
        Number(m[2]),
      );
      if (ys.length > 0) topo = Math.min(topo, ...ys);
    }
    // Só arcada (⊓/∨) e staccato sobem acima da cabeça/haste —
    // staccato acima da figura, sem confundir com o ponto de
    // aumento ao lado da cabeça. Acento/marcato/tenuto/
    // staccatissimo ficam do lado em que o Verovio os pôs (lado da
    // cabeça: haste para cima, acento > embaixo da pauta). Levantar
    // tudo juntava o acento com a arcada ∨ do mesmo lado e os dois
    // viravam a mesma coisa, de ponta-cabeça (Marcha Imperial).
    let levantados = 0;
    for (const uso of Array.from(nota.querySelectorAll("g.artic > use"))) {
      const href =
        uso.getAttribute("xlink:href") ?? uso.getAttribute("href") ?? "";
      const glifo = /#([A-Z0-9]+)-/.exec(href)?.[1] ?? "";
      if (!["E610", "E612", "E4A2", "E4A3"].includes(glifo)) continue;
      const pos = translate(uso);
      if (!pos) continue;
      // a origem do glifo é a base do sinal; ele precisa terminar
      // acima da ponta da haste/cabeça, com folga; sinais empilhados
      // sobem um degrau cada um para não se sobrepor
      const alvo = topo - 90 - levantados * 170;
      if (pos[1] > alvo) {
        levantados++;
        const transform = uso.getAttribute("transform") ?? "";
        uso.setAttribute(
          "transform",
          transform.replace(
            /translate\((-?[\d.]+)[, ]+(-?[\d.]+)\)/,
            `translate(${pos[0]}, ${alvo})`,
          ),
        );
        mudou = true;
      }
    }
  }
  return mudou;
}

// ---------- sinais clicáveis na folha ----------
//
// No modo Editar, todo sinal desenhado precisa ser clicável de
// verdade: arcada, fermata, vírgula, ligadura, arco, acidente, ponto,
// articulação e dinâmica. O Verovio desenha articulação/acidente/
// ponto dentro do grupo da nota e fermata/vírgula/ligadura/arco/
// dinâmica como irmãos no compasso, com o id do MEI. Aqui anotamos
// cada sinal no SVG com data-sinal + data-nota (a nota dona, no
// formato n-parte-compasso-índice) e um alvo de toque generoso e
// invisível em volta do glifo, para o dedo acertar no celular.
// Só o desenho muda; o MusicXML guardado não muda.

export type TipoSinalDesenho =
  | "arcada-baixo"
  | "arcada-cima"
  | "fermata"
  | "respiracao"
  | "staccato"
  | "staccatissimo"
  | "caesura"
  | "acento"
  | "tenuto"
  | "marcato"
  | "articulacao"
  | "acidente"
  | "ponto"
  | "ligadura"
  | "arco"
  | "ornamento"
  | "glissando"
  | "dinamica"
  | "salto"
  | "regulador-crescendo"
  | "regulador-diminuendo";

/** Glifo SMuFL da articulação -> tipo do sinal. */
const SINAL_POR_GLIFO: Record<string, TipoSinalDesenho> = {
  E610: "arcada-baixo",
  E612: "arcada-cima",
  E4A0: "acento",
  E4A1: "acento",
  E4A2: "staccato",
  E4A3: "staccato",
  E4A6: "staccatissimo",
  E4A7: "staccatissimo",
  E4D1: "caesura",
  E4A4: "tenuto",
  E4A5: "tenuto",
  E4AC: "marcato",
  E4AD: "marcato",
};

interface MapasSinais {
  /** id do MEI -> nota dona (fermata) */
  fermata: Map<string, string>;
  /** id do MEI -> nota dona (vírgula de respiração) */
  respiro: Map<string, string>;
  /** id do MEI -> notas das pontas (ligadura/arco) */
  arco: Map<string, { inicio: string; fim: string }>;
  /** id do MEI -> chave da dinâmica "parte:compasso:direção" */
  dinamica: Map<string, string>;
  /** id do MEI -> chave do regulador (chaveRegulador) */
  regulador: Map<string, string>;
}

function idNota(ref: NotaRef): string {
  return `n-${ref.parte}-${ref.compasso}-${ref.indice}`;
}

/**
 * Liga os sinais que o MEI guarda fora da nota (fermata, vírgula,
 * ligadura, arco, dinâmica) à nota/dinâmica do MusicXML. Fermata e
 * arco/ligadura trazem startid/endid exatos; vírgula e dinâmica vêm
 * com pauta (staff) e tempo (tstamp), conferidos contra as notas com
 * vírgula e as dinâmicas conhecidas, na ordem.
 */
function mapasSinaisDoMei(
  mei: string,
  notas: NotaInfo[],
  dinamicas: DinamicaInfo[],
  reguladores: ReguladorInfo[] = [],
): MapasSinais {
  const mapas: MapasSinais = {
    fermata: new Map(),
    respiro: new Map(),
    arco: new Map(),
    dinamica: new Map(),
    regulador: new Map(),
  };
  const doc = new DOMParser().parseFromString(mei, "text/xml");
  if (doc.getElementsByTagName("parsererror").length > 0) return mapas;

  // fim de cada nota em tempos dentro do compasso, por voz
  const fimDaNota = new Map<string, number>();
  const cursor = new Map<string, number>();
  for (const nota of notas) {
    const chaveVoz = `${nota.ref.parte}:${nota.ref.compasso}:${nota.voz}`;
    const inicio = cursor.get(chaveVoz) ?? 0;
    const duracao = nota.duracao / nota.divisions;
    fimDaNota.set(chaveRef(nota.ref), inicio + duracao);
    if (!nota.acorde) cursor.set(chaveVoz, inicio + duracao);
  }
  const comRespiro = notas.filter((n) => n.respiro);
  const respiroUsado = new Set<string>();
  const dinamicaUsada = new Set<string>();
  const reguladorUsado = new Set<string>();
  const chaveDinamica = (d: DinamicaInfo) =>
    `${d.parte}:${d.compasso}:${d.direcao}`;

  const compassosMei = Array.from(doc.getElementsByTagName("measure"));
  compassosMei.forEach((compasso, mi) => {
    for (const el of Array.from(compasso.children)) {
      const id = el.getAttribute("xml:id") ?? "";
      if (!id) continue;
      if (el.tagName === "fermata") {
        const inicio = (el.getAttribute("startid") ?? "").replace(/^#/, "");
        if (PADRAO_ID_NOTA.test(inicio)) mapas.fermata.set(id, inicio);
      } else if (
        el.tagName === "slur" ||
        el.tagName === "tie" ||
        el.tagName === "gliss"
      ) {
        const inicio = (el.getAttribute("startid") ?? "").replace(/^#/, "");
        const fim = (el.getAttribute("endid") ?? "").replace(/^#/, "");
        if (PADRAO_ID_NOTA.test(inicio) && PADRAO_ID_NOTA.test(fim)) {
          mapas.arco.set(id, { inicio, fim });
        }
      } else if (el.tagName === "breath") {
        const parte = Number(el.getAttribute("staff") ?? "1") - 1;
        const tstamp = Number(el.getAttribute("tstamp") ?? "NaN");
        // tstamp da vírgula = fim da nota em tempos + 0,9 (conferido
        // no Verovio: nota de 1 tempo no início -> tstamp 1.9)
        const candidatas = comRespiro.filter(
          (n) =>
            !respiroUsado.has(chaveRef(n.ref)) &&
            n.ref.compasso === mi &&
            n.ref.parte === parte,
        );
        const casada =
          candidatas.find(
            (n) =>
              Math.abs((fimDaNota.get(chaveRef(n.ref)) ?? -99) + 0.9 - tstamp) <
              0.26,
          ) ?? candidatas[0];
        if (casada) {
          respiroUsado.add(chaveRef(casada.ref));
          mapas.respiro.set(id, idNota(casada.ref));
        }
      } else if (el.tagName === "dynam") {
        const parte = Number(el.getAttribute("staff") ?? "1") - 1;
        const valor = (el.textContent ?? "").trim();
        const candidatas = dinamicas.filter(
          (d) => !dinamicaUsada.has(chaveDinamica(d)) && d.compasso === mi,
        );
        const casada =
          candidatas.find((d) => d.parte === parte && d.valor === valor) ??
          candidatas.find((d) => d.valor === valor) ??
          candidatas.find((d) => d.parte === parte) ??
          candidatas[0];
        if (casada) {
          dinamicaUsada.add(chaveDinamica(casada));
          mapas.dinamica.set(id, chaveDinamica(casada));
        }
      } else if (el.tagName === "hairpin") {
        // regulador: pauta (staff) é a parte âncora + 1, form é
        // cres/dim e o elemento mora no compasso inicial
        const parte = Number(el.getAttribute("staff") ?? "1") - 1;
        const tipo =
          el.getAttribute("form") === "dim" ? "diminuendo" : "crescendo";
        const candidatas = reguladores.filter(
          (r) =>
            !reguladorUsado.has(chaveRegulador(r)) &&
            r.compassoInicio === mi &&
            r.tipo === tipo,
        );
        const casado =
          candidatas.find((r) => r.parte === parte) ?? candidatas[0];
        if (casado) {
          reguladorUsado.add(chaveRegulador(casado));
          mapas.regulador.set(id, chaveRegulador(casado));
        }
      }
    }
  });
  return mapas;
}

const NS_SVG = "http://www.w3.org/2000/svg";

/** Alvo de toque invisível e generoso em volta de um glifo. */
function alvoCircular(
  doc: Document,
  cx: number,
  cy: number,
  raio: number,
): Element {
  const circulo = doc.createElementNS(NS_SVG, "circle");
  circulo.setAttribute("class", "sinal-alvo");
  circulo.setAttribute("cx", String(Math.round(cx)));
  circulo.setAttribute("cy", String(Math.round(cy)));
  circulo.setAttribute("r", String(raio));
  circulo.setAttribute("fill", "#000000");
  circulo.setAttribute("fill-opacity", "0");
  circulo.setAttribute("stroke", "none");
  return circulo;
}

const ROTULO_SINAL_DESENHO: Record<TipoSinalDesenho, string> = {
  "arcada-baixo": "Arcada para baixo",
  "arcada-cima": "Arcada para cima",
  fermata: "Fermata",
  respiracao: "Vírgula de respiração",
  staccato: "Staccato",
  staccatissimo: "Staccatissimo",
  caesura: "Cesura",
  acento: "Acento",
  tenuto: "Tenuto",
  marcato: "Marcato",
  articulacao: "Articulação",
  acidente: "Acidente",
  ponto: "Ponto de aumento",
  ligadura: "Ligadura de prolongação",
  arco: "Arco de frase",
  ornamento: "Ornamento",
  glissando: "Glissando",
  dinamica: "Dinâmica",
  salto: "Salto",
  "regulador-crescendo": "Regulador crescendo",
  "regulador-diminuendo": "Regulador diminuendo",
};

function anotarSinal(
  grupo: Element,
  tipo: TipoSinalDesenho,
  nota: string,
  extra?: {
    fim?: string;
    dinamica?: string;
    regulador?: string;
    salto?: string;
    lado?: "above" | "below";
  },
) {
  grupo.classList.add("sinal-clicavel");
  grupo.setAttribute("data-sinal", tipo);
  if (nota) grupo.setAttribute("data-nota", nota);
  if (extra?.fim) grupo.setAttribute("data-nota-fim", extra.fim);
  if (extra?.dinamica) grupo.setAttribute("data-dinamica", extra.dinamica);
  if (extra?.regulador) grupo.setAttribute("data-regulador", extra.regulador);
  if (extra?.salto) grupo.setAttribute("data-salto", extra.salto);
  if (extra?.lado) grupo.setAttribute("data-lado", extra.lado);
  // nome acessível do sinal (compasso da nota dona ou da dinâmica)
  const compasso = nota
    ? Number(PADRAO_ID_NOTA.exec(nota)?.[2] ?? "0") + 1
    : Number(
        extra?.dinamica?.split(":")[1] ??
          extra?.regulador?.split(":")[1] ??
          "0",
      ) + 1;
  grupo.setAttribute("role", "button");
  grupo.setAttribute("tabindex", "-1");
  const NOME_SALTO_DESENHO: Record<string, string> = {
    segno: "Sinal (segno)",
    coda: "Coda",
    "to-coda": "To Coda",
    fine: "Fine",
    dc: "D.C.",
    "dc-fine": "D.C. al Fine",
    "dc-coda": "D.C. al Coda",
    "dc-segno-coda": "D.C. al Segno e poi la Coda",
    ds: "D.S.",
    "ds-fine": "D.S. al Fine",
    "ds-coda": "D.S. al Coda",
  };
  grupo.setAttribute(
    "aria-label",
    `${
      tipo === "salto" && extra?.salto
        ? (NOME_SALTO_DESENHO[extra.salto] ?? "Salto")
        : ROTULO_SINAL_DESENHO[tipo]
    } do compasso ${compasso}`,
  );
}

interface GeometriaPauta {
  esquerda: number;
  direita: number;
  topo: number;
  base: number;
}

/** Linhas da pauta (paths horizontais) de um g.staff do Verovio. */
function geometriaPauta(pauta: Element): GeometriaPauta | null {
  let esquerda = Number.POSITIVE_INFINITY;
  let direita = Number.NEGATIVE_INFINITY;
  let topo = Number.POSITIVE_INFINITY;
  let base = Number.NEGATIVE_INFINITY;
  for (const traco of Array.from(pauta.querySelectorAll(":scope > path"))) {
    const m = /^M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)/.exec(
      traco.getAttribute("d") ?? "",
    );
    if (!m) continue;
    esquerda = Math.min(esquerda, Number(m[1]));
    direita = Math.max(direita, Number(m[3]));
    topo = Math.min(topo, Number(m[2]));
    base = Math.max(base, Number(m[2]));
  }
  if (!Number.isFinite(esquerda) || !Number.isFinite(base)) return null;
  return { esquerda, direita, topo, base };
}

/** Centro horizontal da cabeça da nota desenhada (id n-parte-compasso-índice). */
function centroNotaDesenhada(
  sistema: Element,
  ref: NotaRef | null,
): number | null {
  if (!ref) return null;
  const nota = sistema.querySelector(`g[id="${idNota(ref)}"]`);
  const cabeca =
    translateDe(nota?.querySelector("g.notehead > use") ?? null) ??
    translateDe(nota?.querySelector(":scope > use") ?? null);
  return cabeca ? cabeca[0] + 90 : null;
}

interface CaixaDinamica {
  grupo: Element;
  esquerda: number;
  direita: number;
  centroY: number;
  /** dinâmica escrita acima da pauta (ex.: vocal): não desce para a faixa */
  acimaDaPauta: boolean;
  /** glifos da dinâmica, para reconhecer duplicada de outra pauta */
  assinatura: string;
  /** duplicada idêntica no mesmo ponto: não se desenha sobreposta */
  oculta: boolean;
}

interface SistemaDesenho {
  el: Element;
  compassoMin: number;
  compassoMax: number;
  esquerda: number;
  direita: number;
  topoPautas: number;
  baseUltimaPauta: number;
  espacoPauta: number;
  topoObjetos: number;
  fundoObjetos: number;
  dinamicas: CaixaDinamica[];
  centroFaixa: number | null;
  faixas: { x1: number; x2: number; centroY: number }[];
  fundoFaixa: number;
}

/** Coordenadas Y dos pontos de um caminho SVG (M/L/C/S/Q/T/A/H/V). */
function ysDoCaminho(d: string): number[] {
  const tokens =
    d.match(/[MLHVCSQTAZmlhvcsqtaz]|-?\d*\.?\d+(?:e[-+]?\d+)?/g) ?? [];
  const ys: number[] = [];
  let i = 0;
  let comando = "";
  let x = 0;
  let y = 0;
  while (i < tokens.length) {
    const token = tokens[i] ?? "";
    if (/^[A-Za-z]$/.test(token)) {
      comando = token;
      i++;
      if (comando === "Z" || comando === "z") comando = "";
      continue;
    }
    if (!comando) break;
    const relativo = comando === comando.toLowerCase();
    const tipo = comando.toUpperCase();
    const quantos =
      tipo === "H" || tipo === "V"
        ? 1
        : tipo === "C"
          ? 6
          : tipo === "S" || tipo === "Q"
            ? 4
            : tipo === "A"
              ? 7
              : 2;
    const numeros = tokens.slice(i, i + quantos).map(Number);
    if (numeros.length < quantos || numeros.some((n) => Number.isNaN(n))) {
      break;
    }
    i += quantos;
    const ajusteY = relativo ? y : 0;
    if (tipo === "H") {
      x = relativo ? x + (numeros[0] ?? 0) : (numeros[0] ?? 0);
    } else if (tipo === "V") {
      y = ajusteY + (numeros[0] ?? 0);
      ys.push(y);
    } else if (tipo === "A") {
      x = relativo ? x + (numeros[5] ?? 0) : (numeros[5] ?? 0);
      y = ajusteY + (numeros[6] ?? 0);
      ys.push(y);
    } else {
      // pares (x, y): todos os Y do segmento, inclusive controles
      for (let p = 1; p < quantos; p += 2) {
        ys.push(ajusteY + (numeros[p] ?? 0));
      }
      x = relativo ? x + (numeros[quantos - 2] ?? 0) : (numeros[quantos - 2] ?? 0);
      y = ajusteY + (numeros[quantos - 1] ?? 0);
      if (tipo === "M") comando = relativo ? "l" : "L";
    }
  }
  return ys;
}

/**
 * Extremos verticais do que está desenhado dentro de um grupo
 * (cabeça, haste, feixe, arco, linha suplementar…), sem contar os
 * alvos invisíveis de toque nem dinâmica/regulador. Glifo (use)
 * conta com meia altura em volta da origem.
 */
function extremosY(raiz: Element): { topo: number; fundo: number } | null {
  let topo = Number.POSITIVE_INFINITY;
  let fundo = Number.NEGATIVE_INFINITY;
  const considerar = (valor: number) => {
    if (!Number.isFinite(valor)) return;
    topo = Math.min(topo, valor);
    fundo = Math.max(fundo, valor);
  };
  for (const el of Array.from(
    raiz.querySelectorAll("path, use, ellipse, polyline, line, rect, text"),
  )) {
    if (
      el.classList.contains("sinal-alvo") ||
      el.classList.contains("nota-alvo") ||
      el.closest("g.dynam, g.hairpin")
    ) {
      continue;
    }
    if (el.tagName === "path") {
      for (const valorY of ysDoCaminho(el.getAttribute("d") ?? "")) {
        considerar(valorY);
      }
    } else if (el.tagName === "use") {
      const pos = translateDe(el);
      if (pos) {
        considerar(pos[1] - 120);
        considerar(pos[1] + 120);
      }
    } else if (el.tagName === "ellipse") {
      const cy = Number(el.getAttribute("cy"));
      const ry = Number(el.getAttribute("ry")) || 0;
      considerar(cy - ry);
      considerar(cy + ry);
    } else if (el.tagName === "polyline") {
      const pontos = (el.getAttribute("points") ?? "")
        .trim()
        .split(/[\s,]+/)
        .map(Number);
      for (let p = 1; p < pontos.length; p += 2) considerar(pontos[p] ?? NaN);
    } else if (el.tagName === "line") {
      considerar(Number(el.getAttribute("y1")));
      considerar(Number(el.getAttribute("y2")));
    } else if (el.tagName === "rect") {
      const inicioY = Number(el.getAttribute("y"));
      considerar(inicioY);
      considerar(inicioY + (Number(el.getAttribute("height")) || 0));
    } else if (el.tagName === "text") {
      considerar(Number(el.getAttribute("y")));
    }
  }
  return Number.isFinite(topo) ? { topo, fundo } : null;
}

function caixaDinamica(
  grupo: Element,
  topoPautas: number,
): CaixaDinamica | null {
  const posicoes = Array.from(grupo.querySelectorAll("use"))
    .map((uso) => translateDe(uso))
    .filter((pos): pos is [number, number] => pos !== null);
  if (posicoes.length === 0) return null;
  const esquerda = Math.min(...posicoes.map((pos) => pos[0]));
  // largura aproximada de cada glifo de dinâmica (p, f, m…)
  const direita = Math.max(...posicoes.map((pos) => pos[0])) + 300;
  // a origem do glifo fica perto da linha de base; o centro visual
  // da dinâmica está um pouco acima dela
  const centroY = Math.max(...posicoes.map((pos) => pos[1])) - 170;
  const assinatura = Array.from(grupo.querySelectorAll("use"))
    .map(
      (uso) =>
        uso.getAttribute("xlink:href") ?? uso.getAttribute("href") ?? "",
    )
    .join(" ");
  return {
    grupo,
    esquerda,
    direita,
    centroY,
    acimaDaPauta: centroY < topoPautas - 100,
    assinatura,
    oculta: false,
  };
}

/** Desce/sobe a dinâmica desenhada (glifo + alvo de toque) para a faixa. */
function moverDinamica(caixa: CaixaDinamica, centroAlvo: number) {
  const dy = centroAlvo - caixa.centroY;
  if (Math.abs(dy) < 1) return;
  for (const uso of Array.from(caixa.grupo.querySelectorAll("use"))) {
    const transform = uso.getAttribute("transform") ?? "";
    uso.setAttribute(
      "transform",
      transform.replace(
        /translate\((-?[\d.]+)[, ]+(-?[\d.]+)\)/,
        (_trecho, tx: string, ty: string) =>
          `translate(${tx}, ${Math.round(Number(ty) + dy)})`,
      ),
    );
  }
  for (const alvo of Array.from(
    caixa.grupo.querySelectorAll("circle.sinal-alvo"),
  )) {
    alvo.setAttribute(
      "cy",
      String(Math.round((Number(alvo.getAttribute("cy")) || 0) + dy)),
    );
  }
  caixa.centroY = centroAlvo;
}

/** Geometria de um sistema: pautas, objetos e dinâmicas desenhadas. */
function informacaoSistema(el: Element): SistemaDesenho | null {
  const compassosSistema = Array.from(el.querySelectorAll("g.measure"));
  if (compassosSistema.length === 0) return null;
  let compassoMin = Number.POSITIVE_INFINITY;
  let compassoMax = Number.NEGATIVE_INFINITY;
  for (const nota of Array.from(el.querySelectorAll("g.note, g.rest"))) {
    const m = PADRAO_ID_NOTA.exec(nota.getAttribute("id") ?? "");
    if (!m) continue;
    const compasso = Number(m[2]);
    compassoMin = Math.min(compassoMin, compasso);
    compassoMax = Math.max(compassoMax, compasso);
  }
  if (!Number.isFinite(compassoMin)) return null;
  let esquerda = Number.POSITIVE_INFINITY;
  let direita = Number.NEGATIVE_INFINITY;
  let topoPautas = Number.POSITIVE_INFINITY;
  let baseUltimaPauta = Number.NEGATIVE_INFINITY;
  let espacoPauta = 180;
  for (const compassoEl of compassosSistema) {
    for (const pauta of Array.from(
      compassoEl.querySelectorAll(":scope > g.staff"),
    )) {
      const geometria = geometriaPauta(pauta);
      if (!geometria) continue;
      esquerda = Math.min(esquerda, geometria.esquerda);
      direita = Math.max(direita, geometria.direita);
      topoPautas = Math.min(topoPautas, geometria.topo);
      if (geometria.base >= baseUltimaPauta) {
        baseUltimaPauta = geometria.base;
        if (geometria.base > geometria.topo) {
          espacoPauta = (geometria.base - geometria.topo) / 4;
        }
      }
    }
  }
  if (!Number.isFinite(esquerda) || !Number.isFinite(baseUltimaPauta)) {
    return null;
  }
  // último objeto do sistema: nota grave abaixo da pauta, haste,
  // feixe, arco, ligadura, linha suplementar — o regulador e a
  // dinâmica moram abaixo dele, nunca em cima das notas
  let topoObjetos = topoPautas;
  let fundoObjetos = baseUltimaPauta;
  for (const grupo of Array.from(
    el.querySelectorAll(
      "g.note, g.rest, g.chord, g.beam, g.slur, g.tie, g.stem, " +
        "g.ledgerLines, g.arpeg, g.tuplet, g.octave",
    ),
  )) {
    const extremos = extremosY(grupo);
    if (!extremos) continue;
    topoObjetos = Math.min(topoObjetos, extremos.topo);
    fundoObjetos = Math.max(fundoObjetos, extremos.fundo);
  }
  const dinamicas = Array.from(el.querySelectorAll("g.dynam"))
    .map((grupo) => caixaDinamica(grupo, topoPautas))
    .filter((caixa): caixa is CaixaDinamica => caixa !== null);
  return {
    el,
    compassoMin,
    compassoMax,
    esquerda,
    direita,
    topoPautas,
    baseUltimaPauta,
    espacoPauta,
    topoObjetos,
    fundoObjetos,
    dinamicas,
    centroFaixa: null,
    faixas: [],
    fundoFaixa: 0,
  };
}

/**
 * Centro da faixa de dinâmica/regulador do sistema: abaixo da
 * última pauta e abaixo do último objeto desenhado. Se já há
 * dinâmica abaixo da última pauta, a faixa é a linha dela (quando
 * ela está abaixo dos objetos).
 */
function centroFaixaSistema(sistema: SistemaDesenho, abertura: number): number {
  if (sistema.centroFaixa !== null) return sistema.centroFaixa;
  const minimo = Math.max(
    sistema.baseUltimaPauta + sistema.espacoPauta * 1.9,
    sistema.fundoObjetos + abertura + sistema.espacoPauta * 0.6,
  );
  const abaixo = sistema.dinamicas.filter(
    (din) => !din.acimaDaPauta && din.centroY > sistema.baseUltimaPauta,
  );
  const centro =
    abaixo.length > 0
      ? Math.max(minimo, ...abaixo.map((din) => din.centroY))
      : minimo;
  sistema.centroFaixa = centro;
  return centro;
}

/**
 * Põe na faixa as dinâmicas do trecho do regulador (abertura, meio
 * e fechamento), para o sinal ficar na frente delas na mesma
 * linha. Dinâmica fora do trecho fica onde o Verovio pôs; dinâmica
 * repetida em cada pauta no mesmo ponto (ex.: mf nas 4 vozes) não
 * se desenha empilhada — fica uma, as outras somem só do desenho.
 */
function alinharDinamicasDoTrecho(
  sistema: SistemaDesenho,
  xInicio: number,
  xFim: number,
  centroFaixa: number,
) {
  const margem = sistema.espacoPauta * 2;
  const vistas = new Set<string>();
  for (const din of sistema.dinamicas) {
    if (din.acimaDaPauta || din.oculta) continue;
    if (din.direita < xInicio - margem || din.esquerda > xFim + margem) {
      continue;
    }
    const chave = `${din.assinatura}:${Math.round(din.esquerda / sistema.espacoPauta)}`;
    if (vistas.has(chave)) {
      din.grupo.setAttribute("display", "none");
      din.oculta = true;
      continue;
    }
    vistas.add(chave);
    moverDinamica(din, centroFaixa);
  }
}

/**
 * Se a faixa de dinâmica/regulador invade o sistema seguinte (ou o
 * fim da página), empurra os sistemas de baixo e estica a folha —
 * o sinal nunca fica cortado nem em cima do próximo sistema.
 */
function ajustarEspacoAbaixo(doc: Document, sistemas: SistemaDesenho[]) {
  if (sistemas.length === 0) return;
  const deslocamentos = sistemas.map(() => 0);
  for (let i = 0; i < sistemas.length - 1; i++) {
    const atual = sistemas[i];
    const proximo = sistemas[i + 1];
    if (!atual || !proximo) continue;
    deslocamentos[i + 1] = Math.max(
      deslocamentos[i + 1] ?? 0,
      deslocamentos[i] ?? 0,
    );
    if (atual.fundoFaixa > 0) {
      const necessario =
        atual.fundoFaixa +
        (deslocamentos[i] ?? 0) +
        atual.espacoPauta * 0.8 -
        proximo.topoObjetos;
      if (necessario > (deslocamentos[i + 1] ?? 0)) {
        deslocamentos[i + 1] = necessario;
      }
    }
  }
  sistemas.forEach((sistema, i) => {
    const dy = deslocamentos[i] ?? 0;
    if (dy > 0 && sistema.el.tagName === "g") {
      const transform = sistema.el.getAttribute("transform");
      sistema.el.setAttribute(
        "transform",
        `${transform ? `${transform} ` : ""}translate(0 ${Math.round(dy)})`,
      );
    }
  });
  const raiz = doc.documentElement;
  const partesViewBox = (raiz.getAttribute("viewBox") ?? "")
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (partesViewBox.length !== 4 || partesViewBox.some((n) => !Number.isFinite(n))) {
    return;
  }
  const [vx = 0, vy = 0, vw = 0, vh = 0] = partesViewBox;
  let fundoNecessario = vy + vh + (deslocamentos.at(-1) ?? 0);
  sistemas.forEach((sistema, i) => {
    if (sistema.fundoFaixa > 0) {
      fundoNecessario = Math.max(
        fundoNecessario,
        sistema.fundoFaixa + (deslocamentos[i] ?? 0) + sistema.espacoPauta,
      );
    }
  });
  if (fundoNecessario > vy + vh) {
    raiz.setAttribute(
      "viewBox",
      `${vx} ${vy} ${vw} ${Math.round(fundoNecessario - vy)}`,
    );
  }
}

/**
 * Desenha os reguladores (< e >) por cima do desenho do Verovio.
 * Posição (pedido do Kauan, como no Estudo de corda sol e na
 * referência de dinâmica da UFMA): abaixo do último objeto do
 * sistema — nunca em cima das notas/hastes —, na mesma faixa da
 * dinâmica, começando na frente da dinâmica de abertura e
 * terminando antes da de fechamento (dinâmica no meio abre um
 * vão no sinal). O Verovio não continua o hairpin depois da
 * quebra de sistema/página, então cada sistema que o regulador
 * atravessa ganha o seu segmento, da coluna da primeira nota
 * selecionada à da última, com a abertura interpolada: no >,
 * abertura maior na primeira nota e ponta na última; no <, ponta
 * na primeira e abertura na última. Cada segmento é clicável
 * (mesmo data-regulador). Devolve as chaves dos reguladores
 * desenhados; o hairpin original deles sai da folha para não
 * desenhar dobrado.
 */
function desenharReguladores(
  doc: Document,
  reguladores: ReguladorInfo[],
): Set<string> {
  const desenhados = new Set<string>();
  if (reguladores.length === 0) return desenhados;
  const gruposSistema = Array.from(doc.querySelectorAll("g.system"));
  const recipientes: Element[] =
    gruposSistema.length > 0 ? gruposSistema : [doc.documentElement];
  const sistemas = recipientes
    .map((el) => informacaoSistema(el))
    .filter((sistema): sistema is SistemaDesenho => sistema !== null);
  for (const reg of reguladores) {
    const inicioAbs = reg.compassoInicio + reg.posicaoInicio / 4;
    const fimAbs = reg.compassoFim + reg.posicaoFim / 4;
    const duracao = fimAbs - inicioAbs;
    if (duracao <= 0) continue;
    let segmentos = 0;
    for (const sistema of sistemas) {
      if (
        sistema.compassoMax < reg.compassoInicio ||
        sistema.compassoMin > reg.compassoFim
      ) {
        continue;
      }
      const aberturaCheia = Math.min(
        200,
        Math.max(90, sistema.espacoPauta * 0.85),
      );
      const centroBase = centroFaixaSistema(sistema, aberturaCheia);
      const comecaAqui = reg.compassoInicio >= sistema.compassoMin;
      const terminaAqui = reg.compassoFim <= sistema.compassoMax;
      const xInicio = comecaAqui
        ? (centroNotaDesenhada(sistema.el, reg.refInicio) ??
          sistema.esquerda + 80)
        : sistema.esquerda + 80;
      let xFim = terminaAqui
        ? (centroNotaDesenhada(sistema.el, reg.refFim) ??
          sistema.direita - 80)
        : sistema.direita - 80;
      if (xFim - xInicio < 160) {
        xFim = Math.min(sistema.direita - 40, xInicio + 160);
      }
      if (xFim - xInicio < 60) continue;
      alinharDinamicasDoTrecho(sistema, xInicio, xFim, centroBase);
      // regulador que cruza outro no mesmo trecho desce uma faixa,
      // para os dois não se desenharem um em cima do outro
      let centroY = centroBase;
      while (
        sistema.faixas.some(
          (faixa) =>
            xInicio < faixa.x2 &&
            xFim > faixa.x1 &&
            Math.abs(centroY - faixa.centroY) < aberturaCheia * 2,
        )
      ) {
        centroY += aberturaCheia * 2 + sistema.espacoPauta * 0.4;
      }
      sistema.faixas.push({ x1: xInicio, x2: xFim, centroY });
      sistema.fundoFaixa = Math.max(
        sistema.fundoFaixa,
        centroY + aberturaCheia,
      );
      // na frente da dinâmica: o sinal não atravessa o glifo dela —
      // começa depois da de abertura, termina antes da de
      // fechamento e abre vão em volta de dinâmica no meio
      let intervalos: [number, number][] = [[xInicio, xFim]];
      for (const din of sistema.dinamicas) {
        if (din.acimaDaPauta || din.oculta) continue;
        const corteInicio = din.esquerda - sistema.espacoPauta * 0.5;
        const corteFim = din.direita + sistema.espacoPauta * 0.5;
        intervalos = intervalos.flatMap(([a, b]): [number, number][] => {
          if (corteFim <= a || corteInicio >= b) return [[a, b]];
          const partes: [number, number][] = [];
          if (corteInicio - a >= 50) partes.push([a, corteInicio]);
          if (b - corteFim >= 50) partes.push([corteFim, b]);
          return partes;
        });
      }
      if (intervalos.length === 0) intervalos = [[xInicio, xFim]];
      const fracao = (abs: number) =>
        Math.min(1, Math.max(0, (abs - inicioAbs) / duracao));
      const fracaoInicio = comecaAqui ? 0 : fracao(sistema.compassoMin);
      const fracaoFim = terminaAqui ? 1 : fracao(sistema.compassoMax + 1);
      const aberturaEm = (x: number) => {
        const fracaoTrecho =
          fracaoInicio +
          (fracaoFim - fracaoInicio) * ((x - xInicio) / (xFim - xInicio));
        return reg.tipo === "diminuendo"
          ? aberturaCheia * (1 - fracaoTrecho)
          : aberturaCheia * fracaoTrecho;
      };
      const grupo = doc.createElementNS(NS_SVG, "g");
      grupo.setAttribute("class", "hairpin");
      for (const [a, b] of intervalos) {
        const linhas: [number, number, number, number][] = [
          [a, centroY - aberturaEm(a), b, centroY - aberturaEm(b)],
          [a, centroY + aberturaEm(a), b, centroY + aberturaEm(b)],
        ];
        for (const [x1, y1, x2, y2] of linhas) {
          const alvo = doc.createElementNS(NS_SVG, "path");
          alvo.setAttribute("class", "sinal-alvo");
          alvo.setAttribute("d", `M${Math.round(x1)} ${Math.round(y1)} L${Math.round(x2)} ${Math.round(y2)}`);
          alvo.setAttribute("fill", "none");
          alvo.setAttribute("stroke", "#000000");
          alvo.setAttribute("stroke-opacity", "0");
          alvo.setAttribute("stroke-width", "300");
          alvo.setAttribute("pointer-events", "stroke");
          grupo.appendChild(alvo);
          const linha = doc.createElementNS(NS_SVG, "path");
          linha.setAttribute("d", `M${Math.round(x1)} ${Math.round(y1)} L${Math.round(x2)} ${Math.round(y2)}`);
          linha.setAttribute("fill", "none");
          linha.setAttribute("stroke", "#111111");
          linha.setAttribute("stroke-width", "18");
          linha.setAttribute("stroke-linecap", "square");
          grupo.appendChild(linha);
        }
      }
      anotarSinal(
        grupo,
        reg.tipo === "crescendo"
          ? "regulador-crescendo"
          : "regulador-diminuendo",
        reg.refInicio ? idNota(reg.refInicio) : "",
        {
          fim: reg.refFim ? idNota(reg.refFim) : undefined,
          regulador: chaveRegulador(reg),
        },
      );
      sistema.el.appendChild(grupo);
      segmentos++;
    }
    if (segmentos > 0) desenhados.add(chaveRegulador(reg));
  }
  ajustarEspacoAbaixo(doc, sistemas);
  return desenhados;
}

/**
 * Anota os sinais clicáveis de uma página desenhada e levanta as
 * arcadas acima da haste. Devolve o SVG pronto para a folha.
 */
function processarPagina(
  svg: string,
  mapas: MapasSinais,
  reguladores: ReguladorInfo[] = [],
): string {
  const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (doc.getElementsByTagName("parsererror").length > 0) return svg;
  levantarArcadasDoc(doc);

  // alvo generoso na cabeça da nota/pausa, atrás dos sinais dela
  for (const nota of Array.from(doc.querySelectorAll("g.note, g.rest"))) {
    const notaId = nota.getAttribute("id") ?? "";
    if (!PADRAO_ID_NOTA.test(notaId)) continue;
    const cabeca =
      translateDe(nota.querySelector("g.notehead > use")) ??
      translateDe(nota.querySelector(":scope > use"));
    if (cabeca) {
      const alvo = alvoCircular(doc, cabeca[0] + 90, cabeca[1], 300);
      alvo.setAttribute("class", "nota-alvo");
      nota.insertBefore(alvo, nota.firstChild);
    }
  }

  // Sinais da nota: articulação (arcada, staccato…), acidente e
  // ponto. A nota dona é o g.note/g.rest ancestral; no acorde, a
  // articulação da PRIMEIRA nota é filha direta do g.chord (fora do
  // g.note dela) — era essa arcada desenhada sem clique que o Kauan
  // relatou. No acorde, o sinal solto pertence à primeira nota.
  const donaDoSinal = (grupo: Element): string => {
    const nota = grupo.closest("g.note, g.rest");
    const notaId = nota?.getAttribute("id") ?? "";
    if (PADRAO_ID_NOTA.test(notaId)) return notaId;
    const acorde = grupo.closest("g.chord");
    const primeira = acorde?.querySelector("g.note")?.getAttribute("id") ?? "";
    return PADRAO_ID_NOTA.test(primeira) ? primeira : "";
  };
  for (const artic of Array.from(doc.querySelectorAll("g.artic"))) {
    const notaId = donaDoSinal(artic);
    if (!notaId) continue;
    const uso = artic.querySelector("use");
    if (!uso) continue;
    const href =
      uso.getAttribute("xlink:href") ?? uso.getAttribute("href") ?? "";
    const glifo = /#([A-Z0-9]+)-/.exec(href)?.[1] ?? "";
    const tipo = SINAL_POR_GLIFO[glifo] ?? "articulacao";
    // glifos SMuFL de articulação vêm em pares acima/abaixo
    // (E4A0 acento em cima, E4A1 acento embaixo…): o lado desenhado
    // viaja no clique para o painel poder virar o sinal de lado
    const lado = ["E4A1", "E4A3", "E4A5", "E4A7", "E4AD"].includes(glifo)
      ? ("below" as const)
      : ("above" as const);
    anotarSinal(artic, tipo, notaId, { lado });
    const pos = translateDe(uso);
    if (pos) artic.insertBefore(alvoCircular(doc, pos[0] + 90, pos[1] - 80, 380), artic.firstChild);
  }
  for (const accid of Array.from(doc.querySelectorAll("g.accid"))) {
    // o Verovio emite g.accid vazio (sem glifo) em nota sem acidente:
    // não é sinal, não ganha clique nem nome acessível fantasma
    const uso = accid.querySelector("use");
    if (!uso) continue;
    const notaId = donaDoSinal(accid);
    if (!notaId) continue;
    anotarSinal(accid, "acidente", notaId);
    const pos = translateDe(uso);
    if (pos) accid.insertBefore(alvoCircular(doc, pos[0] + 60, pos[1] - 60, 330), accid.firstChild);
  }
  for (const pontos of Array.from(doc.querySelectorAll("g.dots"))) {
    const notaId = donaDoSinal(pontos);
    if (!notaId) continue;
    anotarSinal(pontos, "ponto", notaId);
    const elipse = pontos.querySelector("ellipse");
    const cx = Number(elipse?.getAttribute("cx"));
    const cy = Number(elipse?.getAttribute("cy"));
    if (!Number.isNaN(cx) && !Number.isNaN(cy)) {
      pontos.insertBefore(alvoCircular(doc, cx, cy, 300), pontos.firstChild);
    }
  }

  // sinais irmãos no compasso, ligados pelo MEI
  const anotarGlifo = (
    seletor: string,
    mapa: Map<string, string>,
    tipo: TipoSinalDesenho,
  ) => {
    for (const grupo of Array.from(doc.querySelectorAll(seletor))) {
      const dona = mapa.get(grupo.getAttribute("id") ?? "");
      if (!dona) continue;
      anotarSinal(grupo, tipo, dona);
      const pos = translateDe(grupo.querySelector("use"));
      if (pos) grupo.insertBefore(alvoCircular(doc, pos[0] + 90, pos[1] - 80, 380), grupo.firstChild);
    }
  };
  anotarGlifo("g.fermata", mapas.fermata, "fermata");
  anotarGlifo("g.breath", mapas.respiro, "respiracao");

  for (const grupo of Array.from(doc.querySelectorAll("g.dynam"))) {
    const chave = mapas.dinamica.get(grupo.getAttribute("id") ?? "");
    if (!chave) continue;
    const [parte = "0", compasso = "0"] = chave.split(":");
    anotarSinal(grupo, "dinamica", "", { dinamica: chave });
    grupo.setAttribute("data-parte", parte);
    grupo.setAttribute("data-compasso", compasso);
    const pos = translateDe(grupo.querySelector("use"));
    if (pos) grupo.insertBefore(alvoCircular(doc, pos[0] + 110, pos[1] - 70, 380), grupo.firstChild);
  }

  // sinais de salto desenhados como direção (segno 𝄋, coda 𝄌,
  // "To Coda", "D.S. al Coda", "Fine"…): clicáveis como qualquer
  // sinal, para selecionar/apagar sem caçar o botão na toolbox.
  // O compasso vem da primeira nota do compasso desenhado.
  const SALTO_POR_TEXTO: Record<string, string> = {
    segno: "segno",
    coda: "coda",
    tocoda: "to-coda",
    fine: "fine",
    dc: "dc",
    dcalfine: "dc-fine",
    dcalcoda: "dc-coda",
    dcalsegnoepoilacoda: "dc-segno-coda",
    ds: "ds",
    dsalfine: "ds-fine",
    dsalcoda: "ds-coda",
  };
  // segno/coda o Verovio desenha como g.repeatMark, texto como g.dir
  for (const grupo of Array.from(
    doc.querySelectorAll("g.dir, g.repeatMark"),
  )) {
    if (grupo.classList.contains("sinal-clicavel")) continue;
    const palavras = (grupo.textContent ?? "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z]/g, "");
    let salto = SALTO_POR_TEXTO[palavras];
    if (!salto) {
      const href =
        grupo.querySelector("use")?.getAttribute("xlink:href") ??
        grupo.querySelector("use")?.getAttribute("href") ??
        "";
      if (href.includes("#E047")) salto = "segno";
      else if (href.includes("#E048")) salto = "coda";
    }
    if (!salto) continue;
    const compassoEl = grupo.closest("g.measure");
    const primeiraNota = compassoEl?.querySelector("g.note, g.rest");
    const notaId = primeiraNota?.getAttribute("id") ?? "";
    if (!PADRAO_ID_NOTA.test(notaId)) continue;
    anotarSinal(grupo, "salto", notaId, { salto });
    const pos = translateDe(grupo.querySelector("use"));
    const textoEl = grupo.querySelector("text");
    const cx = pos ? pos[0] + 90 : Number(textoEl?.getAttribute("x"));
    const cy = pos ? pos[1] - 80 : Number(textoEl?.getAttribute("y"));
    if (Number.isFinite(cx) && Number.isFinite(cy)) {
      grupo.insertBefore(alvoCircular(doc, cx, cy, 380), grupo.firstChild);
    }
  }

  // ligadura e arco: o alvo é o próprio traço, engrossado invisível
  const anotarTraco = (seletor: string, tipo: TipoSinalDesenho) => {
    for (const grupo of Array.from(doc.querySelectorAll(seletor))) {
      const pontas = mapas.arco.get(grupo.getAttribute("id") ?? "");
      if (!pontas) continue;
      anotarSinal(grupo, tipo, pontas.inicio, { fim: pontas.fim });
      for (const traco of Array.from(grupo.querySelectorAll("path"))) {
        const alvo = traco.cloneNode(false) as Element;
        alvo.setAttribute("class", "sinal-alvo");
        alvo.setAttribute("fill", "#000000");
        alvo.setAttribute("fill-opacity", "0");
        alvo.setAttribute("stroke", "#000000");
        alvo.setAttribute("stroke-opacity", "0");
        alvo.setAttribute("stroke-width", "240");
        alvo.setAttribute("pointer-events", "all");
        grupo.insertBefore(alvo, grupo.firstChild);
      }
    }
  };
  anotarTraco("g.tie", "ligadura");
  anotarTraco("g.slur", "arco");
  anotarTraco("g.gliss", "glissando");

  // ornamentos e arpejo moram dentro do grupo da nota (ou do acorde)
  for (const grupo of Array.from(
    doc.querySelectorAll("g.ornam, g.arpeg, g.tremolo"),
  )) {
    const notaId = donaDoSinal(grupo);
    if (!notaId) continue;
    anotarSinal(grupo, "ornamento", notaId);
    const pos = translateDe(grupo.querySelector("use"));
    if (pos) {
      grupo.insertBefore(
        alvoCircular(doc, pos[0] + 90, pos[1] - 80, 380),
        grupo.firstChild,
      );
    }
  }

  // reguladores: desenhamos os segmentos (com continuação após a
  // quebra de sistema) e tiramos o hairpin original do Verovio dos
  // que foram desenhados; o que não deu para redesenhar fica como
  // o Verovio pôs, mas clicável
  const reguladoresDesenhados = desenharReguladores(doc, reguladores);
  for (const grupo of Array.from(doc.querySelectorAll("g.hairpin"))) {
    if (grupo.classList.contains("sinal-clicavel")) continue;
    const chave = mapas.regulador.get(grupo.getAttribute("id") ?? "");
    if (!chave) continue;
    if (reguladoresDesenhados.has(chave)) {
      grupo.remove();
      continue;
    }
    const reg = reguladores.find((r) => chaveRegulador(r) === chave);
    if (!reg) continue;
    anotarSinal(
      grupo,
      reg.tipo === "crescendo"
        ? "regulador-crescendo"
        : "regulador-diminuendo",
      reg.refInicio ? idNota(reg.refInicio) : "",
      {
        fim: reg.refFim ? idNota(reg.refFim) : undefined,
        regulador: chave,
      },
    );
    for (const traco of Array.from(grupo.querySelectorAll("polyline"))) {
      const alvo = traco.cloneNode(false) as Element;
      alvo.setAttribute("class", "sinal-alvo");
      alvo.setAttribute("fill", "none");
      alvo.setAttribute("stroke", "#000000");
      alvo.setAttribute("stroke-opacity", "0");
      alvo.setAttribute("stroke-width", "300");
      alvo.setAttribute("pointer-events", "stroke");
      grupo.insertBefore(alvo, grupo.firstChild);
    }
  }

  return new XMLSerializer().serializeToString(doc);
}

export async function desenhar(
  musicxml: string,
  notas: NotaInfo[],
  escala: number,
  dinamicas: DinamicaInfo[] = [],
  reguladores: ReguladorInfo[] = [],
): Promise<Desenho> {
  const tk = await carregarToolkit();
  tk.setOptions({
    // largura da folha constante; a escala muda o tamanho da notação
    pageWidth: Math.round(63000 / escala),
    pageHeight: 2000,
    scale: escala,
    breaks: "auto",
    adjustPageHeight: true,
    header: "none",
    footer: "none",
    spacingLinear: 0.25,
    spacingNonLinear: 0.6,
  });
  const { xml, pausasMultiplas } = carimbarIds(musicxml);
  const ok = tk.loadData(xml);
  if (!ok) throw new Error("O desenhador não aceitou este MusicXML.");
  const mei = tk.getMEI();
  const mapas = mapasSinaisDoMei(mei, notas, dinamicas, reguladores);
  const totalPaginas = Math.max(1, tk.getPageCount());
  const paginas: string[] = [];
  for (let p = 1; p <= totalPaginas; p++) {
    paginas.push(processarPagina(tk.renderToSVG(p), mapas, reguladores));
  }

  const porChave = new Map(notas.map((n) => [chaveRef(n.ref), n]));
  const meiNotas = notasDoMei(mei);
  const mapaClique = new Map<string, NotaRef>();
  const mapaDestaque = new Map<string, string>();

  // mapa direto pelos ids carimbados, conferindo altura/pausa de cada um
  for (const m of meiNotas) {
    const casamento = PADRAO_ID_NOTA.exec(m.id);
    if (!casamento) continue;
    const ref: NotaRef = {
      parte: Number(casamento[1]),
      compasso: Number(casamento[2]),
      indice: Number(casamento[3]),
    };
    const nota = porChave.get(chaveRef(ref));
    if (!nota) continue;
    const bate = m.pausa
      ? nota.pausa
      : !nota.pausa && m.passo === nota.passo && m.oitava === String(nota.oitava);
    if (!bate) continue;
    mapaClique.set(m.id, ref);
    mapaDestaque.set(chaveRef(ref), m.id);
  }

  // pausas múltiplas: o símbolo único acende para as pausas de todos
  // os compassos que ele cobre (e o clique nele seleciona a primeira)
  const simbolosMultiplos = meiNotas.filter((m) => m.multipla && m.id);
  pausasMultiplas.forEach((trecho, i) => {
    const simbolo = simbolosMultiplos[i];
    if (!simbolo) return;
    let primeira: NotaRef | null = null;
    for (
      let compasso = trecho.compasso;
      compasso < trecho.compasso + trecho.quantidade;
      compasso++
    ) {
      for (const nota of notas) {
        if (
          nota.ref.parte !== trecho.parte ||
          nota.ref.compasso !== compasso ||
          !nota.pausa ||
          mapaDestaque.has(chaveRef(nota.ref))
        ) {
          continue;
        }
        mapaDestaque.set(chaveRef(nota.ref), simbolo.id);
        primeira ??= nota.ref;
      }
    }
    if (primeira && !mapaClique.has(simbolo.id)) {
      mapaClique.set(simbolo.id, primeira);
    }
  });

  // reserva: se os ids não voltarem (versão do desenhador mudou), a
  // conferência antiga por posição ainda serve nas partituras simples
  if (mapaDestaque.size < notas.length / 2) {
    const ordenadas = [...notas].sort(
      (a, b) =>
        a.ref.compasso - b.ref.compasso ||
        a.ref.parte - b.ref.parte ||
        a.ref.indice - b.ref.indice,
    );
    const simples = meiNotas.filter((m) => !m.multipla);
    if (simples.length === ordenadas.length) {
      let confiavel = true;
      for (let i = 0; i < simples.length; i++) {
        const m = simples[i];
        const n = ordenadas[i];
        if (!m || !n || !m.id) {
          confiavel = false;
          break;
        }
        const bate = m.pausa
          ? n.pausa
          : !n.pausa && m.passo === n.passo && m.oitava === String(n.oitava);
        if (!bate) {
          confiavel = false;
          break;
        }
      }
      if (confiavel) {
        mapaClique.clear();
        mapaDestaque.clear();
        simples.forEach((m, i) => {
          const n = ordenadas[i];
          if (!n) return;
          mapaClique.set(m.id, n.ref);
          mapaDestaque.set(chaveRef(n.ref), m.id);
        });
      }
    }
  }

  // o clique é exato onde há mapa; o aviso na tela é só quando uma
  // parte grande das notas ficou sem correspondência no desenho
  const cliqueConfiavel =
    notas.length === 0 || mapaDestaque.size >= notas.length * 0.9;
  return { paginas, mapaClique, mapaDestaque, cliqueConfiavel };
}

/**
 * Desenha a partitura paginada em A4 para imprimir/salvar em PDF:
 * página de 210×297 mm, margem superior maior para o cabeçalho
 * (título, autor, andamento) que o gerador de PDF desenha por cima.
 * Devolve um SVG por página.
 */
export async function desenharParaImpressao(
  musicxml: string,
): Promise<string[]> {
  const tk = await carregarToolkit();
  tk.setOptions({
    pageWidth: 2100,
    pageHeight: 2970,
    scale: 40,
    breaks: "auto",
    adjustPageHeight: false,
    header: "none",
    footer: "none",
    pageMarginTop: 300,
    pageMarginBottom: 170,
    pageMarginLeft: 180,
    pageMarginRight: 180,
    spacingLinear: 0.25,
    spacingNonLinear: 0.6,
  });
  // ids carimbados e reguladores redesenhados também no papel:
  // sem isso o hairpin longo cortava na quebra de sistema no PDF
  const { xml } = carimbarIds(musicxml);
  const ok = tk.loadData(xml);
  if (!ok) throw new Error("O desenhador não aceitou este MusicXML para imprimir.");
  let reguladores: ReguladorInfo[] = [];
  try {
    reguladores = informacoes(analisar(musicxml)).reguladores;
  } catch {
    reguladores = [];
  }
  const mapas = mapasSinaisDoMei(tk.getMEI(), [], [], reguladores);
  const totalPaginas = Math.max(1, tk.getPageCount());
  const paginas: string[] = [];
  for (let p = 1; p <= totalPaginas; p++) {
    paginas.push(processarPagina(tk.renderToSVG(p), mapas, reguladores));
  }
  return paginas;
}
