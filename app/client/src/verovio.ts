// Desenho da partitura com o Verovio (MusicXML -> SVG) e o mapa
// clique -> nota. O Verovio converte para MEI internamente; os ids das
// notas no SVG são os mesmos do MEI, e a ordem estrutural do MEI
// (compasso -> pauta -> camada) corresponde às notas do MusicXML
// ordenadas por (compasso, parte, índice). Conferimos contagem e
// altura de cada nota antes de confiar no clique.
import type { NotaInfo, NotaRef } from "./musicxml";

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
            });
          } else if (el.tagName === "rest" || el.tagName === "mRest") {
            resultado.push({
              id: el.getAttribute("xml:id") ?? "",
              pausa: true,
              passo: "",
              oitava: "",
            });
          }
        }
      }
    }
  }
  return resultado;
}

export async function desenhar(
  musicxml: string,
  notas: NotaInfo[],
  escala: number,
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
  const ok = tk.loadData(musicxml);
  if (!ok) throw new Error("O desenhador não aceitou este MusicXML.");
  const mei = tk.getMEI();
  const totalPaginas = Math.max(1, tk.getPageCount());
  const paginas: string[] = [];
  for (let p = 1; p <= totalPaginas; p++) {
    paginas.push(tk.renderToSVG(p));
  }

  // notas do MusicXML na ordem (compasso, parte, índice)
  const ordenadas = [...notas].sort(
    (a, b) =>
      a.ref.compasso - b.ref.compasso ||
      a.ref.parte - b.ref.parte ||
      a.ref.indice - b.ref.indice,
  );
  const meiNotas = notasDoMei(mei);
  const mapaClique = new Map<string, NotaRef>();
  const mapaDestaque = new Map<string, string>();
  let confiavel = meiNotas.length === ordenadas.length;
  if (confiavel) {
    for (let i = 0; i < meiNotas.length; i++) {
      const m = meiNotas[i];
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
      mapaClique.set(m.id, n.ref);
      mapaDestaque.set(chaveRef(n.ref), m.id);
    }
  }
  if (!confiavel) {
    mapaClique.clear();
    mapaDestaque.clear();
  }
  return { paginas, mapaClique, mapaDestaque, cliqueConfiavel: confiavel };
}
