import {
useEffect,
useMemo,
useRef,
useState,
type ChangeEvent,
type DragEvent,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, bytesToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
AlertTriangle,
BookOpen,
ArrowDown,
ArrowUp,
Camera,
Check,
ChevronLeft,
ChevronRight,
Copy,
Download,
FileMusic,
FileText,
FolderOpen,
GitBranch, ImagePlus,
Layers,
LibraryBig,
Link2,
Loader2,
Lock,
Menu,
MousePointer2,
SlidersHorizontal,
Sparkles,
Music2,
Music4,
PanelLeft,
PencilLine,
Play,
Plus,
Printer,
RefreshCw,
Repeat,
ScanLine,
Search,
Trash2,
Undo2,
Volume2,
GraduationCap,
X,
ZoomIn,
ZoomOut
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
DINAMICAS,
FIGURAS,
ROTULO_BARRA,
aplicarBarra,
aplicarBarrasDeOutra,
aplicarCasa,
barrasDaPartitura,
resumoBarras,
rotuloDivisa,
type TipoBarra,
adicionarDinamica,
chaveRegulador,
criarRegulador,
excluirRegulador,
inverterRegulador,
alteracaoDaArmadura,
definirTipoFiguras,
trocarValorFiguras,
analisar,
editarArmadura,
editarDinamica,
editarFigura,
editarGrau,
editarOitava,
editarSemitons,
editarTitulo,
eventosDeReproducao,
excluirDinamica,
gerarMidi,
agruparValores,
informacoes,
juntarEmQuialtera,
juntarPaginas,
ligarNotas,
midiDaNota,
nomeArquivo,
nomeNota,
nomeQuialtera,
nomeTonalidade,
opcoesQuialtera,
serializar,
TEMPOS_EXTRA_FERMATA,
somaCompasso,
aplicarMarcacao,
marcacoesDaPartitura,
criarArcoFrase,
apagarArcos,
apagarLigaduras,
alternarSinal,
definirSinal,
apagarSinal,
moverSinal,
definirAcidente,
apagarAcidente,
gerarPartituraEmBranco,
inserirNota,
apagarElemento,
apagarSinais,
adicionarCompasso,
duplicarCompasso,
apagarCompasso,
definirAndamento,
definirFormula,
type ConfigPartituraNova,
type SinalFerramenta,
removerMarcacao,
transpor,
type DinamicaInfo,
type ReguladorInfo,
type MarcacaoInfo,
type NotaInfo,
type NotaRef,
type ResultadoFiguras,
type PartituraInfo,
} from "./musicxml";
import {
chaveRef,
desenhar,
type Desenho,
type TipoSinalDesenho,
} from "./verovio";
import {
LIMITE_PAGINAS_PDF,
abrirPdf,
ehPdf,
fecharPdf,
nomeSemExtensao,
paginaParaTranscrever,
type PdfAberto,
} from "./pdf";
import { Player, type ControlePlayer } from "./player";
import { CampoNumerico } from "./campo-numerico";
import { gerarPdfPartitura } from "./impressao";
import { PainelEstudo } from "./estudo";
import { PaginaHinario, SalvarNaBaseHinario } from "./hinario";
import { CriarPartitura } from "./criar";
import {
MoverPeca,
PaginaColecao,
PaginaColecoes,
SeletorDestino,
SeloEditado,
type Colecao,
} from "./colecoes";
import { EXEMPLO_MUSICXML, EXEMPLO_TITULO } from "./assets/exemplo";
import exemploPng from "./assets/hino-1-exemplo.png";

const FIELDS = actionFields<typeof Actions>();

const PASSOS = ["C", "D", "E", "F", "G", "A", "B"];

type Pagina = "transcrever" | "minhas" | "colecoes" | "colecao" | "hinario" | "editar" | "estudo" | "codigo";

const TITULOS_PAGINA: Record<Pagina, string> = {
  transcrever: "Transcrever",
  minhas: "Minhas transcrições",
  colecoes: "Coleções",
  colecao: "Coleção",
  hinario: "Hinário 5",
  editar: "Partitura",
  estudo: "Estudo",
  codigo: "Código e GitHub",
};

/**
 * Os dois modos da tela da partitura, separados a pedido do Kauan:
 * Tocar (player com metrônomo e marcador, clique no compasso pula,
 * sem toolbox) e Editar (só edição, sem player, todo sinal clicável).
 * O último modo usado fica lembrado neste aparelho.
 */
type ModoPartitura = "tocar" | "editar";

/** Sinal desenhado selecionado pelo clique direto na folha. */
interface SinalSelecionado {
  tipo: TipoSinalDesenho;
  /** nota dona do sinal (na dinâmica, a primeira nota do compasso) */
  ref: NotaRef;
  /** outra ponta, em ligadura/arco */
  refFim: NotaRef | null;
  dinamica: DinamicaInfo | null;
  regulador: ReguladorInfo | null;
}

const ROTULO_SINAL: Record<TipoSinalDesenho, string> = {
  "arcada-baixo": "Arcada para baixo ⊓",
  "arcada-cima": "Arcada para cima ∨",
  fermata: "Fermata 𝄐",
  respiracao: "Vírgula de respiração ʼ",
  staccato: "Staccato ·",
  acento: "Acento >",
  tenuto: "Tenuto —",
  marcato: "Marcato ∧",
  articulacao: "Articulação",
  acidente: "Acidente",
  ponto: "Ponto de aumento .",
  ligadura: "Ligadura de prolongação ‿",
  arco: "Arco de frase ⌒",
  dinamica: "Dinâmica",
  "regulador-crescendo": "Regulador < crescendo",
  "regulador-diminuendo": "Regulador > diminuendo",
};

/** Sinais que a ferramenta de sinais sabe pôr/tirar/mover. */
const SINAL_FERRAMENTA: Partial<Record<TipoSinalDesenho, SinalFerramenta>> = {
  "arcada-baixo": "arcada-baixo",
  "arcada-cima": "arcada-cima",
  fermata: "fermata",
  respiracao: "respiracao",
  staccato: "staccato",
  acento: "acento",
  tenuto: "tenuto",
  marcato: "marcato",
};

/** Metadados persistentes da cópia do Hinário 5 aberta. */
interface MetaHinario {
  numero: string;
  compositor: string;
  bpmFaixa: string;
  bpm: number | null;
  tonalidade: string;
  ocasiao: string;
  expressao: string;
  revisaoNivel?: "divergencia" | "incerteza" | null;
  revisaoNota?: string | null;
  baseAtualizadaEm?: string | null;
}

function rotuloPecaHinario(numero: string): string {
  return numero.startsWith("C-") ? `Coro ${numero.slice(2)}` : `Hino ${numero}`;
}

function rotuloBpmHinario(meta: MetaHinario): string {
  return meta.bpmFaixa === "Não confirmado"
    ? "BPM não confirmado"
    : `BPM ${meta.bpmFaixa}`;
}

/** Chips com autor, BPM, tonalidade, ocasião e expressão da peça. */
function ChipsHinario({ meta }: { meta: MetaHinario }) {
  const itens = [
    rotuloPecaHinario(meta.numero),
    `Autor: ${meta.compositor}`,
    rotuloBpmHinario(meta),
    meta.tonalidade,
    meta.ocasiao,
    meta.expressao,
    ...(meta.baseAtualizadaEm
      ? [
          `Base atualizada em ${new Date(meta.baseAtualizadaEm).toLocaleDateString("pt-BR")}`,
        ]
      : []),
  ];
  return (
    <p
      aria-label="Dados da peça do Hinário 5"
      className="mt-2 flex flex-wrap gap-1.5 text-xs text-[var(--dim)]"
    >
      {itens.map((item) => (
        <span
          key={item}
          className="rounded-full bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] px-2.5 py-1 font-medium text-[var(--accent-strong)]"
        >
          {item}
        </span>
      ))}
    </p>
  );
}

/** Marca visível de divergência/incerteza registrada na base. */
function AvisoRevisao({ meta }: { meta: MetaHinario }) {
  if (!meta.revisaoNivel) return null;
  const divergencia = meta.revisaoNivel === "divergencia";
  return (
    <div
      role="alert"
      className={`mt-3 rounded-[var(--radius)] px-4 py-3 text-sm ring-1 ${
        divergencia
          ? "bg-[color-mix(in_srgb,var(--erro)_10%,transparent)] ring-[var(--erro)]"
          : "bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] ring-[var(--accent)]"
      }`}
    >
      <p className="flex items-center gap-2 font-semibold">
        <AlertTriangle
          size={17}
          aria-hidden
          className={divergencia ? "text-[var(--erro)]" : "text-[var(--accent-strong)]"}
        />
        {divergencia
          ? "⚠ Conferir soprano — divergência registrada na base"
          : "◐ Incerteza registrada na base — conferir"}
      </p>
      {meta.revisaoNota && <p className="mt-1">{meta.revisaoNota}</p>}
    </div>
  );
}

interface FotoPreparada {
  base64: string;
  extensao: "jpg" | "png" | "webp";
  preview: string;
  nome: string;
}

function base64DeBuffer(buffer: ArrayBuffer): string {
  return bytesToBase64(new Uint8Array(buffer));
}

async function prepararFoto(arquivo: File): Promise<FotoPreparada> {
  const preview = URL.createObjectURL(arquivo);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(arquivo);
  } catch {
    throw new Error(
      "Não consegui abrir esta imagem. Envie uma foto JPG ou PNG da partitura.",
    );
  }
  const maior = Math.max(bitmap.width, bitmap.height);
  const LIMITE = 2600;
  if (arquivo.type === "image/png" && maior <= LIMITE && arquivo.size < 6_000_000) {
    return {
      base64: base64DeBuffer(await arquivo.arrayBuffer()),
      extensao: "png",
      preview,
      nome: arquivo.name,
    };
  }
  const fator = maior > LIMITE ? LIMITE / maior : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * fator);
  canvas.height = Math.round(bitmap.height * fator);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui preparar a foto neste aparelho.");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new Error("Não consegui preparar a foto neste aparelho.");
  return {
    base64: base64DeBuffer(await blob.arrayBuffer()),
    extensao: "jpg",
    preview,
    nome: arquivo.name,
  };
}

function baixar(conteudo: BlobPart, tipo: string, nome: string) {
  const url = URL.createObjectURL(new Blob([conteudo], { type: tipo }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function formatarData(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function App() {
  const queryClient = useQueryClient();
  const [pagina, setPagina] = useState<Pagina>("transcrever");
  const [menuAberto, setMenuAberto] = useState(false);
  const [menuRecolhido, setMenuRecolhido] = useState(
    () => localStorage.getItem("menu-recolhido") === "sim",
  );
  const [busca, setBusca] = useState("");
  const [arrastando, setArrastando] = useState(false);
  const [foto, setFoto] = useState<FotoPreparada | null>(null);
  const [pdf, setPdf] = useState<PdfAberto | null>(null);
  const [paginasSelecionadas, setPaginasSelecionadas] = useState<number[]>([]);
  const [abrindoPdf, setAbrindoPdf] = useState<{
    feitas: number;
    total: number;
  } | null>(null);
  const [enviandoPdf, setEnviandoPdf] = useState<{
    feitas: number;
    total: number;
  } | null>(null);
  const [erroFinalizarPdf, setErroFinalizarPdf] = useState(false);
  const finalizandoPdfRef = useRef<Set<number>>(new Set());
  const [exemploCarregado, setExemploCarregado] = useState(false);
  // Abrir o app NUNCA retoma transcrição sozinho: o trabalho só roda
  // quando o usuário pede nesta sessão (ou toca em Retomar no aviso
  // discreto de pendência). Nada de spinner fantasma ao abrir.
  const [trabalhoId, setTrabalhoId] = useState<number | null>(null);
  const [pendenciaOferta, setPendenciaOferta] = useState<{
    trabalhoId: number;
    status: "recebendo" | "aguardando" | "pronta";
    tipo: "foto" | "pdf";
    nomeArquivo: string | null;
  } | null>(null);
  const [partituraId, setPartituraId] = useState<number | null>(null);
  const [titulo, setTitulo] = useState("");
  const [xml, setXml] = useState<string | null>(null);
  const [origem, setOrigem] = useState<"foto" | "exemplo" | "pdf" | "hinario" | "importado" | "criada" | null>(null);
  const [selecao, setSelecao] = useState<NotaRef | null>(null);
  // modo Tocar × Editar da tela da partitura (lembra o último)
  const [modoPartitura, setModoPartitura] = useState<ModoPartitura>(() =>
    localStorage.getItem("modo-partitura") === "tocar" ? "tocar" : "editar",
  );
  // sinal desenhado selecionado pelo clique (arcada, fermata…)
  const [sinalSelecionado, setSinalSelecionado] =
    useState<SinalSelecionado | null>(null);
  // zoom da folha (botões +/− e pinça), lembrado neste aparelho
  const [zoomFolha, setZoomFolha] = useState<number>(() => {
    const guardado = Number(localStorage.getItem("zoom-partitura"));
    return guardado >= 1 && guardado <= 3 ? guardado : 1;
  });
  // seleção múltipla para juntar notas (tercina, ligadura, agrupar)
  const [selecoes, setSelecoes] = useState<NotaRef[]>([]);
  const [mensagemJuncao, setMensagemJuncao] = useState<{
    tipo: "ok" | "erro";
    texto: string;
  } | null>(null);
  // toolbox de edição + inserção de notas/pausas/acordes
  const [mensagemFerramenta, setMensagemFerramenta] = useState<{
    tipo: "ok" | "erro";
    texto: string;
  } | null>(null);
  const [modoInserir, setModoInserir] = useState(false);
  // toolbox lateral (estilo CorelDRAW): qual painel está aberto ao
  // lado da folha; null = nenhum, folha ocupando tudo
  const [ferramentaAtiva, setFerramentaAtiva] = useState<
    "nota" | "sinais" | "juntar" | "barras" | "tonalidade" | null
  >(null);
  const [inserirPasso, setInserirPasso] = useState("C");
  const [inserirOitava, setInserirOitava] = useState(4);
  const [inserirFigura, setInserirFigura] = useState("quarter");
  const [inserirPontos, setInserirPontos] = useState(0);
  const [andamentoNovo, setAndamentoNovo] = useState(84);
  const [formulaNova, setFormulaNova] = useState("4/4");
  const [normaisEscolhidos, setNormaisEscolhidos] = useState<{
    reais: number;
    normais: number;
  } | null>(null);
  const [metaHinario, setMetaHinario] = useState<MetaHinario | null>(null);
  // coleções: destino da transcrição, coleção aberta e onde a peça mora
  const [destinoColecaoId, setDestinoColecaoId] = useState<number | null>(null);
  const [colecaoAberta, setColecaoAberta] = useState<Colecao | null>(null);
  const [colecaoDaPeca, setColecaoDaPeca] = useState<{
    id: number;
    nome: string;
    tipo: "usuario" | "hinario";
  } | null>(null);
  const [editadoHinario, setEditadoHinario] = useState(false);
  // Variante nomeada aberta (null = cópia da principal). Variante
  // nunca vira a principal e não carrega marca de incerteza/Editado.
  const [varianteAtual, setVarianteAtual] = useState<{
    id: number;
    nome: string;
  } | null>(null);
  const [confirmarRestaurar, setConfirmarRestaurar] = useState(false);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const [desenho, setDesenho] = useState<Desenho | null>(null);
  const [desenhando, setDesenhando] = useState(false);
  const [erroDesenho, setErroDesenho] = useState<string | null>(null);
  const [escala, setEscala] = useState(42);
  const [historico, setHistorico] = useState<string[]>([]);
  const [sujo, setSujo] = useState(false);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [segundos, setSegundos] = useState(0);
  const [novaDinamica, setNovaDinamica] = useState("mf");
  const [confirmarExcluir, setConfirmarExcluir] = useState<number | null>(null);
  const [ultimoAtalho, setUltimoAtalho] = useState<string | null>(null);
  const [ouvirAoAlterar, setOuvirAoAlterar] = useState(
    () => localStorage.getItem("ouvir-ao-alterar") !== "nao",
  );
  const [loopInicio, setLoopInicio] = useState(1);
  const [loopFim, setLoopFim] = useState(4);
  const [loopAtivo, setLoopAtivo] = useState(true);
  const [metronomo, setMetronomo] = useState(true);
  const [contagemEntrada, setContagemEntrada] = useState(true);
  const [progressivo, setProgressivo] = useState(false);
  const [bpmEstudoInicial, setBpmEstudoInicial] = useState(60);
  const [bpmAlvo, setBpmAlvo] = useState(100);
  const [incrementoBpm, setIncrementoBpm] = useState(4);
  const [repeticoesEstudo, setRepeticoesEstudo] = useState(0);
  const [bpmAtualEstudo, setBpmAtualEstudo] = useState<number | null>(null);
  const [destaqueParte, setDestaqueParte] = useState<number | null>(null);
  const [transposicaoTotal, setTransposicaoTotal] = useState(0);
  const xmlOriginalRef = useRef<string | null>(null);
  const [rolagemAutomatica, setRolagemAutomatica] = useState(
    () => localStorage.getItem("player-acompanhar") !== "nao",
  );
  // player/estudo/MIDI respeitam ritornelos e casas (padrão) ou tocam reto
  const [respeitarRepeticoes, setRespeitarRepeticoes] = useState(
    () => localStorage.getItem("respeitar-repeticoes") !== "nao",
  );
  // ferramenta Barras: divisa/compasso escolhidos (null = segue a nota)
  const [divisaEscolhida, setDivisaEscolhida] = useState<number | null>(null);
  const [casaCompassoEscolhido, setCasaCompassoEscolhido] = useState<number | null>(null);
  const [casaComprimento, setCasaComprimento] = useState(1);
  const [repeticoesExtras, setRepeticoesExtras] = useState<number | null>(null);
  const [mensagemBarras, setMensagemBarras] = useState<{
    tipo: "ok" | "erro";
    texto: string;
  } | null>(null);
  // Checklist do GitHub: fica salvo neste aparelho para não se perder.
  const [passosGithub, setPassosGithub] = useState<boolean[]>(() => {
    try {
      const guardados: unknown = JSON.parse(
        localStorage.getItem("passos-github") ?? "[]",
      );
      return [0, 1, 2].map(
        (i) => Array.isArray(guardados) && guardados[i] === true,
      );
    } catch {
      return [false, false, false];
    }
  });
  const [copiado, setCopiado] = useState<string | null>(null);
  const folhaRef = useRef<HTMLDivElement>(null);
  // caixa rolável da folha (zoom horizontal) e o gesto de pinça
  const caixaFolhaRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(zoomFolha);
  zoomRef.current = zoomFolha;
  const ponteirosRef = useRef(new Map<number, { x: number; y: number }>());
  const pincaRef = useRef<{ distancia: number; zoom: number } | null>(null);
  const arrastoRef = useRef<{
    x: number;
    rolagem: number;
    moveu: boolean;
  } | null>(null);
  const suprimirCliqueAteRef = useRef(0);
  const ultimoSinalRoladoRef = useRef<string | null>(null);
  const rolarParaSelecaoRef = useRef(false);
  const xmlRef = useRef<string | null>(null);
  xmlRef.current = xml;
  const desenhoRef = useRef<Desenho | null>(null);
  desenhoRef.current = desenho;
  const rolagemRef = useRef(rolagemAutomatica);
  rolagemRef.current = rolagemAutomatica;
  const ultimoCompassoRoladoRef = useRef(-1);
  const playerRef = useRef<ControlePlayer | null>(null);
  const previaRef = useRef<{
    ctx: AudioContext;
    osc: OscillatorNode;
  } | null>(null);

  const lista = useQuery({
    queryKey: ["partituras"],
    queryFn: () => api.listarPartituras({}),
  });

  const colecoes = useQuery({
    queryKey: ["colecoes"],
    queryFn: () => api.listarColecoes({}),
  });
  const listaColecoes = colecoes.data?.colecoes ?? [];
  const colecaoAtual =
    listaColecoes.find((c) => c.id === colecaoAberta?.id) ?? colecaoAberta;

  const diario = useQuery({
    queryKey: ["diario-estudo"],
    queryFn: () => api.listarEstudo({}),
  });
  const invalidarDiario = () =>
    void queryClient.invalidateQueries({ queryKey: ["diario-estudo"] });
  const registrarSessao = useMutation({
    mutationFn: (args: { minutos: number; bpm: number | null; nota: string }) =>
      api.registrarSessao({
        partituraId,
        titulo: titulo.trim() || "Partitura",
        trecho: `Compassos ${loopInicio}–${loopFim}`,
        minutos: args.minutos,
        bpmAlcancado: args.bpm,
        nota: args.nota || null,
      }),
    onSuccess: () => { invalidarDiario(); setAviso("Sessão registrada no diário de estudo."); },
    onError: (e) => setErro(e.message),
  });
  const excluirSessao = useMutation({
    mutationFn: (id: number) => api.excluirSessao({ id }),
    onSuccess: invalidarDiario,
    onError: (e) => setErro(e.message),
  });
  const marcarTrecho = useMutation({
    mutationFn: (nota: string) =>
      api.marcarTrechoDificil({
        partituraId,
        titulo: titulo.trim() || "Partitura",
        compassoInicio: loopInicio,
        compassoFim: loopFim,
        nota: nota || null,
      }),
    onSuccess: () => { invalidarDiario(); setAviso("Trecho marcado para revisão no diário."); },
    onError: (e) => setErro(e.message),
  });
  const excluirTrecho = useMutation({
    mutationFn: (id: number) => api.excluirTrechoDificil({ id }),
    onSuccess: invalidarDiario,
    onError: (e) => setErro(e.message),
  });

  const info: PartituraInfo | null = useMemo(() => {
    if (!xml) return null;
    try {
      return informacoes(analisar(xml));
    } catch {
      return null;
    }
  }, [xml]);

  const reproducao = useMemo(() => {
    if (!xml) return null;
    try {
      return eventosDeReproducao(analisar(xml), { respeitarRepeticoes });
    } catch {
      return null;
    }
  }, [xml, respeitarRepeticoes]);

  const barrasInfo = useMemo(() => {
    if (!xml) return null;
    try {
      return barrasDaPartitura(analisar(xml));
    } catch {
      return null;
    }
  }, [xml]);

  const marcacoes: MarcacaoInfo[] = useMemo(() => {
    if (!xml) return [];
    try { return marcacoesDaPartitura(analisar(xml)); } catch { return []; }
  }, [xml]);

  const totalCompassos = info ? Math.max(...info.compassosPorParte, 0) : 0;
  const loopTempos = useMemo(() => {
    if (!reproducao) return { inicio: 0, fim: 0 };
    const ini = Math.min(loopInicio, loopFim) - 1;
    const fimC = Math.max(loopInicio, loopFim) - 1;
    // Trecho na forma tocada: a primeira sequência contínua de compassos
    // tocados dentro do intervalo escolhido. Ritornelo dentro do trecho
    // é respeitado (os compassos repetidos estão na sequência); se um
    // ritornelo apontar para fora do trecho, a sequência para na saída
    // e o loop repete só a parte de dentro, sem quebrar.
    const tocados = reproducao.compassosTocados;
    const comeco = tocados.findIndex((c) => c.compasso === ini);
    if (comeco < 0) {
      const doTrecho = tocados.filter(
        (c) => c.compasso >= ini && c.compasso <= fimC,
      );
      if (doTrecho.length === 0) return { inicio: 0, fim: reproducao.totalTempos };
      return {
        inicio: doTrecho[0]?.inicio ?? 0,
        fim: doTrecho[doTrecho.length - 1]?.fim ?? reproducao.totalTempos,
      };
    }
    let fim = tocados[comeco]?.fim ?? reproducao.totalTempos;
    for (let i = comeco; i < tocados.length; i++) {
      const c = tocados[i];
      if (!c || c.compasso < ini || c.compasso > fimC) break;
      fim = c.fim;
      if (c.compasso === fimC && tocados[i + 1]?.compasso !== undefined) {
        // segue só se a repetição interna continuar dentro do trecho
        const proximo = tocados[i + 1];
        if (!proximo || proximo.compasso < ini || proximo.compasso > fimC) break;
      }
    }
    return { inicio: tocados[comeco]?.inicio ?? 0, fim };
  }, [reproducao, loopInicio, loopFim]);
  const temposPorCompasso = info?.formula
    ? info.formula.numerador * (4 / info.formula.denominador)
    : 4;

  const notaSelecionada = useMemo(() => {
    if (!info || !selecao) return null;
    return (
      info.notas.find(
        (n) =>
          n.ref.parte === selecao.parte &&
          n.ref.compasso === selecao.compasso &&
          n.ref.indice === selecao.indice,
      ) ?? null
    );
  }, [info, selecao]);

  const inicioSelecionada = useMemo(() => {
    if (!reproducao || !selecao) return null;
    const evento = reproducao.eventos.find(
      (e) =>
        e.ref.parte === selecao.parte &&
        e.ref.compasso === selecao.compasso &&
        e.ref.indice === selecao.indice,
    );
    return evento ? evento.inicio : null;
  }, [reproducao, selecao]);

  function irPara(destino: Pagina) {
    setPagina(destino);
    setMenuAberto(false);
    window.scrollTo({ top: 0 });
  }

  function alternarPassoGithub(indice: number) {
    setPassosGithub((atuais) => {
      const novos = atuais.map((feito, i) => (i === indice ? !feito : feito));
      localStorage.setItem("passos-github", JSON.stringify(novos));
      return novos;
    });
  }

  async function copiarTexto(rotulo: string, texto: string) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(rotulo);
      window.setTimeout(() => setCopiado(null), 2500);
    } catch {
      setCopiado(null);
    }
  }

  function abrirPartitura(dados: {
    id: number;
    titulo: string;
    musicxml: string;
    origem: "foto" | "exemplo" | "pdf" | "hinario" | "importado" | "criada";
    updatedAt: string;
    hinario?: MetaHinario | null;
    colecao?: { id: number; nome: string; tipo: "usuario" | "hinario" } | null;
    editadoHinario?: boolean;
    variante?: { id: number; nome: string } | null;
  }) {
    setPartituraId(dados.id);
    setTitulo(dados.titulo);
    setXml(dados.musicxml);
    setOrigem(dados.origem);
    setMetaHinario(dados.hinario ?? null);
    setColecaoDaPeca(dados.colecao ?? null);
    setEditadoHinario(dados.editadoHinario ?? false);
    setVarianteAtual(dados.variante ?? null);
    setConfirmarRestaurar(false);
    setMensagemJuncao(null);
    setMensagemBarras(null);
    setDivisaEscolhida(null);
    setCasaCompassoEscolhido(null);
    setRepeticoesExtras(null);
    setSinalSelecionado(null);
    setHistorico([]);
    setSujo(false);
    setTransposicaoTotal(0);
    xmlOriginalRef.current = null;
    setRepeticoesEstudo(0);
    setBpmAtualEstudo(null);
    setDestaqueParte(null);
    setSalvoEm(dados.updatedAt);
    setErro(null);
    try {
      const inf = informacoes(analisar(dados.musicxml));
      const primeira = inf.notas[0]?.ref ?? null;
      setSelecao(primeira);
      setSelecoes(primeira ? [primeira] : []);
    } catch {
      setSelecao(null);
      setSelecoes([]);
    }
    setFerramentaAtiva(null);
    setMenuRecolhido(true);
    irPara("editar");
  }

  const transcrever = useMutation({
    mutationFn: (f: FotoPreparada) =>
      api.iniciarTranscricao({
        imagemBase64: f.base64,
        extensao: f.extensao,
        colecaoId: destinoColecaoId,
      }),
    onSuccess: (dados) => {
      setTrabalhoId(dados.trabalhoId);
      localStorage.setItem("trabalho-transcricao", String(dados.trabalhoId));
      // Foto já enviada: solta a imagem da memória durante a leitura.
      setFoto(null);
      setErro(null);
      setAviso(null);
    },
    onError: (e) => setErro(e.message),
  });

  // Pendência de uma sessão anterior NÃO roda sozinha ao abrir:
  // vira só um aviso discreto com Retomar / Descartar. O número
  // guardado no aparelho é limpo para não ressuscitar spinner.
  const pendenciaTentadaRef = useRef(false);
  useEffect(() => {
    if (pendenciaTentadaRef.current) return;
    pendenciaTentadaRef.current = true;
    localStorage.removeItem("trabalho-transcricao");
    void api
      .trabalhoPendente({})
      .then(({ trabalho }) => {
        if (trabalho) setPendenciaOferta(trabalho);
      })
      .catch(() => undefined);
  }, []);

  const descartarTrabalho = useMutation({
    mutationFn: (id: number) => api.descartarTrabalho({ trabalhoId: id }),
    onSuccess: (_dados, id) => {
      if (pendenciaOferta?.trabalhoId === id) setPendenciaOferta(null);
      if (trabalhoId === id) {
        setTrabalhoId(null);
        localStorage.removeItem("trabalho-transcricao");
      }
      setErro(null);
    },
    onError: (e) => setErro(e.message),
  });

  function retomarPendencia() {
    if (!pendenciaOferta) return;
    setTrabalhoId(pendenciaOferta.trabalhoId);
    setPendenciaOferta(null);
    irPara("transcrever");
  }

  const statusTrabalho = useQuery({
    queryKey: ["status-transcricao", trabalhoId],
    queryFn: () => api.statusTranscricao({ trabalhoId: trabalhoId ?? 0 }),
    enabled: trabalhoId !== null,
    // Com as páginas do PDF prontas, a resposta traz os MusicXML para
    // juntar; não fica baixando de novo a cada consulta.
    refetchInterval: (query) =>
      query.state.data?.status === "pronta" ? false : 4000,
  });

  /** Junta as páginas lidas do PDF (ou salva uma por página) e abre a edição. */
  async function finalizarPdf(
    dados: NonNullable<typeof statusTrabalho.data>,
    idTrabalho: number,
  ) {
    if (finalizandoPdfRef.current.has(idTrabalho)) return;
    finalizandoPdfRef.current.add(idTrabalho);
    setErroFinalizarPdf(false);
    try {
      const prontas = [...dados.paginasProntas].sort((a, b) => a.ordem - b.ordem);
      const falhas = dados.paginas.filter((p) => p.status === "erro");
      const baseNome = nomeSemExtensao(dados.nomeArquivo ?? "Partitura do PDF");
      const comTitulo = (xmlPagina: string, titulo: string) => {
        try {
          const doc = analisar(xmlPagina);
          editarTitulo(doc, titulo);
          return serializar(doc);
        } catch {
          return xmlPagina;
        }
      };
      const junto = juntarPaginas(prontas.map((p) => p.musicxml));
      let partituras: { titulo: string; musicxml: string }[];
      let aviso: string;
      if (junto) {
        const titulo = (prontas[0]?.titulo?.trim() || baseNome).slice(0, 200);
        partituras = [{ titulo, musicxml: comTitulo(junto, titulo) }];
        aviso = "Transcrição pronta.";
      } else {
        partituras = prontas.map((p) => {
          const titulo = `${baseNome} — página ${p.pagina}`.slice(0, 200);
          return { titulo, musicxml: comTitulo(p.musicxml, titulo) };
        });
        aviso =
          "As páginas lidas tinham números de vozes diferentes, então não juntei numa partitura só: salvei uma transcrição por página, agrupadas pelo nome do PDF no destino escolhido. Abri a primeira para você conferir.";
      }
      if (falhas.length > 0) {
        aviso += ` Atenção: ${falhas.length === 1 ? "a página" : "as páginas"} ${falhas.map((p) => p.pagina).join(", ")} não ${falhas.length === 1 ? "foi lida" : "foram lidas"} pelo motor e ${falhas.length === 1 ? "ficou" : "ficaram"} de fora.`;
      }
      const resultado = await api.finalizarTrabalhoPdf({
        trabalhoId: idTrabalho,
        partituras,
      });
      if (resultado.duplicadosLimpos > 0) {
        aviso += ` Descartei ${resultado.duplicadosLimpos === 1 ? "a outra tentativa duplicada" : `as ${resultado.duplicadosLimpos} tentativas duplicadas`} do mesmo PDF, para não salvar cópias repetidas.`;
      }
      setTrabalhoId(null);
      localStorage.removeItem("trabalho-transcricao");
      abrirPartitura(resultado.partitura);
      setAviso(aviso);
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    } catch (e) {
      setErroFinalizarPdf(true);
      setErro(
        `As páginas foram transcritas, mas não consegui juntar e salvar agora: ${e instanceof Error ? e.message : "erro inesperado"}. Toque em “Tentar juntar de novo”.`,
      );
    } finally {
      finalizandoPdfRef.current.delete(idTrabalho);
    }
  }

  useEffect(() => {
    const dados = statusTrabalho.data;
    if (!dados || trabalhoId === null) return;
    if (dados.status === "pronta" && dados.partitura) {
      setTrabalhoId(null);
      localStorage.removeItem("trabalho-transcricao");
      abrirPartitura(dados.partitura);
      setAviso("Transcrição pronta.");
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    } else if (
      dados.status === "pronta" &&
      dados.tipo === "pdf" &&
      dados.paginasProntas.length > 0
    ) {
      void finalizarPdf(dados, trabalhoId);
    } else if (dados.status === "recebendo" && !enviandoPdf) {
      // Recarregou a página no meio do envio: as imagens das páginas
      // estavam só neste aparelho, então o trabalho não continua sozinho.
      setTrabalhoId(null);
      localStorage.removeItem("trabalho-transcricao");
      setErro(
        "O envio das páginas do PDF foi interrompido. Escolha o PDF de novo e toque em Transcrever.",
      );
    } else if (dados.status === "erro") {
      setTrabalhoId(null);
      localStorage.removeItem("trabalho-transcricao");
      setErro(
        dados.erro ??
          "A transcrição falhou. Tente de novo com uma foto reta e bem iluminada.",
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusTrabalho.data, trabalhoId]);

  const carregarExemplo = useMutation({
    mutationFn: () =>
      api.criarPartitura({
        titulo: EXEMPLO_TITULO,
        musicxml: EXEMPLO_MUSICXML,
        origem: "exemplo",
      }),
    onSuccess: (dados) => {
      setExemploCarregado(true);
      void fecharPdf(pdf);
      setPdf(null);
      setPaginasSelecionadas([]);
      setFoto({
        base64: "",
        extensao: "png",
        preview: exemploPng,
        nome: "hino-1-exemplo.png (página do exemplo)",
      });
      abrirPartitura(dados);
      setAviso(null);
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    },
    onError: (e) => setErro(e.message),
  });

  async function transcreverExemploDeVerdade() {
    try {
      const resposta = await fetch(exemploPng);
      const blob = await resposta.blob();
      setPagina("transcrever");
      transcrever.mutate({
        base64: base64DeBuffer(await blob.arrayBuffer()),
        extensao: "png",
        preview: exemploPng,
        nome: "hino-1-exemplo.png",
      });
    } catch {
      setErro("Não consegui ler a imagem do exemplo neste aparelho.");
    }
  }

  const abrirSalva = useMutation({
    mutationFn: (id: number) => api.obterPartitura({ id }),
    onSuccess: (dados) => {
      abrirPartitura(dados);
      setAviso(null);
    },
    onError: (e) => setErro(e.message),
  });

  const abrirHinario = useMutation({
    mutationFn: (numero: string) => api.abrirHinario({ numero }),
    onSuccess: (dados) => {
      abrirPartitura(dados);
      setAviso(null);
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["hinario"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
    },
    onError: (e) => setErro(e.message),
  });

  const abrirVariante = useMutation({
    mutationFn: (varianteId: number) =>
      api.abrirVarianteHinario({ varianteId }),
    onSuccess: (dados) => {
      abrirPartitura(dados);
      setAviso(
        `Variante “${dados.variante.nome}” aberta. Ela não troca a principal${
          dados.hinario?.revisaoNivel
            ? " nem carrega a marca de incerteza dela"
            : ""
        }.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["hinario"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
    },
    onError: (e) => setErro(e.message),
  });

  const excluir = useMutation({
    mutationFn: (id: number) => api.excluirPartitura({ id }),
    onSuccess: (_dados, id) => {
      setConfirmarExcluir(null);
      if (id === partituraId) {
        setPartituraId(null);
        setXml(null);
        setSelecao(null);
        setSelecoes([]);
        setMetaHinario(null);
        setColecaoDaPeca(null);
        setEditadoHinario(false);
        setVarianteAtual(null);
        setDesenho(null);
        if (pagina === "editar") setPagina("minhas");
      }
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
      void queryClient.invalidateQueries({ queryKey: ["hinario"] });
    },
    onError: (e) => setErro(e.message),
  });

  const salvar = useMutation({
    mutationFn: (args: { id: number; titulo: string; musicxml: string }) =>
      api.salvarPartitura(args),
    onSuccess: (dados, args) => {
      setSalvoEm(dados.updatedAt);
      setEditadoHinario(dados.editadoHinario);
      if (xmlRef.current === args.musicxml) setSujo(false);
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
      void queryClient.invalidateQueries({ queryKey: ["hinario"] });
    },
    onError: (e) => setErro(`Não consegui salvar: ${e.message}`),
  });

  const restaurarOriginal = useMutation({
    mutationFn: (id: number) => api.restaurarOriginalHinario({ id }),
    onSuccess: (dados) => {
      setConfirmarRestaurar(false);
      abrirPartitura(dados);
      setAviso(
        `${dados.titulo} restaurado ao original da biblioteca. A marca ✎ Editado saiu; diário e trechos marcados foram preservados.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
      void queryClient.invalidateQueries({ queryKey: ["hinario"] });
    },
    onError: (e) => setErro(e.message),
  });

  const transcrevendo =
    transcrever.isPending || trabalhoId !== null || enviandoPdf !== null;

  useEffect(() => {
    if (!transcrevendo) return;
    setSegundos(0);
    const t = setInterval(() => setSegundos((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [transcrevendo]);

  // desenha a folha sempre que o MusicXML ou o zoom muda
  useEffect(() => {
    if (!xml || !info) {
      setDesenho(null);
      return;
    }
    let cancelado = false;
    setDesenhando(true);
    const t = setTimeout(() => {
      desenhar(xml, info.notas, escala, info.dinamicas, info.reguladores)
        .then((d) => {
          if (cancelado) return;
          setDesenho(d);
          setErroDesenho(null);
        })
        .catch((e: unknown) => {
          if (cancelado) return;
          setDesenho(null);
          setErroDesenho(
            e instanceof Error
              ? e.message
              : "Não consegui desenhar a partitura neste aparelho.",
          );
        })
        .finally(() => {
          if (!cancelado) setDesenhando(false);
        });
    }, 120);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
  }, [xml, info, escala]);

  // destaca a nota selecionada na folha (também ao voltar para a página)
  useEffect(() => {
    const folha = folhaRef.current;
    if (!folha) return;
    folha
      .querySelectorAll("g.nota-selecionada")
      .forEach((g) => g.classList.remove("nota-selecionada"));
    folha
      .querySelectorAll("g.nota-multiselecionada")
      .forEach((g) => g.classList.remove("nota-multiselecionada"));
    folha
      .querySelectorAll("g.sinal-selecionado")
      .forEach((g) => g.classList.remove("sinal-selecionado"));
    if (sinalSelecionado) {
      const seletor = sinalSelecionado.regulador
        ? `g.sinal-clicavel[data-regulador="${chaveRegulador(sinalSelecionado.regulador)}"]`
        : sinalSelecionado.dinamica
          ? `g.sinal-clicavel[data-sinal="dinamica"][data-dinamica="${sinalSelecionado.dinamica.parte}:${sinalSelecionado.dinamica.compasso}:${sinalSelecionado.dinamica.direcao}"]`
          : `g.sinal-clicavel[data-sinal="${sinalSelecionado.tipo}"][data-nota="n-${sinalSelecionado.ref.parte}-${sinalSelecionado.ref.compasso}-${sinalSelecionado.ref.indice}"]`;
      // regulador longo tem um segmento por sistema: todos acendem
      folha
        .querySelectorAll(seletor)
        .forEach((g) => g.classList.add("sinal-selecionado"));
    }
    if (desenho) {
      for (const ref of selecoes) {
        const idMulti = desenho.mapaDestaque.get(chaveRef(ref));
        if (idMulti) {
          folha
            .querySelector(`g[id="${CSS.escape(idMulti)}"]`)
            ?.classList.add("nota-multiselecionada");
        }
      }
    }
    if (desenho && selecao) {
      const id = desenho.mapaDestaque.get(chaveRef(selecao));
      if (id) {
        const elemento = folha.querySelector(`g[id="${CSS.escape(id)}"]`);
        elemento?.classList.add("nota-selecionada");
        if (elemento && rolarParaSelecaoRef.current) {
          rolarParaSelecaoRef.current = false;
          elemento.scrollIntoView({
            block: "nearest",
            behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
              .matches
              ? "auto"
              : "smooth",
          });
        }
      }
    }
  }, [desenho, selecao, selecoes, pagina, sinalSelecionado, modoPartitura, ferramentaAtiva]);

  // sinal recém-selecionado não fica atrás do painel fixo embaixo:
  // a folha rola até ele aparecer na faixa visível (virar a arcada
  // não rola de novo, é o mesmo sinal)
  useEffect(() => {
    if (!sinalSelecionado) {
      ultimoSinalRoladoRef.current = null;
      return;
    }
    const chave = sinalSelecionado.regulador
      ? `regulador:${chaveRegulador(sinalSelecionado.regulador)}`
      : sinalSelecionado.dinamica
        ? `dinamica:${sinalSelecionado.dinamica.parte}:${sinalSelecionado.dinamica.compasso}:${sinalSelecionado.dinamica.direcao}`
        : `${sinalSelecionado.ref.parte}:${sinalSelecionado.ref.compasso}:${sinalSelecionado.ref.indice}`;
    if (ultimoSinalRoladoRef.current === chave) return;
    ultimoSinalRoladoRef.current = chave;
    const folha = folhaRef.current;
    const elemento = folha?.querySelector("g.sinal-selecionado");
    if (!elemento) return;
    const caixa = elemento.getBoundingClientRect();
    if (caixa.bottom > window.innerHeight - 300 || caixa.top < 190) {
      window.scrollBy({
        top: caixa.top - 220,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
          .matches
          ? "auto"
          : "smooth",
      });
    }
  }, [sinalSelecionado, desenho]);

  // salvamento automático das edições
  useEffect(() => {
    if (!sujo || !partituraId || !xml) return;
    const t = setTimeout(() => {
      salvar.mutate({
        id: partituraId,
        titulo: titulo.trim() || "Partitura transcrita",
        musicxml: xml,
      });
    }, 1600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sujo, partituraId, xml, titulo]);

  // colar imagem ou PDF (Ctrl+V) na página de transcrição
  useEffect(() => {
    if (pagina !== "transcrever") return;
    function aoColar(evento: ClipboardEvent) {
      const arquivo = Array.from(evento.clipboardData?.files ?? []).find(
        (f) => f.type.startsWith("image/") || ehPdf(f),
      );
      if (arquivo) void receberArquivo(arquivo);
    }
    window.addEventListener("paste", aoColar);
    return () => window.removeEventListener("paste", aoColar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pagina]);

  // Esc fecha o menu do celular
  useEffect(() => {
    if (!menuAberto) return;
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key === "Escape") setMenuAberto(false);
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [menuAberto]);

  function aplicarEdicao(mutator: (doc: Document) => void) {
    if (!xml) return;
    const doc = analisar(xml);
    mutator(doc);
    const novo = serializar(doc);
    setHistorico((h) => [...h.slice(-49), xml]);
    setXml(novo);
    setSujo(true);
    if (metaHinario && !varianteAtual) setEditadoHinario(true);
  }

  function desfazer() {
    const anterior = historico[historico.length - 1];
    if (!anterior) return;
    setHistorico((h) => h.slice(0, -1));
    setXml(anterior);
    setSujo(true);
    setSinalSelecionado(null);
    setMensagemJuncao(null);
  }

  async function receberArquivo(arquivo: File) {
    setErro(null);
    if (/\.(musicxml|xml)$/i.test(arquivo.name)) {
      await importarMusicXml(arquivo);
      return;
    }
    if (ehPdf(arquivo)) {
      setAbrindoPdf({ feitas: 0, total: 0 });
      try {
        const aberto = await abrirPdf(arquivo, (feitas, total) =>
          setAbrindoPdf({ feitas, total }),
        );
        await fecharPdf(pdf);
        setPdf(aberto);
        setFoto(null);
        setExemploCarregado(false);
        const legiveis = aberto.paginas
          .filter((p) => p.miniatura !== null)
          .map((p) => p.numero);
        setPaginasSelecionadas(legiveis.slice(0, LIMITE_PAGINAS_PDF));
        if (legiveis.length > LIMITE_PAGINAS_PDF) {
          setAviso(
            `PDF com ${aberto.totalPaginas} páginas aberto. Selecionei as primeiras ${LIMITE_PAGINAS_PDF} (limite por vez, de 1 a 2 minutos de leitura por página) — ajuste a seleção nas miniaturas.`,
          );
        } else if (legiveis.length < aberto.totalPaginas) {
          setAviso(
            `PDF aberto com ${aberto.totalPaginas} páginas; ${aberto.totalPaginas - legiveis.length} não renderizaram e ficaram fora da seleção. Confira as miniaturas e toque em Transcrever.`,
          );
        } else {
          setAviso(
            aberto.totalPaginas === 1
              ? "PDF de 1 página aberto. Toque em Transcrever para o motor ler a página."
              : `PDF com ${aberto.totalPaginas} páginas aberto, todas selecionadas. Desmarque as que não quer e toque em Transcrever.`,
          );
        }
      } catch (e) {
        setErro(
          e instanceof Error ? e.message : "Não consegui abrir este PDF.",
        );
      } finally {
        setAbrindoPdf(null);
      }
      return;
    }
    try {
      const preparada = await prepararFoto(arquivo);
      await fecharPdf(pdf);
      setPdf(null);
      setPaginasSelecionadas([]);
      setFoto(preparada);
      setExemploCarregado(false);
      setAviso(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui abrir a foto.");
    }
  }

  function alternarPaginaPdf(numero: number) {
    setPaginasSelecionadas((atuais) => {
      if (atuais.includes(numero)) {
        return atuais.filter((n) => n !== numero);
      }
      if (atuais.length >= LIMITE_PAGINAS_PDF) {
        setAviso(
          `Limite de ${LIMITE_PAGINAS_PDF} páginas por vez (1 a 2 minutos de leitura por página). Desmarque uma página para escolher outra.`,
        );
        return atuais;
      }
      return [...atuais, numero].sort((a, b) => a - b);
    });
  }

  async function transcreverPdf() {
    if (!pdf || paginasSelecionadas.length === 0 || transcrevendo) return;
    const escolhidas = [...paginasSelecionadas].sort((a, b) => a - b);
    setErro(null);
    setErroFinalizarPdf(false);
    setEnviandoPdf({ feitas: 0, total: escolhidas.length });
    let idTrabalho: number | null = null;
    try {
      const inicio = await api.iniciarTranscricaoPdf({
        nomeArquivo: pdf.nome,
        paginas: escolhidas,
        colecaoId: destinoColecaoId,
      });
      idTrabalho = inicio.trabalhoId;
      setTrabalhoId(idTrabalho);
      localStorage.setItem("trabalho-transcricao", String(idTrabalho));
      for (const [indice, numero] of escolhidas.entries()) {
        const imagem = await paginaParaTranscrever(pdf, numero);
        await api.enviarPaginaPdf({
          trabalhoId: idTrabalho,
          ordem: indice + 1,
          imagemBase64: imagem.base64,
          extensao: imagem.extensao,
        });
        setEnviandoPdf({ feitas: indice + 1, total: escolhidas.length });
      }
      await api.comecarMotorPdf({ trabalhoId: idTrabalho });
      // Páginas já enviadas: fecha o PDF e solta as miniaturas para
      // não segurar memória durante os minutos de leitura do motor
      // (tela resetando no meio era o sintoma). O resultado volta
      // pelo trabalho, sem precisar do arquivo aberto.
      void fecharPdf(pdf);
      setPdf(null);
      setPaginasSelecionadas([]);
      setAviso(
        escolhidas.length === 1
          ? "Página do PDF recebida. A inteligência está lendo em segundo plano — pode levar de 1 a 2 minutos. Quando ficar pronta, a edição abre sozinha."
          : `PDF recebido: ${escolhidas.length} páginas para ler, de 1 a 2 minutos por página (total estimado de ${escolhidas.length} a ${escolhidas.length * 2} minutos). O progresso aparece abaixo e, quando terminar, as páginas são juntadas e a edição abre sozinha.`,
      );
    } catch (e) {
      if (idTrabalho !== null) {
        setTrabalhoId(null);
        localStorage.removeItem("trabalho-transcricao");
      }
      setErro(
        e instanceof Error
          ? e.message
          : "Não consegui enviar as páginas do PDF. Tente de novo.",
      );
    } finally {
      setEnviandoPdf(null);
    }
  }

  async function aoEscolherFoto(evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    evento.target.value = "";
    if (arquivo) await receberArquivo(arquivo);
  }

  function aoSoltarArquivo(evento: DragEvent) {
    evento.preventDefault();
    setArrastando(false);
    const arquivo = Array.from(evento.dataTransfer.files).find(
      (f) =>
        f.type.startsWith("image/") ||
        ehPdf(f) ||
        /\.(musicxml|xml)$/i.test(f.name),
    );
    if (arquivo) void receberArquivo(arquivo);
    else
      setErro(
        "Solte uma foto da partitura (JPG ou PNG), um PDF ou um arquivo MusicXML.",
      );
  }

  /** Troca entre Tocar e Editar, lembrando o último modo neste aparelho. */
  function trocarModo(modo: ModoPartitura) {
    setModoPartitura(modo);
    setUltimoAtalho(null);
    try {
      localStorage.setItem("modo-partitura", modo);
    } catch {
      // sem armazenamento neste aparelho: vale nesta tela
    }
    if (modo === "editar") {
      // sem player no modo Editar: para a reprodução e limpa o marcador
      playerRef.current?.parar();
    } else {
      setSinalSelecionado(null);
    }
  }

  // --- zoom da folha: botões +/− e pinça, mantendo o ponto focado ---

  function aplicarZoom(novoZoom: number, focoX?: number, focoY?: number) {
    const alvo = Math.min(3, Math.max(1, novoZoom));
    const caixa = caixaFolhaRef.current;
    const atual = zoomRef.current;
    if (Math.abs(alvo - atual) < 0.001) return;
    // ponto do conteúdo sob o foco, para ele ficar parado na tela
    let conteudoX: number | null = null;
    let conteudoY: number | null = null;
    let fx = 0;
    let fy = 0;
    if (caixa) {
      const ret = caixa.getBoundingClientRect();
      fx = (focoX ?? ret.left + ret.width / 2) - ret.left;
      fy = focoY ?? Math.min(ret.top + ret.height / 2, window.innerHeight / 2);
      conteudoX = (caixa.scrollLeft + fx) / atual;
      conteudoY = (fy - ret.top) / atual;
    }
    zoomRef.current = alvo;
    setZoomFolha(alvo);
    try {
      localStorage.setItem("zoom-partitura", String(alvo));
    } catch {
      // sem armazenamento neste aparelho: vale nesta tela
    }
    requestAnimationFrame(() => {
      const caixaAgora = caixaFolhaRef.current;
      if (!caixaAgora || conteudoX === null || conteudoY === null) return;
      caixaAgora.scrollLeft = conteudoX * alvo - fx;
      const ret = caixaAgora.getBoundingClientRect();
      const deslocamento = ret.top + conteudoY * alvo - fy;
      if (Math.abs(deslocamento) > 1) window.scrollBy(0, deslocamento);
    });
  }

  function zoomPorBotao(fator: number) {
    const caixa = caixaFolhaRef.current;
    if (!caixa) {
      aplicarZoom(zoomRef.current * fator);
      return;
    }
    const ret = caixa.getBoundingClientRect();
    aplicarZoom(
      zoomRef.current * fator,
      ret.left + ret.width / 2,
      Math.min(ret.top + ret.height / 2, window.innerHeight / 2),
    );
  }

  // pinça com dois dedos amplia; um dedo na horizontal arrasta a
  // folha ampliada (na vertical, a rolagem da página continua nativa
  // pelo touch-action: pan-y da caixa)
  function ponteiroNaFolha(evento: React.PointerEvent<HTMLDivElement>) {
    if (evento.pointerType === "mouse") return;
    ponteirosRef.current.set(evento.pointerId, {
      x: evento.clientX,
      y: evento.clientY,
    });
    if (ponteirosRef.current.size === 2) {
      const [a, b] = Array.from(ponteirosRef.current.values());
      if (a && b) {
        pincaRef.current = {
          distancia: Math.hypot(a.x - b.x, a.y - b.y),
          zoom: zoomRef.current,
        };
      }
      arrastoRef.current = null;
      suprimirCliqueAteRef.current = Date.now() + 400;
    } else if (ponteirosRef.current.size === 1) {
      arrastoRef.current = {
        x: evento.clientX,
        rolagem: caixaFolhaRef.current?.scrollLeft ?? 0,
        moveu: false,
      };
    }
  }

  function moverPonteiroNaFolha(evento: React.PointerEvent<HTMLDivElement>) {
    if (evento.pointerType === "mouse") return;
    if (!ponteirosRef.current.has(evento.pointerId)) return;
    ponteirosRef.current.set(evento.pointerId, {
      x: evento.clientX,
      y: evento.clientY,
    });
    if (ponteirosRef.current.size === 2 && pincaRef.current) {
      const [a, b] = Array.from(ponteirosRef.current.values());
      if (!a || !b || pincaRef.current.distancia <= 0) return;
      evento.preventDefault();
      const distancia = Math.hypot(a.x - b.x, a.y - b.y);
      aplicarZoom(
        pincaRef.current.zoom * (distancia / pincaRef.current.distancia),
        (a.x + b.x) / 2,
        (a.y + b.y) / 2,
      );
      suprimirCliqueAteRef.current = Date.now() + 400;
      return;
    }
    if (
      ponteirosRef.current.size === 1 &&
      arrastoRef.current &&
      zoomRef.current > 1
    ) {
      const dx = evento.clientX - arrastoRef.current.x;
      if (Math.abs(dx) > 8) arrastoRef.current.moveu = true;
      if (arrastoRef.current.moveu && caixaFolhaRef.current) {
        caixaFolhaRef.current.scrollLeft = arrastoRef.current.rolagem - dx;
        suprimirCliqueAteRef.current = Date.now() + 250;
      }
    }
  }

  function soltarPonteiroNaFolha(evento: React.PointerEvent<HTMLDivElement>) {
    ponteirosRef.current.delete(evento.pointerId);
    if (ponteirosRef.current.size < 2) pincaRef.current = null;
    if (ponteirosRef.current.size === 0) arrastoRef.current = null;
  }

  function refDeIdNota(id: string | null): NotaRef | null {
    const m = /^n-(\d+)-(\d+)-(\d+)$/.exec(id ?? "");
    if (!m) return null;
    return {
      parte: Number(m[1]),
      compasso: Number(m[2]),
      indice: Number(m[3]),
    };
  }

  /**
   * Sinal desenhado sob o clique/toque. Os alvos invisíveis são
   * generosos e podem se sobrepor (arcada + fermata + vírgula na
   * mesma nota): vale o sinal cujo glifo está mais perto do dedo.
   */
  function sinalSobClique(
    evento: React.MouseEvent<HTMLDivElement>,
  ): SinalSelecionado | null {
    const folha = evento.currentTarget;
    const alvo = evento.target as Element;
    // sinal cujo alvo invisível foi atingido de verdade: ele sempre
    // entra na disputa, mesmo se o toque caiu na borda do alvo, longe
    // do centro do glifo (com zoom, o alvo passa de 40px de raio e o
    // limite antigo descartava o toque — arcada "não selecionável")
    const atingido = alvo.closest("g.sinal-clicavel");
    let melhor: { grupo: Element; distancia: number } | null = null;
    for (const grupo of Array.from(
      folha.querySelectorAll("g.sinal-clicavel"),
    )) {
      const glifo =
        grupo.querySelector("use") ??
        grupo.querySelector("path:not(.sinal-alvo)") ??
        grupo.querySelector("ellipse");
      if (!glifo) continue;
      const ret = glifo.getBoundingClientRect();
      if (ret.width === 0 && ret.height === 0) continue;
      const distancia = Math.hypot(
        evento.clientX - (ret.left + ret.width / 2),
        evento.clientY - (ret.top + ret.height / 2),
      );
      const limite = atingido ? 48 : 28;
      if (
        (distancia <= limite || grupo === atingido) &&
        (!melhor || distancia < melhor.distancia)
      ) {
        melhor = { grupo, distancia };
      }
    }
    if (!melhor) return null;
    const grupo = melhor.grupo;
    const tipo = grupo.getAttribute("data-sinal") as TipoSinalDesenho | null;
    if (!tipo) return null;
    if (tipo === "dinamica") {
      const [parte, compasso, direcao] = (
        grupo.getAttribute("data-dinamica") ?? ""
      )
        .split(":")
        .map(Number);
      const dinamica =
        info?.dinamicas.find(
          (d) =>
            d.parte === parte && d.compasso === compasso && d.direcao === direcao,
        ) ?? null;
      if (!dinamica) return null;
      const primeira =
        info?.notas.find(
          (n) => n.ref.parte === parte && n.ref.compasso === compasso,
        )?.ref ?? { parte: parte ?? 0, compasso: compasso ?? 0, indice: 0 };
      return { tipo, ref: primeira, refFim: null, dinamica, regulador: null };
    }
    if (tipo === "regulador-crescendo" || tipo === "regulador-diminuendo") {
      const chave = grupo.getAttribute("data-regulador") ?? "";
      const regulador =
        info?.reguladores.find((r) => chaveRegulador(r) === chave) ?? null;
      if (!regulador) return null;
      return {
        tipo,
        ref: regulador.refInicio ?? {
          parte: regulador.parte,
          compasso: regulador.compassoInicio,
          indice: 0,
        },
        refFim: regulador.refFim,
        dinamica: null,
        regulador,
      };
    }
    const ref = refDeIdNota(grupo.getAttribute("data-nota"));
    if (!ref) return null;
    return {
      tipo,
      ref,
      refFim: refDeIdNota(grupo.getAttribute("data-nota-fim")),
      dinamica: null,
      regulador: null,
    };
  }

  function clicarNaFolha(evento: React.MouseEvent<HTMLDivElement>) {
    if (!desenho) return;
    // clique que sobra no fim da pinça/arrasto não seleciona nada
    if (Date.now() < suprimirCliqueAteRef.current) return;
    const sinal = sinalSobClique(evento);
    // o mapa é exato nota a nota; onde não há correspondência, o
    // clique simplesmente não seleciona nada
    const alvoNota = (evento.target as Element).closest(
      "g.note, g.rest, g.multiRest",
    );
    const idNotaClicada = alvoNota?.getAttribute("id");
    const refNota = idNotaClicada
      ? (desenho.mapaClique.get(idNotaClicada) ?? null)
      : null;
    const ref = evento.shiftKey ? (refNota ?? sinal?.ref ?? null) : (sinal?.ref ?? refNota);

    // modo Tocar: tocar num compasso pula a reprodução para ele
    if (pagina === "editar" && modoPartitura === "tocar") {
      let compasso = ref?.compasso ?? null;
      if (compasso === null) {
        const grupoCompasso = (evento.target as Element).closest("g.measure");
        if (grupoCompasso) {
          const todos = Array.from(
            evento.currentTarget.querySelectorAll("g.measure"),
          );
          const indice = todos.indexOf(grupoCompasso);
          if (indice >= 0) compasso = indice;
        }
      }
      if (compasso === null) return;
      const notaDoCompasso =
        ref ??
        info?.notas.find((n) => n.ref.compasso === compasso)?.ref ??
        null;
      if (notaDoCompasso) {
        setSelecao(notaDoCompasso);
        setSelecoes([notaDoCompasso]);
      }
      const inicio =
        reproducao?.compassosTocados.find((c) => c.compasso === compasso)
          ?.inicio ??
        reproducao?.eventos.find((e) => e.compasso === compasso)?.inicio ??
        0;
      playerRef.current?.tocarDe(inicio);
      setUltimoAtalho(`Compasso ${compasso + 1} — tocando daqui.`);
      evento.currentTarget.focus({ preventScroll: true });
      return;
    }

    if (!ref) {
      // clique fora das notas e dos sinais (no branco da folha):
      // é um dos dois jeitos de deselecionar — o outro é o Esc.
      // Clicar nas ferramentas e nos painéis nunca deseleciona.
      if (modoPartitura === "editar") limparSelecao();
      return;
    }

    // modo Editar: clique direto no sinal seleciona o sinal; clicar
    // de novo na mesma arcada vira para cima/para baixo
    if (
      pagina === "editar" &&
      modoPartitura === "editar" &&
      sinal &&
      !evento.shiftKey &&
      !modoInserir
    ) {
      evento.preventDefault();
      const ehArcada =
        sinal.tipo === "arcada-baixo" || sinal.tipo === "arcada-cima";
      const mesmaArcada =
        ehArcada &&
        sinalSelecionado !== null &&
        (sinalSelecionado.tipo === "arcada-baixo" ||
          sinalSelecionado.tipo === "arcada-cima") &&
        sinalSelecionado.ref.parte === sinal.ref.parte &&
        sinalSelecionado.ref.compasso === sinal.ref.compasso &&
        sinalSelecionado.ref.indice === sinal.ref.indice;
      setSelecao(sinal.ref);
      // a seleção múltipla fica: selecionar um sinal não deseleciona
      // as notas marcadas com Shift (só Esc ou clique fora limpa)
      setSelecoes((atuais) => (atuais.length > 1 ? atuais : [sinal.ref]));
      setMensagemJuncao(null);
      setDivisaEscolhida(null);
      setCasaCompassoEscolhido(null);
      setRepeticoesExtras(null);
      if (mesmaArcada) {
        virarArcadaSelecionada(sinal);
      } else {
        setSinalSelecionado(sinal);
        setUltimoAtalho(
          ehArcada
            ? `${ROTULO_SINAL[sinal.tipo]} selecionada — clique nela de novo para virar, Delete apaga só o sinal.`
            : `${ROTULO_SINAL[sinal.tipo]} selecionado — Delete apaga só o sinal, sem apagar a nota.`,
        );
      }
      evento.currentTarget.focus({ preventScroll: true });
      return;
    }

    if (modoInserir && !evento.shiftKey && pagina === "editar") {
      // inserir ao clicar: a nota nova entra depois da clicada
      evento.preventDefault();
      setSinalSelecionado(null);
      setSelecao(ref);
      setSelecoes([ref]);
      inserirNaSelecao("depois", false, inserirPasso, inserirOitava, ref);
      evento.currentTarget.focus({ preventScroll: true });
      return;
    }
    if (evento.shiftKey) {
      // seleção múltipla só com Shift+clique (sem botão de modo):
      // marca/desmarca e a seleção fica até Esc ou clique fora
      evento.preventDefault();
      const jaTem = selecoes.some(
        (r) =>
          r.parte === ref.parte &&
          r.compasso === ref.compasso &&
          r.indice === ref.indice,
      );
      const novas = jaTem
        ? selecoes.filter(
            (r) =>
              !(
                r.parte === ref.parte &&
                r.compasso === ref.compasso &&
                r.indice === ref.indice
              ),
          )
        : [...selecoes, ref];
      setSelecoes(novas);
      setSelecao(jaTem ? (novas[novas.length - 1] ?? null) : ref);
      setUltimoAtalho(
        novas.length === 0
          ? "Seleção limpa."
          : `${novas.length} nota${novas.length > 1 ? "s" : ""} selecionada${novas.length > 1 ? "s" : ""} — Esc ou clique fora da partitura limpa.`,
      );
    } else {
      setSinalSelecionado(null);
      setSelecoes([ref]);
      setSelecao(ref);
    }
    setMensagemJuncao(null);
    // a ferramenta Barras passa a mirar a divisa depois desta nota
    setDivisaEscolhida(null);
    setCasaCompassoEscolhido(null);
    setRepeticoesExtras(null);
    // foco na folha: as setas e demais atalhos valem logo em seguida
    evento.currentTarget.focus({ preventScroll: true });
  }

  /** Pinta o marcador do player nas notas que estão soando. */
  function aplicarMarcador(refs: Set<string>) {
    const folha = folhaRef.current;
    const d = desenhoRef.current;
    if (!folha || !d) return;
    const ids = new Set<string>();
    let primeiro: Element | null = null;
    let compassoMinimo = Number.POSITIVE_INFINITY;
    for (const chave of refs) {
      const id = d.mapaDestaque.get(chave);
      if (!id) continue;
      ids.add(id);
      if (!primeiro) {
        primeiro = folha.querySelector(`g[id="${CSS.escape(id)}"]`);
      }
      const compasso = Number(chave.split(":")[1]);
      if (!Number.isNaN(compasso)) {
        compassoMinimo = Math.min(compassoMinimo, compasso);
      }
    }
    folha.querySelectorAll("g.nota-tocando").forEach((g) => {
      if (!ids.has(g.id)) g.classList.remove("nota-tocando");
    });
    ids.forEach((id) => {
      folha
        .querySelector(`g[id="${CSS.escape(id)}"]`)
        ?.classList.add("nota-tocando");
    });
    if (refs.size === 0) {
      ultimoCompassoRoladoRef.current = -1;
      return;
    }
    if (primeiro && rolagemRef.current) {
      const caixa = primeiro.getBoundingClientRect();
      // a pauta que está tocando fica no topo da faixa visível, nunca
      // atrás do player fixo embaixo (no celular ele é alto); com
      // zoom, a nota também pode sair pela lateral da caixa
      const player = document.querySelector(
        '[aria-label="Player da transcrição"]',
      );
      const topoPlayer =
        player?.getBoundingClientRect().top ?? window.innerHeight - 230;
      const caixaFolhaEl = caixaFolhaRef.current;
      const caixaFolha = caixaFolhaEl?.getBoundingClientRect();
      const foraDaLateral = caixaFolha
        ? caixa.left < caixaFolha.left + 8 ||
          caixa.right > caixaFolha.right - 8
        : caixa.left < 0 || caixa.right > window.innerWidth;
      const foraDaFaixa =
        caixa.top < 96 || caixa.bottom > topoPlayer - 8 || foraDaLateral;
      const foraDaTela =
        caixa.bottom < 0 ||
        caixa.top > window.innerHeight ||
        caixa.right < 0 ||
        caixa.left > window.innerWidth;
      // rola ao trocar de compasso; se a nota saiu da tela de vez
      // (rolagem manual no meio da reprodução), traz de volta já
      if (
        foraDaFaixa &&
        (compassoMinimo !== ultimoCompassoRoladoRef.current || foraDaTela)
      ) {
        ultimoCompassoRoladoRef.current = compassoMinimo;
        const comportamento = window.matchMedia(
          "(prefers-reduced-motion: reduce)",
        ).matches
          ? ("auto" as const)
          : ("smooth" as const);
        // topo da faixa visível: abaixo do cabeçalho/barra de modos
        window.scrollBy({ top: caixa.top - 190, behavior: comportamento });
        if (caixaFolhaEl && caixaFolha && foraDaLateral) {
          caixaFolhaEl.scrollBy({
            left:
              caixa.left -
              (caixaFolha.left + caixaFolha.width / 2) +
              caixa.width / 2,
            behavior: comportamento,
          });
        }
      } else if (compassoMinimo !== ultimoCompassoRoladoRef.current) {
        ultimoCompassoRoladoRef.current = compassoMinimo;
      }
    }
  }

  function navegar(delta: number, estenderSelecao = false) {
    if (!info || info.notas.length === 0) return;
    const ordenadas = [...info.notas].sort(
      (a, b) =>
        a.ref.parte - b.ref.parte ||
        a.ref.compasso - b.ref.compasso ||
        a.ref.indice - b.ref.indice,
    );
    const atual = selecao
      ? ordenadas.findIndex(
          (n) =>
            n.ref.parte === selecao.parte &&
            n.ref.compasso === selecao.compasso &&
            n.ref.indice === selecao.indice,
        )
      : -1;
    const proximo =
      ordenadas[
        Math.min(ordenadas.length - 1, Math.max(0, atual + delta))
      ];
    if (proximo) {
      rolarParaSelecaoRef.current = true;
      setSinalSelecionado(null);
      setSelecao(proximo.ref);
      if (estenderSelecao) {
        setSelecoes((atuais) =>
          atuais.some(
            (r) =>
              r.parte === proximo.ref.parte &&
              r.compasso === proximo.ref.compasso &&
              r.indice === proximo.ref.indice,
          )
            ? atuais
            : [...atuais, proximo.ref],
        );
      } else {
        setSelecoes([proximo.ref]);
      }
    }
  }

  /**
   * Prévia de uma nota, com o mesmo envelope sustentado do player:
   * o som dura `duracaoSeg` e termina nele, sem decair no meio.
   * Uma prévia nova corta a anterior, para não empilhar sons.
   */
  function tocarMidi(midi: number, duracaoSeg = 0.5) {
    try {
      const anterior = previaRef.current;
      if (anterior) {
        try {
          anterior.osc.stop();
        } catch {
          // já tinha terminado
        }
        void anterior.ctx.close().catch(() => undefined);
        previaRef.current = null;
      }
      const frequencia = 440 * Math.pow(2, (midi - 69) / 12);
      const AudioCtx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const ganho = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = frequencia;
      const inicio = ctx.currentTime;
      const fim = inicio + duracaoSeg;
      const ataque = Math.min(0.025, duracaoSeg * 0.12);
      const acomodacao = Math.min(0.3, duracaoSeg * 0.35);
      const liberacao = Math.min(0.045, duracaoSeg * 0.2);
      ganho.gain.setValueAtTime(0.0001, inicio);
      ganho.gain.exponentialRampToValueAtTime(0.22, inicio + ataque);
      ganho.gain.exponentialRampToValueAtTime(
        0.22 * 0.88,
        inicio + acomodacao,
      );
      ganho.gain.setValueAtTime(0.22 * 0.88, fim - liberacao);
      ganho.gain.exponentialRampToValueAtTime(0.0001, fim);
      osc.connect(ganho).connect(ctx.destination);
      osc.start(inicio);
      osc.stop(fim);
      previaRef.current = { ctx, osc };
      osc.onended = () => {
        if (previaRef.current?.osc === osc) previaRef.current = null;
        void ctx.close().catch(() => undefined);
      };
    } catch {
      // sem áudio neste aparelho: a edição continua valendo
    }
  }

  function ouvirNota() {
    if (!notaSelecionada || notaSelecionada.pausa) return;
    // a prévia dura o tempo da figura, no andamento da partitura;
    // com fermata, segura o valor + 3 tempos, igual ao player
    const tempos =
      notaSelecionada.duracao / notaSelecionada.divisions +
      (notaSelecionada.fermata ? TEMPOS_EXTRA_FERMATA : 0);
    const bpm = reproducao?.bpm ?? 84;
    tocarMidi(
      midiDaNota(
        notaSelecionada.passo,
        notaSelecionada.alteracao,
        notaSelecionada.oitava,
      ),
      tempos * (60 / bpm),
    );
  }

  // --- edição rápida da altura (botões e teclado usam o mesmo caminho) ---
  // Altura vale para TODAS as notas selecionadas de uma vez (semitom,
  // grau, oitava e acidente), numa edição só — um Ctrl+Z desfaz tudo.
  // Pausa na seleção é ignorada sem quebrar a seleção, e a seleção
  // fica como está depois de aplicar (Esc ou clique fora limpa).

  function notasParaAltura(): NotaInfo[] {
    if (!info) return [];
    const refs = selecoes.length > 0 ? selecoes : selecao ? [selecao] : [];
    const vistas = new Set<string>();
    const notas: NotaInfo[] = [];
    for (const ref of refs) {
      const chave = `${ref.parte}:${ref.compasso}:${ref.indice}`;
      if (vistas.has(chave)) continue;
      vistas.add(chave);
      const nota = info.notas.find(
        (n) =>
          n.ref.parte === ref.parte &&
          n.ref.compasso === ref.compasso &&
          n.ref.indice === ref.indice,
      );
      if (nota && !nota.pausa) notas.push(nota);
    }
    return notas;
  }

  /** Nota de referência p/ rótulo/prévia: a principal, se for nota. */
  function referenciaAltura(notas: NotaInfo[]): NotaInfo | null {
    return (
      notas.find(
        (n) =>
          selecao &&
          n.ref.parte === selecao.parte &&
          n.ref.compasso === selecao.compasso &&
          n.ref.indice === selecao.indice,
      ) ??
      notas[0] ??
      null
    );
  }

  function alturaAposGrau(delta: number, nota: NotaInfo) {
    if (!info) return null;
    const total = PASSOS.indexOf(nota.passo) + delta;
    const passo = PASSOS[((total % 7) + 7) % 7] ?? "C";
    return {
      passo,
      alteracao: alteracaoDaArmadura(info.fifths, passo),
      oitava: nota.oitava + Math.floor(total / 7),
    };
  }

  function moverSemitons(delta: number, rotulo: string) {
    if (!info) return;
    const notas = notasParaAltura();
    const referencia = referenciaAltura(notas);
    if (!referencia) return;
    const midi =
      midiDaNota(referencia.passo, referencia.alteracao, referencia.oitava) +
      delta;
    aplicarEdicao((doc) => {
      for (const nota of notas)
        editarSemitons(doc, nota.ref, delta, nota, info.fifths);
    });
    rolarParaSelecaoRef.current = true;
    setUltimoAtalho(
      notas.length > 1 ? `${rotulo} · ${notas.length} notas` : rotulo,
    );
    if (ouvirAoAlterar) tocarMidi(midi);
  }

  function moverGrau(delta: number, rotulo: string) {
    if (!info) return;
    const notas = notasParaAltura();
    const referencia = referenciaAltura(notas);
    if (!referencia) return;
    const alvo = alturaAposGrau(delta, referencia);
    if (!alvo) return;
    aplicarEdicao((doc) => {
      for (const nota of notas)
        editarGrau(doc, nota.ref, delta, nota, info.fifths);
    });
    rolarParaSelecaoRef.current = true;
    setUltimoAtalho(
      notas.length > 1
        ? `${rotulo} · ${notas.length} notas`
        : `${rotulo} → ${nomeNota(alvo.passo, alvo.alteracao, alvo.oitava)}`,
    );
    if (ouvirAoAlterar)
      tocarMidi(midiDaNota(alvo.passo, alvo.alteracao, alvo.oitava));
  }

  function moverOitava(delta: number, rotulo: string) {
    if (!info) return;
    const notas = notasParaAltura();
    const referencia = referenciaAltura(notas);
    if (!referencia) return;
    aplicarEdicao((doc) => {
      for (const nota of notas)
        editarOitava(doc, nota.ref, delta, nota, info.fifths);
    });
    rolarParaSelecaoRef.current = true;
    setUltimoAtalho(
      notas.length > 1
        ? `${rotulo} oitava · ${notas.length} notas`
        : `${rotulo} → ${nomeNota(
            referencia.passo,
            referencia.alteracao,
            Math.min(9, Math.max(0, referencia.oitava + delta)),
          )}`,
    );
    if (ouvirAoAlterar)
      tocarMidi(
        midiDaNota(
          referencia.passo,
          referencia.alteracao,
          referencia.oitava,
        ) +
          12 * delta,
      );
  }

  // Tipo (som/silêncio) e valor valem para TODAS as figuras
  // selecionadas, e a seleção acompanha o resultado (subdivisão
  // gera figuras novas, empurrão muda o compasso delas).
  function refsSelecionadas(): NotaRef[] {
    return selecoes.length > 0 ? selecoes : selecao ? [selecao] : [];
  }

  function aplicarResultadoFiguras(resultado: ResultadoFiguras | null) {
    if (!resultado) return;
    if (resultado.refPrincipal) setSelecao(resultado.refPrincipal);
    if (resultado.refs.length > 0) setSelecoes(resultado.refs);
    setSinalSelecionado(null);
    rolarParaSelecaoRef.current = true;
  }

  function trocarValorAtual(figura: string | null, pontos: number | null) {
    const refs = refsSelecionadas();
    if (refs.length === 0) return;
    let resultado: ResultadoFiguras | null = null;
    const ok = aplicarFerramenta((doc) => {
      resultado = trocarValorFiguras(doc, refs, figura, pontos, selecao);
      return resultado.mensagem;
    });
    if (ok) aplicarResultadoFiguras(resultado);
  }

  function definirTipoAtual(pausa: boolean) {
    if (!info) return;
    const refs = refsSelecionadas();
    if (refs.length === 0) return;
    let resultado: ResultadoFiguras | null = null;
    const ok = aplicarFerramenta((doc) => {
      resultado = definirTipoFiguras(doc, refs, pausa, selecao, info.fifths);
      return resultado.mensagem;
    });
    if (ok) aplicarResultadoFiguras(resultado);
  }

  function mudarFigura(deltaIndice: number, _rotulo: string) {
    if (!notaSelecionada || !selecao) return;
    const indice = FIGURAS.findIndex((f) => f.valor === notaSelecionada.figura);
    const alvo =
      FIGURAS[Math.min(FIGURAS.length - 1, Math.max(0, indice + deltaIndice))];
    if (!alvo) return;
    if (alvo.valor === notaSelecionada.figura && selecoes.length <= 1) return;
    trocarValorAtual(alvo.valor, null);
  }

  function alternarPonto(_rotulo: string) {
    if (!notaSelecionada || !selecao) return;
    const pontos = (notaSelecionada.pontos + 1) % 3;
    trocarValorAtual(null, pontos);
  }

  function alternarPausaAtual(_rotulo: string) {
    if (!notaSelecionada || !selecao || !info) return;
    definirTipoAtual(!notaSelecionada.pausa);
  }

  // --- juntar notas selecionadas: tercina/quiáltera, ligadura, agrupar ---

  const notasSelecionadas = useMemo(() => {
    if (!info) return [];
    return selecoes
      .map((ref) =>
        info.notas.find(
          (n) =>
            n.ref.parte === ref.parte &&
            n.ref.compasso === ref.compasso &&
            n.ref.indice === ref.indice,
        ),
      )
      .filter((n): n is NonNullable<typeof n> => n !== undefined)
      .sort(
        (a, b) =>
          a.ref.parte - b.ref.parte ||
          a.ref.compasso - b.ref.compasso ||
          a.ref.indice - b.ref.indice,
      );
  }, [info, selecoes]);

  // notas de som na seleção (pausas fora): é nelas que a altura age,
  // mesmo se a figura principal (última clicada) for uma pausa
  const quantidadeNotasAltura =
    notasSelecionadas.filter((n) => !n.pausa).length ||
    (selecoes.length === 0 && notaSelecionada && !notaSelecionada.pausa
      ? 1
      : 0);

  const opcoesDaSelecao = opcoesQuialtera(selecoes.length);
  const normaisDaSelecao =
    normaisEscolhidos &&
    normaisEscolhidos.reais === selecoes.length &&
    opcoesDaSelecao.includes(normaisEscolhidos.normais)
      ? normaisEscolhidos.normais
      : (opcoesDaSelecao[0] ?? 2);

  /** Roda uma operação de juntar; erro de validação não altera nada. */
  function aplicarJuncao(operacao: (doc: Document) => string) {
    if (!xml) return;
    try {
      let mensagem = "";
      aplicarEdicao((doc) => {
        mensagem = operacao(doc);
      });
      setMensagemJuncao({ tipo: "ok", texto: mensagem });
      setUltimoAtalho(mensagem);
    } catch (e) {
      setMensagemJuncao({
        tipo: "erro",
        texto:
          e instanceof Error
            ? e.message
            : "Não consegui juntar as notas selecionadas.",
      });
    }
  }

  function juntarQuialteraSelecionadas() {
    aplicarJuncao((doc) =>
      juntarEmQuialtera(doc, selecoes, normaisDaSelecao),
    );
  }

  function ligarSelecionadas() {
    aplicarJuncao((doc) => ligarNotas(doc, selecoes));
  }

  function agruparSelecionadas() {
    let refAgrupada: NotaRef | null = null;
    aplicarJuncao((doc) => {
      const resultado = agruparValores(doc, selecoes);
      refAgrupada = resultado.ref;
      return resultado.mensagem;
    });
    if (refAgrupada) {
      setSelecao(refAgrupada);
      setSelecoes([refAgrupada]);
    }
  }


  // --- toolbox de edição: arcos, ligaduras, sinais, acidentes,
  // inserir nota/pausa/acorde, apagar (Delete), compassos, andamento ---

  function aplicarFerramenta(operacao: (doc: Document) => string): boolean {
    if (!xml) return false;
    try {
      let mensagem = "";
      aplicarEdicao((doc) => {
        mensagem = operacao(doc);
      });
      setMensagemFerramenta({ tipo: "ok", texto: mensagem });
      setUltimoAtalho(mensagem);
      return true;
    } catch (e) {
      setMensagemFerramenta({
        tipo: "erro",
        texto:
          e instanceof Error ? e.message : "Não consegui aplicar a ferramenta.",
      });
      return false;
    }
  }

  const refsFerramenta = selecoes.length > 0 ? selecoes : selecao ? [selecao] : [];

  function arcoSelecionadas() {
    aplicarFerramenta((doc) => criarArcoFrase(doc, refsFerramenta));
  }
  function apagarArcoSelecionadas() {
    aplicarFerramenta((doc) => apagarArcos(doc, refsFerramenta));
  }
  function apagarLigaduraSelecionadas() {
    aplicarFerramenta((doc) => apagarLigaduras(doc, refsFerramenta));
  }
  /** Regulador < ou > da primeira à última nota selecionada. */
  function reguladorSelecionadas(tipo: "crescendo" | "diminuendo") {
    // a seleção fica depois de aplicar (Esc ou clique fora limpa)
    aplicarFerramenta((doc) => criarRegulador(doc, refsFerramenta, tipo));
  }
  function inverterReguladorSelecionado() {
    const sinal = sinalSelecionado;
    if (!sinal?.regulador) return;
    const regulador = sinal.regulador;
    const ok = aplicarFerramenta((doc) => inverterRegulador(doc, regulador));
    if (ok) {
      const novoTipo =
        regulador.tipo === "crescendo" ? "diminuendo" : "crescendo";
      setSinalSelecionado({
        ...sinal,
        tipo:
          novoTipo === "crescendo"
            ? "regulador-crescendo"
            : "regulador-diminuendo",
        regulador: { ...regulador, tipo: novoTipo },
      });
    }
  }
  function sinalSelecionadas(sinal: SinalFerramenta) {
    aplicarFerramenta((doc) => alternarSinal(doc, refsFerramenta, sinal));
  }
  function acidenteSelecionada(alteracao: number) {
    if (!info) return;
    const notas = notasParaAltura();
    if (notas.length === 0) return;
    aplicarFerramenta((doc) => {
      let mensagem = "";
      for (const nota of notas)
        mensagem = definirAcidente(doc, nota.ref, alteracao, nota, info.fifths);
      return notas.length > 1
        ? `${mensagem.split(" em ")[0]} em ${notas.length} notas selecionadas. Ctrl+Z desfaz.`
        : mensagem;
    });
  }
  function apagarSelecionadas() {
    aplicarFerramenta((doc) => apagarElemento(doc, refsFerramenta));
  }
  function apagarSinaisSelecionadas() {
    aplicarFerramenta((doc) => apagarSinais(doc, refsFerramenta));
  }

  // --- sinal selecionado pelo clique direto na folha (modo Editar) ---

  /** Vira a arcada selecionada para cima/para baixo, salvando sozinho. */
  function virarArcadaSelecionada(sinal: SinalSelecionado) {
    const novoTipo =
      sinal.tipo === "arcada-baixo" ? "arcada-cima" : "arcada-baixo";
    const ok = aplicarFerramenta((doc) =>
      definirSinal(doc, sinal.ref, novoTipo),
    );
    if (ok) setSinalSelecionado({ ...sinal, tipo: novoTipo });
  }

  /** Delete com um sinal selecionado apaga só o sinal, não a nota. */
  function apagarSinalSelecionado() {
    const sinal = sinalSelecionado;
    if (!sinal || !info) return;
    const ferramenta = SINAL_FERRAMENTA[sinal.tipo];
    let ok = false;
    if (ferramenta) {
      ok = aplicarFerramenta((doc) => apagarSinal(doc, sinal.ref, ferramenta));
    } else if (sinal.tipo === "ponto") {
      const nota = info.notas.find(
        (n) =>
          n.ref.parte === sinal.ref.parte &&
          n.ref.compasso === sinal.ref.compasso &&
          n.ref.indice === sinal.ref.indice,
      );
      if (nota && nota.pontos > 0) {
        ok = aplicarFerramenta((doc) => {
          editarFigura(doc, sinal.ref, nota.figura, nota.pontos - 1, nota);
          return "Ponto de aumento apagado. A nota fica, com o valor sem ponto. Ctrl+Z desfaz.";
        });
      }
    } else if (sinal.tipo === "acidente") {
      const nota = info.notas.find(
        (n) =>
          n.ref.parte === sinal.ref.parte &&
          n.ref.compasso === sinal.ref.compasso &&
          n.ref.indice === sinal.ref.indice,
      );
      if (nota) {
        ok = aplicarFerramenta((doc) =>
          apagarAcidente(doc, sinal.ref, nota, info.fifths),
        );
      }
    } else if (sinal.tipo === "ligadura") {
      ok = aplicarFerramenta((doc) => apagarLigaduras(doc, [sinal.ref]));
    } else if (sinal.tipo === "arco") {
      ok = aplicarFerramenta((doc) => apagarArcos(doc, [sinal.ref]));
    } else if (sinal.tipo === "dinamica" && sinal.dinamica) {
      const dinamica = sinal.dinamica;
      aplicarEdicao((doc) => excluirDinamica(doc, dinamica));
      const mensagem = `Dinâmica ${dinamica.valor} do compasso ${dinamica.compasso + 1} apagada. Ctrl+Z desfaz.`;
      setMensagemFerramenta({ tipo: "ok", texto: mensagem });
      setUltimoAtalho(mensagem);
      ok = true;
    } else if (sinal.regulador) {
      const regulador = sinal.regulador;
      ok = aplicarFerramenta((doc) => excluirRegulador(doc, regulador));
    } else if (sinal.tipo === "articulacao") {
      ok = aplicarFerramenta((doc) => apagarSinais(doc, [sinal.ref]));
    }
    if (ok) setSinalSelecionado(null);
  }

  /** Move o sinal selecionado para a nota vizinha da mesma voz. */
  function moverSinalSelecionado(direcao: -1 | 1) {
    const sinal = sinalSelecionado;
    if (!sinal) return;
    const ferramenta = SINAL_FERRAMENTA[sinal.tipo];
    if (!ferramenta) return;
    let novoRef: NotaRef | null = null;
    const ok = aplicarFerramenta((doc) => {
      const resultado = moverSinal(doc, sinal.ref, ferramenta, direcao);
      novoRef = resultado.ref;
      return resultado.mensagem;
    });
    if (ok && novoRef) {
      setSinalSelecionado({ ...sinal, ref: novoRef });
      setSelecao(novoRef);
      setSelecoes([novoRef]);
    }
  }

  function trocarDinamicaSelecionada(valor: string) {
    const sinal = sinalSelecionado;
    if (!sinal?.dinamica) return;
    const dinamica = sinal.dinamica;
    aplicarEdicao((doc) => editarDinamica(doc, dinamica, valor));
    setSinalSelecionado({ ...sinal, dinamica: { ...dinamica, valor } });
    setUltimoAtalho(
      `Dinâmica do compasso ${dinamica.compasso + 1} agora é ${valor}. Salva sozinha; Ctrl+Z desfaz.`,
    );
  }

  function inserirNaSelecao(
    onde: "depois" | "antes" | "substituir" | "acorde",
    pausa = false,
    passo = inserirPasso,
    oitava = inserirOitava,
    alvoRef: NotaRef | null = null,
  ) {
    const refAlvo = alvoRef ?? selecao;
    const notaAlvo = alvoRef
      ? info?.notas.find(
          (n) =>
            n.ref.parte === alvoRef.parte &&
            n.ref.compasso === alvoRef.compasso &&
            n.ref.indice === alvoRef.indice,
        )
      : notaSelecionada;
    if (!refAlvo || !notaAlvo || !info) {
      setMensagemFerramenta({
        tipo: "erro",
        texto: "Selecione uma nota ou pausa da folha para inserir.",
      });
      return;
    }
    let novaRef: NotaRef | null = null;
    aplicarFerramenta((doc) => {
      const resultado = inserirNota(
        doc,
        refAlvo,
        {
          passo,
          alteracao: alteracaoDaArmadura(info.fifths, passo),
          oitava,
          figura: inserirFigura,
          pontos: inserirPontos,
          pausa,
        },
        onde,
        notaAlvo,
        info.fifths,
      );
      novaRef = resultado.ref;
      return resultado.mensagem;
    });
    if (novaRef) {
      setSelecao(novaRef);
      setSelecoes([novaRef]);
      rolarParaSelecaoRef.current = true;
    }
  }

  const criarDoZero = useMutation({
    mutationFn: (config: ConfigPartituraNova) =>
      api.criarPartitura({
        titulo: config.titulo,
        musicxml: gerarPartituraEmBranco(config),
        origem: "criada",
        colecaoId: destinoColecaoId,
      }),
    onSuccess: (dados) => {
      abrirPartitura(dados);
      trocarModo("editar");
      setAviso(
        `“${dados.titulo}” criada do zero e aberta no modo Editar. Selecione uma pausa e troque para figura de SOM no combo da barra ou do painel Nota; salva sozinha. Para ouvir, troque para o modo Tocar.`,
      );
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
    },
    onError: (e) => setErro(`Não consegui criar a partitura: ${e.message}`),
  });

  /** Deseleciona tudo: só Esc, clique fora da partitura ou o botão Limpar. */
  function limparSelecao() {
    setSelecao(null);
    setSelecoes([]);
    setSinalSelecionado(null);
    setMensagemJuncao(null);
  }

  function limparSelecaoMultipla() {
    limparSelecao();
  }

  // --- barras: dupla, final, ritornelo e casas de vez ---

  const divisaAtual =
    divisaEscolhida ??
    (selecao ? selecao.compasso + 1 : (barrasInfo?.totalCompassos ?? 0));
  const barraAtual = barrasInfo?.barras.find((b) => b.divisa === divisaAtual);
  const casaCompassoAtual =
    casaCompassoEscolhido ?? (selecao ? selecao.compasso : 0);
  const casaAtual = barrasInfo?.casas.find(
    (c) => c.compasso === casaCompassoAtual,
  );
  const repeticoesExtrasAtual =
    repeticoesExtras ?? Math.max(1, (barraAtual?.vezes ?? 2) - 1);

  function aplicarBarraEscolhida(tipo: TipoBarra) {
    if (!xml) return;
    try {
      let mensagem = "";
      aplicarEdicao((doc) => {
        mensagem = aplicarBarra(
          doc,
          divisaAtual,
          tipo,
          repeticoesExtrasAtual + 1,
        );
      });
      setMensagemBarras({ tipo: "ok", texto: mensagem });
      setUltimoAtalho(mensagem);
    } catch (e) {
      setMensagemBarras({
        tipo: "erro",
        texto:
          e instanceof Error ? e.message : "Não consegui aplicar a barra.",
      });
    }
  }

  function aplicarCasaEscolhida(numero: string | null) {
    if (!xml) return;
    try {
      let mensagem = "";
      aplicarEdicao((doc) => {
        mensagem = aplicarCasa(
          doc,
          casaCompassoAtual,
          numero,
          casaComprimento,
        );
      });
      setMensagemBarras({ tipo: "ok", texto: mensagem });
      setUltimoAtalho(mensagem);
    } catch (e) {
      setMensagemBarras({
        tipo: "erro",
        texto:
          e instanceof Error ? e.message : "Não consegui marcar a casa.",
      });
    }
  }

  const restaurarBarras = useMutation({
    mutationFn: (numero: string) => api.musicxmlBibliotecaHinario({ numero }),
    onSuccess: (dados) => {
      try {
        let mensagem = "";
        aplicarEdicao((doc) => {
          mensagem = aplicarBarrasDeOutra(doc, dados.musicxml);
        });
        setMensagemBarras({ tipo: "ok", texto: mensagem });
      } catch (e) {
        setMensagemBarras({
          tipo: "erro",
          texto:
            e instanceof Error
              ? e.message
              : "Não consegui copiar as barras da biblioteca.",
        });
      }
    },
    onError: (e) => setMensagemBarras({ tipo: "erro", texto: e.message }),
  });

  /** Importa um arquivo MusicXML (ex.: o que este app exportou). */
  async function importarMusicXml(arquivo: File) {
    try {
      const textoArquivo = await arquivo.text();
      const doc = analisar(textoArquivo);
      const inf = informacoes(doc);
      if (inf.notas.length === 0) {
        throw new Error("Este MusicXML não tem notas para abrir.");
      }
      const tituloImportado = (
        inf.titulo && inf.titulo !== "Partitura transcrita"
          ? inf.titulo
          : arquivo.name.replace(/\.(musicxml|xml)$/i, "")
      ).slice(0, 200);
      const dados = await api.criarPartitura({
        titulo: tituloImportado || "Partitura importada",
        musicxml: serializar(doc),
        origem: "importado",
        colecaoId: destinoColecaoId,
      });
      abrirPartitura(dados);
      const barras = barrasDaPartitura(doc);
      setAviso(
        barras.temRepeticoes
          ? `MusicXML importado com as barras preservadas: ${resumoBarras(barras).join("; ")}. O player respeita os ritornelos e as casas.`
          : "MusicXML importado. Se a partitura tiver ritornelo ou barra dupla que não veio no arquivo, insira na ferramenta Barras da Edição.",
      );
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
    } catch (e) {
      setErro(
        e instanceof Error
          ? `Não consegui importar o MusicXML: ${e.message}`
          : "Não consegui importar o MusicXML.",
      );
    }
  }

  // --- imprimir / salvar em PDF (A4 com cabeçalho, gerado no aparelho) ---

  async function imprimirPdf() {
    const conteudo = xmlComTitulo();
    if (!conteudo || gerandoPdf) return;
    setGerandoPdf(true);
    setErro(null);
    try {
      const pdf = await gerarPdfPartitura(conteudo, {
        titulo: titulo.trim() || "Partitura",
        autor: metaHinario?.compositor ?? null,
        andamento: metaHinario
          ? rotuloBpmHinario(metaHinario)
          : reproducao?.bpm
            ? `♩ = ${reproducao.bpm}`
            : null,
        detalhes: metaHinario
          ? `${rotuloPecaHinario(metaHinario.numero)} do Hinário 5 · ${metaHinario.tonalidade} · ${metaHinario.ocasiao} · ${metaHinario.expressao}`
          : info
            ? nomeTonalidade(info.fifths)
            : null,
      });
      baixar(pdf, "application/pdf", nomeArquivo(titulo, "pdf"));
      setAviso(
        metaHinario
          ? "PDF A4 gerado com título, autor e andamento no cabeçalho. Abra o arquivo baixado para imprimir ou guardar."
          : reproducao?.bpm
            ? "PDF A4 gerado com título e andamento no cabeçalho. Abra o arquivo baixado para imprimir ou guardar."
            : "PDF A4 gerado com o título no cabeçalho. Abra o arquivo baixado para imprimir ou guardar.",
      );
    } catch (e) {
      setErro(
        e instanceof Error
          ? `Não consegui gerar o PDF: ${e.message}`
          : "Não consegui gerar o PDF neste aparelho.",
      );
    } finally {
      setGerandoPdf(false);
    }
  }

  // Atalhos do teclado na tela da partitura. No modo Tocar valem só
  // reprodução e navegação (Espaço/P, ←→, Home/End); os de edição
  // abaixo valem no modo Editar (e na página Estudo), com uma nota
  // selecionada. Delete com um sinal selecionado apaga só o sinal:
  // ↑↓ altura em semitons · Shift+↑↓ oitava · +/− grau da escala ·
  // ←→ nota anterior/próxima · Shift+←→ estende a seleção múltipla ·
  // T tercina/quiáltera · L ligadura de valor (Shift+L apaga) ·
  // S arco de frase (Shift+S apaga) · G agrupar valores ·
  // . ponto · F fermata · , vírgula · V arcada para cima ·
  // Shift+V arcada para baixo · B bemol · N bequadro · # sustenido ·
  // K staccato · Delete apaga o elemento · Alt+Delete apaga os sinais ·
  // Alt+A–G insere nota depois · Alt+R insere pausa depois ·
  // Esc limpa a seleção múltipla · [ ] figura menor/maior ·
  // R pausa/nota · Enter ouve a nota · Espaço ou P toca/pausa o player ·
  // Ctrl+Z desfaz.
  useEffect(() => {
    if (!xml || (pagina !== "editar" && pagina !== "estudo")) return;
    function aoTeclar(evento: KeyboardEvent) {
      const alvo = evento.target as Element | null;
      if (
        alvo?.closest(
          "input, select, textarea, [contenteditable='true']",
        )
      ) {
        return;
      }
      // modo Tocar: nada de edição pelo teclado, só tocar e navegar
      if (pagina === "editar" && modoPartitura === "tocar") {
        if (evento.metaKey || evento.ctrlKey || evento.altKey) return;
        switch (evento.key) {
          case " ":
            if (alvo?.closest("button")) return;
            if (evento.repeat) return;
            evento.preventDefault();
            playerRef.current?.alternar();
            break;
          case "p":
          case "P":
            if (evento.repeat) return;
            evento.preventDefault();
            playerRef.current?.alternar();
            break;
          case "ArrowLeft":
            evento.preventDefault();
            navegar(-1);
            break;
          case "ArrowRight":
            evento.preventDefault();
            navegar(1);
            break;
          case "Home":
            evento.preventDefault();
            navegar(-100000);
            break;
          case "End":
            evento.preventDefault();
            navegar(100000);
            break;
          default:
            break;
        }
        return;
      }
      if (evento.metaKey || evento.ctrlKey) {
        if (evento.key.toLowerCase() === "z" && !evento.shiftKey) {
          evento.preventDefault();
          desfazer();
        }
        return;
      }
      if (evento.altKey) {
        // Alt+letra insere nota depois da selecionada (A=Lá … G=Sol),
        // Alt+R insere pausa, Alt+Delete apaga os sinais da nota
        if (evento.repeat) return;
        if (evento.key === "Delete" || evento.key === "Backspace") {
          evento.preventDefault();
          apagarSinaisSelecionadas();
          return;
        }
        const letra = /^Key([A-GR])$/.exec(evento.code)?.[1];
        if (letra) {
          evento.preventDefault();
          if (letra === "R") inserirNaSelecao("depois", true);
          else
            inserirNaSelecao(
              "depois",
              false,
              letra,
              notaSelecionada?.oitava ?? inserirOitava,
            );
        }
        return;
      }
      const tecla = evento.key;
      switch (tecla) {
        case "ArrowUp":
          evento.preventDefault();
          if (evento.shiftKey) moverOitava(1, "Shift+↑");
          else moverSemitons(1, "↑ +1 semitom");
          break;
        case "ArrowDown":
          evento.preventDefault();
          if (evento.shiftKey) moverOitava(-1, "Shift+↓");
          else moverSemitons(-1, "↓ −1 semitom");
          break;
        case "ArrowLeft":
          evento.preventDefault();
          navegar(-1, evento.shiftKey);
          break;
        case "ArrowRight":
          evento.preventDefault();
          navegar(1, evento.shiftKey);
          break;
        case "Escape":
          // Esc deseleciona tudo (notas e sinal); o outro jeito é
          // clicar fora da partitura. Ferramentas não deselecionam.
          if (sinalSelecionado || selecoes.length > 0 || selecao) {
            evento.preventDefault();
            limparSelecao();
            setUltimoAtalho("Seleção limpa (Esc).");
          }
          break;
        case "Home":
          evento.preventDefault();
          navegar(-100000);
          break;
        case "End":
          evento.preventDefault();
          navegar(100000);
          break;
        case "+":
        case "=":
          evento.preventDefault();
          moverGrau(1, "+ grau");
          break;
        case "-":
        case "_":
          evento.preventDefault();
          moverGrau(-1, "− grau");
          break;
        case "[":
          evento.preventDefault();
          mudarFigura(1, "[ figura menor");
          break;
        case "]":
          evento.preventDefault();
          mudarFigura(-1, "] figura maior");
          break;
        case ".":
          if (evento.repeat) return;
          evento.preventDefault();
          alternarPonto(". ponto");
          break;
        case "t":
        case "T":
          if (evento.repeat) return;
          evento.preventDefault();
          juntarQuialteraSelecionadas();
          break;
        case "l":
          if (evento.repeat) return;
          evento.preventDefault();
          ligarSelecionadas();
          break;
        case "g":
        case "G":
          if (evento.repeat) return;
          evento.preventDefault();
          agruparSelecionadas();
          break;
        case "s":
          if (evento.repeat) return;
          evento.preventDefault();
          arcoSelecionadas();
          break;
        case "S":
          if (evento.repeat) return;
          evento.preventDefault();
          apagarArcoSelecionadas();
          break;
        case "L":
          if (evento.repeat) return;
          evento.preventDefault();
          apagarLigaduraSelecionadas();
          break;
        case "f":
        case "F":
          if (evento.repeat) return;
          evento.preventDefault();
          sinalSelecionadas("fermata");
          break;
        case ",":
          if (evento.repeat) return;
          evento.preventDefault();
          sinalSelecionadas("respiracao");
          break;
        case "v":
          if (evento.repeat) return;
          evento.preventDefault();
          sinalSelecionadas("arcada-cima");
          break;
        case "V":
          if (evento.repeat) return;
          evento.preventDefault();
          sinalSelecionadas("arcada-baixo");
          break;
        case "b":
        case "B":
          if (evento.repeat) return;
          evento.preventDefault();
          acidenteSelecionada(-1);
          break;
        case "n":
        case "N":
          if (evento.repeat) return;
          evento.preventDefault();
          acidenteSelecionada(0);
          break;
        case "#":
          if (evento.repeat) return;
          evento.preventDefault();
          acidenteSelecionada(1);
          break;
        case "<":
          if (evento.repeat) return;
          evento.preventDefault();
          reguladorSelecionadas("crescendo");
          break;
        case ">":
          if (evento.repeat) return;
          evento.preventDefault();
          reguladorSelecionadas("diminuendo");
          break;
        case "k":
        case "K":
          if (evento.repeat) return;
          evento.preventDefault();
          sinalSelecionadas("staccato");
          break;
        case "Delete":
        case "Backspace":
          if (evento.repeat) return;
          evento.preventDefault();
          // sinal selecionado: Delete apaga só o sinal, não a nota
          if (sinalSelecionado) apagarSinalSelecionado();
          else apagarSelecionadas();
          break;
        case "r":
        case "R":
          if (evento.repeat) return;
          evento.preventDefault();
          alternarPausaAtual("R");
          break;
        case "p":
        case "P":
          if (evento.repeat) return;
          evento.preventDefault();
          // no modo Editar não há player: P ouve a nota selecionada
          if (playerRef.current) playerRef.current.alternar();
          else ouvirNota();
          break;
        case " ":
          // com um botão focado, Espaço continua clicando o botão
          if (alvo?.closest("button")) return;
          if (evento.repeat) return;
          evento.preventDefault();
          if (playerRef.current) playerRef.current.alternar();
          else ouvirNota();
          break;
        case "Enter":
          if (alvo?.closest("button")) return;
          if (evento.repeat) return;
          evento.preventDefault();
          ouvirNota();
          break;
        default:
          break;
      }
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  });

  function xmlComTitulo(): string | null {
    if (!xml) return null;
    const doc = analisar(xml);
    editarTitulo(doc, titulo.trim() || "Partitura transcrita");
    return serializar(doc);
  }

  function exportarMusicXml() {
    const conteudo = xmlComTitulo();
    if (!conteudo) return;
    baixar(
      conteudo,
      "application/vnd.recordare.musicxml+xml",
      nomeArquivo(titulo, "musicxml"),
    );
  }

  function exportarMidi() {
    const conteudo = xmlComTitulo();
    if (!conteudo) return;
    baixar(
      gerarMidi(analisar(conteudo), respeitarRepeticoes) as BlobPart,
      "audio/midi",
      nomeArquivo(titulo, "mid"),
    );
    setAviso(
      reproducao?.temRepeticoes
        ? respeitarRepeticoes
          ? "MIDI gerado tocando a forma repetida: os trechos de ritornelo vêm repetidos no arquivo, com as casas certas em cada passagem (o mesmo liga/desliga do player)."
          : "MIDI gerado reto, como escrito, sem repetir os ritornelos — porque “Respeitar repetições” está desligado no player."
        : "MIDI gerado. A fermata não entra no MIDI (vale o valor escrito); no player ela segura +3 tempos.",
    );
  }

  function novaTranscricao() {
    setPartituraId(null);
    setXml(null);
    setTitulo("");
    setOrigem(null);
    setSelecao(null);
    setSelecoes([]);
    setMetaHinario(null);
    setColecaoDaPeca(null);
    setEditadoHinario(false);
    setVarianteAtual(null);
    setConfirmarRestaurar(false);
    setMensagemJuncao(null);
    setDesenho(null);
    setFoto(null);
    void fecharPdf(pdf);
    setPdf(null);
    setPaginasSelecionadas([]);
    setExemploCarregado(false);
    setHistorico([]);
    setSujo(false);
    setAviso(null);
    setErro(null);
    irPara("transcrever");
  }

  const totalSalvas = lista.data?.partituras.length ?? 0;
  const soma =
    info && notaSelecionada
      ? somaCompasso(info, selecao?.parte ?? 0, selecao?.compasso ?? 0)
      : null;
  const compassoNaoFecha =
    soma && soma.esperado !== null && Math.abs(soma.soma - soma.esperado) > 0.01;
  const salvasFiltradas = (lista.data?.partituras ?? []).filter((p) =>
    p.titulo.toLowerCase().includes(busca.trim().toLowerCase()),
  );
  const dadosTrabalho = trabalhoId !== null ? statusTrabalho.data : undefined;
  const trabalhoEhPdf = dadosTrabalho?.tipo === "pdf" || enviandoPdf !== null;
  const paginasTrabalho = dadosTrabalho?.paginas ?? [];
  const paginasConcluidasTrabalho = paginasTrabalho.filter(
    (p) => p.status !== "aguardando",
  ).length;
  const totalPaginasTrabalho =
    dadosTrabalho?.totalPaginas ?? enviandoPdf?.total ?? 0;

  // ---------- menu lateral / gaveta / navegação inferior ----------

  const itensNav: {
    destino: Pagina;
    rotulo: string;
    descricao: string;
    Icone: typeof ScanLine;
    selo?: string;
    girando?: boolean;
  }[] = [
    {
      destino: "transcrever",
      rotulo: "Transcrever",
      descricao: "Foto ou PDF",
      Icone: ScanLine,
      girando: transcrevendo,
    },
    {
      destino: "minhas",
      rotulo: "Minhas transcrições",
      descricao: "Peças avulsas",
      Icone: LibraryBig,
      selo: totalSalvas > 0 ? String(totalSalvas) : undefined,
    },
    {
      destino: "colecoes",
      rotulo: "Coleções",
      descricao: "Hinário 5 e as suas",
      Icone: FolderOpen,
      selo:
        listaColecoes.filter((c) => c.tipo === "usuario").length > 0
          ? String(listaColecoes.filter((c) => c.tipo === "usuario").length)
          : undefined,
    },
    {
      destino: "hinario",
      rotulo: "Hinário 5",
      descricao: "480 hinos e 6 coros",
      Icone: BookOpen,
    },
    {
      destino: "editar",
      rotulo: "Partitura",
      descricao: xml
        ? `${titulo || "Partitura aberta"} · ${modoPartitura === "tocar" ? "Tocar" : "Editar"}`
        : "Nenhuma aberta",
      Icone: PencilLine,
    },
    {
      destino: "estudo",
      rotulo: "Estudo",
      descricao: xml ? "Loop, drone, diário" : "Abra uma partitura",
      Icone: GraduationCap,
    },
    {
      destino: "codigo",
      rotulo: "Código",
      descricao: "GitHub e VS Code",
      Icone: GitBranch,
    },
  ];

  const passosParaGithub: {
    titulo: string;
    texto: string;
    copiar?: { rotulo: string; texto: string };
  }[] = [
    {
      titulo: "Criar o repositório privado",
      texto:
        "No seu GitHub, crie um repositório novo, privado e vazio (sem README), com o nome abaixo. A integração do Muse não consegue criar repositório na sua conta, por isso esse passo é seu.",
      copiar: { rotulo: "Copiar o nome", texto: "transcricao-partitura" },
    },
    {
      titulo: "Liberar o acesso do Muse",
      texto:
        "No GitHub, em Settings → Applications → Muse → Repository access, marque o repositório transcricao-partitura. Sem isso, o código não tem para onde subir.",
    },
    {
      titulo: "Avisar o Parça",
      texto:
        "Feitos os dois passos, mande a mensagem abaixo na conversa. Aí o código inteiro sobe na hora: o aplicativo e o motor de leitura.",
      copiar: {
        rotulo: "Copiar a mensagem",
        texto:
          "Parça, criei o repositório privado transcricao-partitura e liberei o acesso do Muse. Pode subir o código.",
      },
    },
  ];
  const passosGithubFeitos = passosGithub.filter(Boolean).length;

  function conteudoMenu(recolhido: boolean) {
    return (
      <div className="flex h-full flex-col">
        <div
          className={`flex items-center gap-3 px-4 pb-2 pt-safe-offset-4 ${
            recolhido ? "justify-center px-2" : ""
          }`}
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--on-accent)] shadow-lg">
            <Music4 size={20} aria-hidden />
          </span>
          {!recolhido && (
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-serif text-base font-bold text-[var(--sidebar-text)]">
                Transcrição
              </span>
            </span>
          )}
        </div>

        <nav aria-label="Páginas" className="mt-3 flex flex-col gap-1 px-3">
          {itensNav.map(({ destino, rotulo, Icone, selo, girando }) => {
            const ativa = pagina === destino || (destino === "colecoes" && pagina === "colecao");
            return (
              <button
                key={destino}
                type="button"
                onClick={() => irPara(destino)}
                aria-current={ativa ? "page" : undefined}
                title={recolhido ? rotulo : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors ${
                  recolhido ? "justify-center px-2" : ""
                } ${
                  ativa
                    ? "bg-[var(--accent)] text-[var(--on-accent)] shadow-md"
                    : "text-[var(--sidebar-text)] hover:bg-[var(--sidebar-surface)]"
                }`}
              >
                <span className="relative shrink-0">
                  <Icone size={20} aria-hidden />
                  {girando && (
                    <Loader2
                      size={12}
                      aria-hidden
                      className="absolute -right-2 -top-2 animate-spin"
                    />
                  )}
                </span>
                {!recolhido && (
                  <>
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                      {rotulo}
                    </span>
                    {selo && (
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${
                          ativa
                            ? "bg-[var(--on-accent)] text-[var(--accent-strong)]"
                            : "bg-[var(--sidebar-surface)] text-[var(--sidebar-dim)]"
                        }`}
                      >
                        {selo}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto px-3 pb-safe-offset-4 pt-4">
          {!recolhido && transcrevendo && (
            <div className="flex items-center gap-2 rounded-xl bg-[var(--sidebar-surface)] p-3 text-xs text-[var(--sidebar-dim)]">
              <Loader2 size={14} aria-hidden className="shrink-0 animate-spin text-[var(--accent)]" />
              Transcrevendo… ({segundos}s)
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              const novo = !menuRecolhido;
              setMenuRecolhido(novo);
              localStorage.setItem("menu-recolhido", novo ? "sim" : "nao");
            }}
            aria-label={menuRecolhido ? "Expandir o menu" : "Recolher o menu"}
            title={menuRecolhido ? "Expandir o menu" : "Recolher o menu"}
            className={`mt-2 hidden w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-[var(--sidebar-dim)] transition-colors hover:bg-[var(--sidebar-surface)] hover:text-[var(--sidebar-text)] lg:flex ${
              recolhido ? "justify-center px-2" : ""
            }`}
          >
            <PanelLeft size={18} aria-hidden className="shrink-0" />
            {!recolhido && <span>Recolher menu</span>}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />

      {/* menu lateral (computador) */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden bg-[var(--sidebar-bg)] shadow-xl transition-[width] duration-200 lg:block ${
          menuRecolhido ? "w-20" : "w-64"
        }`}
      >
        {conteudoMenu(menuRecolhido)}
      </aside>

      {/* gaveta do hambúrguer (celular) */}
      {menuAberto && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Fechar o menu"
            onClick={() => setMenuAberto(false)}
            className="entrada-fundo absolute inset-0 h-full w-full bg-black/50"
          />
          <aside className="entrada-gaveta absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-[var(--sidebar-bg)] shadow-2xl">
            <button
              type="button"
              aria-label="Fechar o menu"
              onClick={() => setMenuAberto(false)}
              className="absolute right-3 top-safe-offset-4 rounded-full bg-[var(--sidebar-surface)] p-2 text-[var(--sidebar-text)]"
            >
              <X size={18} aria-hidden />
            </button>
            {conteudoMenu(false)}
          </aside>
        </div>
      )}

      <div
        className={`transition-[margin] duration-200 ${
          menuRecolhido ? "lg:ml-20" : "lg:ml-64"
        }`}
      >
        {/* barra superior (celular) */}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-[var(--border)] bg-[var(--bg)]/90 px-4 pb-2 pt-safe-offset-3 backdrop-blur lg:hidden">
          <button
            type="button"
            aria-label="Abrir o menu"
            onClick={() => setMenuAberto(true)}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-sm"
          >
            <Menu size={20} aria-hidden />
          </button>
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate font-serif text-lg font-bold">
              {TITULOS_PAGINA[pagina]}
            </span>
            <span className="block truncate text-xs text-[var(--dim)]">
              {(pagina === "editar" || pagina === "estudo") && xml
                ? titulo
                : transcrevendo
                  ? `Transcrevendo… ${segundos}s`
                  : "Transcrição de partitura"}
            </span>
          </span>
          {transcrevendo && (
            <Loader2
              size={20}
              aria-hidden
              className="shrink-0 animate-spin text-[var(--accent)]"
            />
          )}
        </header>

        <main
          className={`mx-auto w-full ${
            pagina === "editar" && xml
              ? "max-w-none px-2 pt-2 lg:px-3 lg:pt-3"
              : "max-w-6xl px-4 pt-5 lg:pt-8"
          } ${
            xml &&
            (pagina === "estudo" ||
              (pagina === "editar" && modoPartitura === "tocar"))
              ? "pb-72 lg:pb-56"
              : xml && pagina === "editar" && sinalSelecionado
                ? "pb-64 lg:pb-40"
                : "pb-32 lg:pb-12"
          }`}
        >
          {erro && (
            <div
              role="alert"
              className="mb-4 flex items-start gap-3 rounded-[var(--radius)] border border-[var(--erro)] bg-[var(--surface)] px-4 py-3 text-sm shadow-sm"
            >
              <AlertTriangle
                size={18}
                aria-hidden
                className="mt-0.5 shrink-0 text-[var(--erro)]"
              />
              <p className="flex-1">
                <strong className="text-[var(--erro)]">Algo deu errado: </strong>
                {erro}
              </p>
              <button
                type="button"
                aria-label="Fechar o aviso de erro"
                onClick={() => setErro(null)}
                className="rounded-lg p-1 text-[var(--dim)]"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          )}
          {aviso && !erro && (
            <div
              role="status"
              className="mb-4 flex items-start gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm shadow-sm"
            >
              <Check
                size={18}
                aria-hidden
                className="mt-0.5 shrink-0 text-[var(--ok)]"
              />
              <p className="flex-1">{aviso}</p>
              <button
                type="button"
                aria-label="Fechar o aviso"
                onClick={() => setAviso(null)}
                className="rounded-lg p-1 text-[var(--dim)]"
              >
                <X size={16} aria-hidden />
              </button>
            </div>
          )}

          {pendenciaOferta && trabalhoId === null && (
            <div
              role="status"
              className="mb-3 flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm shadow-sm"
            >
              <span className="min-w-0 flex-1 truncate">
                Transcrição pendente
                {pendenciaOferta.nomeArquivo
                  ? `: ${pendenciaOferta.nomeArquivo}`
                  : ""}
                {pendenciaOferta.status === "pronta" ? " (lida)" : ""}
              </span>
              <button
                type="button"
                onClick={retomarPendencia}
                className="rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--on-accent)]"
              >
                Retomar
              </button>
              <button
                type="button"
                disabled={descartarTrabalho.isPending}
                onClick={() =>
                  descartarTrabalho.mutate(pendenciaOferta.trabalhoId)
                }
                className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium disabled:opacity-40"
              >
                Descartar
              </button>
            </div>
          )}

          {/* ============ PÁGINA: TRANSCREVER ============ */}
          {pagina === "transcrever" && (
            <section key="transcrever" className="entrada-pagina">
              <h1 className="hidden font-serif text-2xl font-bold lg:block">Transcrever</h1>

              <div className="mt-5 grid items-start gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setArrastando(true);
                  }}
                  onDragLeave={() => setArrastando(false)}
                  onDrop={aoSoltarArquivo}
                  className={`rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm transition-shadow sm:p-5 ${
                    arrastando
                      ? "shadow-lg ring-2 ring-[var(--accent)]"
                      : "ring-1 ring-[var(--border)]"
                  }`}
                >
                  <h2 className="flex items-center gap-2 font-serif text-xl">
                    <Camera size={20} aria-hidden className="text-[var(--accent)]" />
                    Foto ou PDF da partitura
                  </h2>

                  <SeletorDestino
                    colecoes={listaColecoes}
                    valor={destinoColecaoId}
                    onChange={setDestinoColecaoId}
                    disabled={transcrevendo}
                  />

                  {abrindoPdf ? (
                    <div
                      role="status"
                      className="mt-4 flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-[var(--border)] px-4 py-12 text-center"
                    >
                      <Loader2
                        size={28}
                        aria-hidden
                        className="animate-spin text-[var(--accent)]"
                      />
                      <span className="font-medium">Abrindo o PDF…</span>
                      <span className="text-sm text-[var(--dim)]">
                        {abrindoPdf.total > 0
                          ? `Desenhando as miniaturas: página ${abrindoPdf.feitas} de ${abrindoPdf.total}`
                          : "Lendo o arquivo neste aparelho"}
                      </span>
                    </div>
                  ) : pdf ? (
                    <div className="mt-4">
                      <p className="flex items-center gap-2 text-sm">
                        <FileText
                          size={17}
                          aria-hidden
                          className="shrink-0 text-[var(--accent)]"
                        />
                        <span className="min-w-0 truncate font-medium">
                          {pdf.nome}
                        </span>
                        <span className="shrink-0 text-[var(--dim)]">
                          {pdf.totalPaginas}{" "}
                          {pdf.totalPaginas === 1 ? "página" : "páginas"}
                        </span>
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">
                          {paginasSelecionadas.length} de {pdf.totalPaginas}{" "}
                          {paginasSelecionadas.length === 1
                            ? "página selecionada"
                            : "páginas selecionadas"}
                        </span>
                        <span className="text-[var(--dim)]">
                          (limite de {LIMITE_PAGINAS_PDF} por vez)
                        </span>
                        <span className="ml-auto flex gap-2">
                          <button
                            type="button"
                            disabled={transcrevendo}
                            onClick={() =>
                              setPaginasSelecionadas(
                                pdf.paginas
                                  .filter((pg) => pg.miniatura !== null)
                                  .map((pg) => pg.numero)
                                  .slice(0, LIMITE_PAGINAS_PDF),
                              )
                            }
                            className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-medium disabled:opacity-40"
                          >
                            Selecionar todas
                          </button>
                          <button
                            type="button"
                            disabled={transcrevendo || paginasSelecionadas.length === 0}
                            onClick={() => setPaginasSelecionadas([])}
                            className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-medium disabled:opacity-40"
                          >
                            Limpar
                          </button>
                        </span>
                      </div>
                      <ul className="mt-3 grid grid-cols-3 gap-2.5 sm:grid-cols-4">
                        {pdf.paginas.map((pg) => {
                          const selecionada = paginasSelecionadas.includes(pg.numero);
                          const legivel = pg.miniatura !== null;
                          return (
                            <li key={pg.numero}>
                              <button
                                type="button"
                                disabled={!legivel || transcrevendo}
                                aria-pressed={selecionada}
                                aria-label={
                                  legivel
                                    ? `${selecionada ? "Desmarcar" : "Selecionar"} página ${pg.numero} para transcrever`
                                    : `Página ${pg.numero} não legível`
                                }
                                onClick={() => alternarPaginaPdf(pg.numero)}
                                className={`relative block w-full overflow-hidden rounded-xl text-left ring-2 transition-shadow ${
                                  selecionada
                                    ? "ring-[var(--accent)]"
                                    : "ring-[var(--border)]"
                                } ${legivel ? "" : "opacity-50"}`}
                              >
                                {legivel ? (
                                  <img
                                    src={pg.miniatura ?? undefined}
                                    alt={`Miniatura da página ${pg.numero} do PDF`}
                                    className="aspect-[3/4] w-full bg-white object-cover object-top"
                                  />
                                ) : (
                                  <span className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-1 bg-[var(--surface-2)] px-2 text-center text-xs text-[var(--dim)]">
                                    <AlertTriangle size={18} aria-hidden />
                                    Não renderizou
                                  </span>
                                )}
                                <span
                                  className={`absolute inset-x-0 bottom-0 flex items-center justify-between px-2 py-1 text-xs font-medium ${
                                    selecionada
                                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                      : "bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] text-[var(--text)]"
                                  }`}
                                >
                                  Página {pg.numero}
                                  {selecionada && <Check size={14} aria-hidden />}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                      <p className="mt-3 text-sm text-[var(--dim)]">
                        {paginasSelecionadas.length === 0
                          ? "Selecione pelo menos uma página para transcrever."
                          : `Tempo estimado: ${paginasSelecionadas.length} a ${paginasSelecionadas.length * 2} minutos (1 a 2 minutos de leitura por página). As páginas são juntadas numa partitura só, com os compassos em sequência; se as vozes não combinarem, fica uma transcrição por página.`}
                      </p>
                    </div>
                  ) : foto ? (
                    <figure className="mt-4">
                      <img
                        src={foto.preview}
                        alt={`Imagem enviada: ${foto.nome}`}
                        className="max-h-96 w-full rounded-xl bg-white object-contain ring-1 ring-[var(--border)]"
                      />
                      <figcaption className="mt-1.5 truncate text-xs text-[var(--dim)]">
                        {foto.nome}
                      </figcaption>
                    </figure>
                  ) : (
                    <label
                      className={`mt-4 flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed px-4 py-12 text-center transition-colors ${
                        arrastando
                          ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_8%,transparent)]"
                          : "border-[var(--border)] hover:border-[var(--accent)]"
                      }`}
                    >
                      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
                        <ImagePlus size={28} aria-hidden />
                      </span>
                      <span className="font-medium">
                        {arrastando
                          ? "Solte a foto ou o PDF aqui"
                          : "Escolher foto ou PDF da partitura"}
                      </span>
                      <input
                        type="file"
                        accept="image/*,application/pdf,.pdf,.musicxml,.xml"
                        className="sr-only"
                        aria-label="Escolher foto ou PDF da partitura"
                        onChange={(e) => void aoEscolherFoto(e)}
                      />
                    </label>
                  )}

                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={
                        transcrevendo ||
                        abrindoPdf !== null ||
                        (pdf
                          ? paginasSelecionadas.length === 0
                          : !foto?.base64)
                      }
                      onClick={() =>
                        pdf
                          ? void transcreverPdf()
                          : foto && transcrever.mutate(foto)
                      }
                      className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--on-accent)] shadow-md transition-transform active:scale-[0.98] disabled:opacity-40 sm:flex-none"
                    >
                      {transcrevendo ? (
                        <Loader2 size={19} className="animate-spin" aria-hidden />
                      ) : (
                        <Music2 size={19} aria-hidden />
                      )}
                      {enviandoPdf
                        ? `Enviando página ${Math.min(enviandoPdf.feitas + 1, enviandoPdf.total)} de ${enviandoPdf.total}…`
                        : transcrevendo
                          ? "Transcrevendo…"
                          : pdf
                            ? paginasSelecionadas.length === 1
                              ? "Transcrever 1 página"
                              : `Transcrever ${paginasSelecionadas.length} páginas`
                            : "Transcrever"}
                    </button>
                    {(foto || pdf) && (
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-3 font-medium">
                        Trocar arquivo
                        <input
                          type="file"
                          accept="image/*,application/pdf,.pdf,.musicxml,.xml"
                          className="sr-only"
                          aria-label="Trocar foto ou PDF da partitura"
                          onChange={(e) => void aoEscolherFoto(e)}
                        />
                      </label>
                    )}
                    {erroFinalizarPdf && dadosTrabalho && trabalhoId !== null && (
                      <button
                        type="button"
                        onClick={() => void finalizarPdf(dadosTrabalho, trabalhoId)}
                        className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-3 font-medium text-[var(--accent-strong)]"
                      >
                        <RefreshCw size={17} aria-hidden />
                        Tentar juntar de novo
                      </button>
                    )}
                  </div>

                  {transcrevendo && (
                    <div
                      role="status"
                      className="mt-4 rounded-xl bg-[var(--surface-2)] p-4"
                    >
                      <p className="pulsando flex items-center gap-2 font-medium">
                        <Loader2 size={18} className="animate-spin" aria-hidden />
                        {trabalhoEhPdf && totalPaginasTrabalho > 0
                          ? enviandoPdf
                            ? `Enviando as páginas do PDF… (${segundos}s)`
                            : dadosTrabalho?.status === "pronta"
                              ? "Páginas lidas. Juntando numa partitura só…"
                              : `A inteligência está lendo o PDF: página ${Math.min(paginasConcluidasTrabalho + 1, totalPaginasTrabalho)} de ${totalPaginasTrabalho}… (${segundos}s)`
                          : `A inteligência está lendo a partitura… (${segundos}s)`}
                      </p>
                      {trabalhoEhPdf && paginasTrabalho.length > 0 && (
                        <ol className="mt-3 space-y-1.5 text-sm text-[var(--dim)]">
                          {paginasTrabalho.map((pg) => (
                            <li key={pg.ordem} className="flex items-center gap-2">
                              {pg.status === "pronta" ? (
                                <Check size={15} aria-hidden className="shrink-0 text-[var(--ok)]" />
                              ) : pg.status === "erro" ? (
                                <X size={15} aria-hidden className="shrink-0 text-[var(--erro)]" />
                              ) : (
                                <Loader2 size={15} aria-hidden className="shrink-0 animate-spin" />
                              )}
                              <span>
                                Página {pg.pagina}
                                {pg.status === "pronta" ? " lida" : pg.status === "erro" ? ` não lida${pg.erro ? `: ${pg.erro}` : ""}` : " lendo…"}
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                      {trabalhoId !== null && (
                        <button
                          type="button"
                          disabled={descartarTrabalho.isPending}
                          onClick={() => descartarTrabalho.mutate(trabalhoId)}
                          className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-medium disabled:opacity-40"
                        >
                          Cancelar transcrição
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-4">
                  <CriarPartitura
                    onCriar={(config) => criarDoZero.mutate(config)}
                    criando={criarDoZero.isPending}
                  />
                  <div className="overflow-hidden rounded-[var(--radius)] bg-[var(--surface)] shadow-sm ring-1 ring-[var(--border)]">
                    <img
                      src={exemploPng}
                      alt="Página do exemplo: Hino 1 a quatro vozes"
                      className="h-36 w-full object-cover object-top"
                    />
                    <div className="p-4 sm:p-5">
                      <h2 className="font-serif text-xl">Exemplo — Hino 1</h2>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={carregarExemplo.isPending || transcrevendo}
                          onClick={() => carregarExemplo.mutate()}
                          className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                        >
                          <Play size={18} aria-hidden />
                          Abrir exemplo
                        </button>
                        {exemploCarregado && (
                          <button
                            type="button"
                            disabled={transcrevendo}
                            onClick={() => void transcreverExemploDeVerdade()}
                            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 font-medium disabled:opacity-40"
                          >
                            <RefreshCw size={18} aria-hidden />
                            Transcrever a imagem do exemplo de verdade
                          </button>
                        )}
                      </div>

                    </div>
                  </div>

                </div>
              </div>
            </section>
          )}

          {/* ============ PÁGINA: MINHAS TRANSCRIÇÕES ============ */}
          {pagina === "minhas" && (
            <section key="minhas" className="entrada-pagina">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <h1 className="hidden font-serif text-3xl font-bold lg:block">
                    Minhas transcrições
                  </h1>
                  <p className="mt-1 text-sm text-[var(--dim)]">{totalSalvas} {totalSalvas === 1 ? "peça" : "peças"}</p>
                </div>
                <button
                  type="button"
                  onClick={() => irPara("transcrever")}
                  className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-md"
                >
                  <Plus size={18} aria-hidden />
                  Nova transcrição
                </button>
              </div>

              {totalSalvas > 0 && (
                <div className="relative mt-5 max-w-md">
                  <Search
                    size={18}
                    aria-hidden
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]"
                  />
                  <label className="sr-only" htmlFor="busca-transcricoes">
                    Buscar transcrição pelo título
                  </label>
                  <input
                    id="busca-transcricoes"
                    type="search"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Buscar pelo título…"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-3 shadow-sm"
                  />
                </div>
              )}

              {lista.isPending ? (
                <p role="status" className="mt-8 flex items-center gap-2 text-[var(--dim)]">
                  <Loader2 size={18} className="animate-spin" aria-hidden />
                  Carregando as suas transcrições…
                </p>
              ) : lista.isError ? (
                <div className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]">
                  <p className="text-sm">
                    Não consegui carregar a lista agora.
                  </p>
                  <button
                    type="button"
                    onClick={() => void lista.refetch()}
                    className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-strong)]"
                  >
                    <RefreshCw size={16} aria-hidden />
                    Tentar de novo
                  </button>
                </div>
              ) : totalSalvas === 0 ? (
                <div className="mt-8 flex flex-col items-center rounded-[var(--radius)] bg-[var(--surface)] px-6 py-14 text-center shadow-sm ring-1 ring-[var(--border)]">
                  <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
                    <LibraryBig size={30} aria-hidden />
                  </span>
                  <h2 className="mt-4 font-serif text-xl">
                    Sua biblioteca está vazia
                  </h2>
                  <p className="mt-1 max-w-sm text-sm text-[var(--dim)]">
                    Transcreva a foto ou o PDF de uma partitura, ou abra o exemplo do
                    Hino 1 para ver como funciona.
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => irPara("transcrever")}
                      className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-md"
                    >
                      <ScanLine size={18} aria-hidden />
                      Transcrever foto ou PDF
                    </button>
                    <button
                      type="button"
                      disabled={carregarExemplo.isPending || transcrevendo}
                      onClick={() => carregarExemplo.mutate()}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                    >
                      <Play size={18} aria-hidden />
                      Usar o exemplo
                    </button>
                  </div>
                </div>
              ) : salvasFiltradas.length === 0 ? (
                <p className="mt-8 text-sm text-[var(--dim)]">
                  Nenhuma transcrição com “{busca}” no título.
                </p>
              ) : (
                <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {salvasFiltradas.map((p) => (
                    <li
                      key={p.id}
                      className={`flex flex-col rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 transition-shadow hover:shadow-md ${
                        p.id === partituraId
                          ? "ring-2 ring-[var(--accent)]"
                          : "ring-[var(--border)]"
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
                          <FileMusic size={22} aria-hidden />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-serif text-lg font-bold leading-snug">
                            {p.titulo}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-[var(--dim)]">
                            <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                              {p.origem === "exemplo" ? "Exemplo" : p.origem === "pdf" ? "PDF" : p.origem === "hinario" ? "Hinário 5" : p.origem === "importado" ? "MusicXML" : p.origem === "criada" ? "Criada aqui" : "Foto"}
                            </span>
                            <span>{formatarData(p.updatedAt)}</span>
                            {p.id === partituraId && (
                              <span className="rounded-full bg-[var(--accent)] px-2 py-0.5 font-semibold text-[var(--on-accent)]">
                                aberta agora
                              </span>
                            )}
                          </p>
                        </div>
                      </div>
                      <div className="mt-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => abrirSalva.mutate(p.id)}
                          disabled={abrirSalva.isPending}
                          className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-sm disabled:opacity-40"
                        >
                          <PencilLine size={16} aria-hidden />
                          Abrir partitura
                        </button>
                        {confirmarExcluir === p.id ? (
                          <>
                            <button
                              type="button"
                              onClick={() => excluir.mutate(p.id)}
                              className="rounded-xl bg-[var(--erro)] px-3 py-2.5 text-sm font-semibold text-white"
                            >
                              Excluir mesmo?
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmarExcluir(null)}
                              className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm font-medium"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label={`Excluir ${p.titulo}`}
                            title="Excluir"
                            onClick={() => setConfirmarExcluir(p.id)}
                            className="rounded-xl border border-[var(--border)] p-2.5 text-[var(--dim)]"
                          >
                            <Trash2 size={17} aria-hidden />
                          </button>
                        )}
                      </div>
                      <MoverPeca
                        pecaId={p.id}
                        titulo={p.titulo}
                        colecaoAtualId={p.colecaoId}
                        colecoes={listaColecoes}
                        onMovida={(destinoNome) =>
                          setAviso(
                            destinoNome
                              ? `“${p.titulo}” movida para a coleção ${destinoNome}. Ela some daqui e aparece só lá.`
                              : `“${p.titulo}” continua avulsa em Minhas transcrições.`,
                          )
                        }
                        onErro={setErro}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {/* ============ PÁGINA: COLEÇÕES ============ */}
          {pagina === "colecoes" && (
            <PaginaColecoes
              onAbrirColecao={(c) => {
                setColecaoAberta(c);
                irPara("colecao");
              }}
              onAbrirHinario={() => irPara("hinario")}
              onAviso={setAviso}
            />
          )}

          {pagina === "colecao" && colecaoAtual && (
            <PaginaColecao
              colecao={colecaoAtual}
              colecoes={listaColecoes}
              partituraAbertaId={partituraId}
              onVoltar={() => irPara("colecoes")}
              onAbrirPeca={(id) => abrirSalva.mutate(id)}
              onAviso={setAviso}
              onErro={setErro}
            />
          )}

          {/* ============ PÁGINA: HINÁRIO 5 ============ */}
          {pagina === "hinario" && (
            <PaginaHinario
              onAbrir={(numero) => abrirHinario.mutate(numero)}
              abrindoNumero={
                abrirHinario.isPending ? (abrirHinario.variables ?? null) : null
              }
              onAbrirVariante={(varianteId) =>
                abrirVariante.mutate(varianteId)
              }
              abrindoVarianteId={
                abrirVariante.isPending
                  ? (abrirVariante.variables ?? null)
                  : null
              }
            />
          )}

          {/* ============ PÁGINA: EDIÇÃO ============ */}
          {pagina === "editar" && (
            <section key="editar" className="entrada-pagina">
              {!xml || !info ? (
                <div className="flex flex-col items-center rounded-[var(--radius)] bg-[var(--surface)] px-6 py-14 text-center shadow-sm ring-1 ring-[var(--border)]">
                  <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
                    <PencilLine size={30} aria-hidden />
                  </span>
                  <h2 className="mt-4 font-serif text-xl">
                    {xml
                      ? "Não consegui ler esta transcrição"
                      : "Nenhuma partitura aberta"}
                  </h2>
                  <p className="mt-1 max-w-md text-sm text-[var(--dim)]">
                    {xml
                      ? `“${titulo}” está salva, mas o MusicXML dela não abriu neste aparelho. Ela não foi apagada — tente abrir de novo; se continuar assim, transcreva a foto ou o PDF outra vez.`
: "Transcreva, abra uma salva ou use o exemplo."}
                  </p>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => irPara("transcrever")}
                      className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-md"
                    >
                      <ScanLine size={18} aria-hidden />
                      Transcrever foto ou PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => irPara("minhas")}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 font-medium"
                    >
                      <LibraryBig size={18} aria-hidden />
                      Minhas transcrições
                    </button>
                    <button
                      type="button"
                      disabled={carregarExemplo.isPending || transcrevendo}
                      onClick={() => carregarExemplo.mutate()}
                      className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                    >
                      <Play size={18} aria-hidden />
                      Usar o exemplo
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* barra compacta: título, modo, zoom, exportar */}
                  <div className="sticky top-[4.25rem] z-20 flex flex-wrap items-center gap-1.5 rounded-[var(--radius)] bg-[var(--surface)]/95 px-2 py-1.5 shadow-md ring-1 ring-[var(--border)] backdrop-blur lg:top-2">
                    {modoPartitura === "editar" ? (
                      <>
                        <label className="sr-only" htmlFor="titulo-partitura">
                          Título da partitura
                        </label>
                        <input
                          id="titulo-partitura"
                          {...FIELDS.salvarPartitura.titulo}
                          value={titulo}
                          onChange={(e) => {
                            setTitulo(e.target.value);
                            setSujo(true);
                            if (metaHinario && !varianteAtual) setEditadoHinario(true);
                          }}
                          className="min-w-32 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1.5 font-serif text-base font-bold"
                        />
                      </>
                    ) : (
                      <h2 className="min-w-32 flex-1 truncate font-serif text-base font-bold">
                        {titulo || "Partitura"}
                      </h2>
                    )}
                    {editadoHinario && !varianteAtual && <SeloEditado />}
                    {varianteAtual && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-strong)]">
                        <Layers size={12} aria-hidden />
                        Variante: {varianteAtual.nome}
                      </span>
                    )}
                    {metaHinario && partituraId !== null && modoPartitura === "editar" && (
                      <SalvarNaBaseHinario
                        key={`${partituraId}-${varianteAtual?.id ?? "principal"}`}
                        partituraId={partituraId}
                        titulo={titulo}
                        musicxml={xml}
                        meta={metaHinario}
                        editado={editadoHinario}
                        varianteAtual={varianteAtual}
                        onAplicarPartitura={(dados, aviso) => {
                          abrirPartitura(dados);
                          setAviso(aviso);
                          void queryClient.invalidateQueries({ queryKey: ["partituras"] });
                          void queryClient.invalidateQueries({ queryKey: ["hinario"] });
                          void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
                        }}
                        onVarianteSalva={(dados, aviso) => {
                          setTitulo(dados.titulo);
                          setVarianteAtual(dados.variante ?? varianteAtual);
                          setEditadoHinario(dados.editadoHinario);
                          setSalvoEm(dados.updatedAt);
                          setSujo(false);
                          setAviso(aviso);
                          void queryClient.invalidateQueries({ queryKey: ["partituras"] });
                          void queryClient.invalidateQueries({ queryKey: ["hinario"] });
                          void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
                        }}
                      />
                    )}
                    {metaHinario && !varianteAtual && editadoHinario && modoPartitura === "editar" && !confirmarRestaurar && (
                      <button
                        type="button"
                        onClick={() => setConfirmarRestaurar(true)}
                        aria-label="Restaurar original do Hinário 5"
                        title="Restaurar original do Hinário 5"
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2 py-2 text-sm font-medium"
                      >
                        <RefreshCw size={15} aria-hidden />
                        <span className="hidden sm:inline">Restaurar original</span>
                      </button>
                    )}
                    <span role="status" className="hidden text-xs text-[var(--dim)] sm:block">
                      {salvar.isPending ? "Salvando…" : sujo ? "Não salvo" : salvoEm ? `Salvo ${formatarData(salvoEm)}` : ""}
                    </span>
                    <div role="group" aria-label="Modo da partitura" className="flex rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-0.5">
                      <button type="button" aria-pressed={modoPartitura === "tocar"} onClick={() => trocarModo("tocar")} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold ${modoPartitura === "tocar" ? "bg-[var(--accent)] text-[var(--on-accent)] shadow" : "text-[var(--dim)]"}`}>
                        <Play size={16} aria-hidden /> Tocar
                      </button>
                      <button type="button" aria-pressed={modoPartitura === "editar"} onClick={() => trocarModo("editar")} className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 font-semibold ${modoPartitura === "editar" ? "bg-[var(--accent)] text-[var(--on-accent)] shadow" : "text-[var(--dim)]"}`}>
                        <PencilLine size={16} aria-hidden /> Editar
                      </button>
                    </div>
                    <div role="group" aria-label="Zoom da partitura" className="flex items-center gap-1">
                      <button type="button" aria-label="Diminuir o zoom da partitura" title="Diminuir o zoom" disabled={zoomFolha <= 1} onClick={() => zoomPorBotao(1 / 1.3)} className="rounded-lg border border-[var(--border)] p-2 disabled:opacity-40">
                        <ZoomOut size={16} aria-hidden />
                      </button>
                      <button type="button" aria-label={`Zoom da partitura em ${Math.round(zoomFolha * 100)}%. Toque para voltar a 100%`} title="Voltar o zoom a 100%" onClick={() => aplicarZoom(1)} className="min-w-14 rounded-lg border border-[var(--border)] px-1.5 py-1.5 text-sm font-medium">
                        {Math.round(zoomFolha * 100)}%
                      </button>
                      <button type="button" aria-label="Aumentar o zoom da partitura" title="Aumentar o zoom" disabled={zoomFolha >= 3} onClick={() => zoomPorBotao(1.3)} className="rounded-lg border border-[var(--border)] p-2 disabled:opacity-40">
                        <ZoomIn size={16} aria-hidden />
                      </button>
                    </div>
                    {modoPartitura === "editar" && (
                      <button type="button" onClick={desfazer} disabled={historico.length === 0} aria-label="Desfazer (Ctrl+Z)" title="Desfazer (Ctrl+Z)" className="rounded-lg border border-[var(--border)] p-2 disabled:opacity-40">
                        <Undo2 size={16} aria-hidden />
                      </button>
                    )}
                    <button type="button" onClick={exportarMusicXml} title="Exportar MusicXML" className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-2.5 py-2 text-sm font-semibold text-[var(--on-accent)]">
                      <Download size={15} aria-hidden /> MusicXML
                    </button>
                    <button type="button" onClick={exportarMidi} title="Exportar MIDI" className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)] px-2.5 py-2 text-sm font-medium text-[var(--accent-strong)]">
                      <Download size={15} aria-hidden /> MIDI
                    </button>
                    <button type="button" onClick={() => void imprimirPdf()} disabled={gerandoPdf} aria-label="Imprimir / PDF" title="Imprimir / PDF" className="rounded-lg border border-[var(--accent)] p-2 text-[var(--accent-strong)] disabled:opacity-40">
                      {gerandoPdf ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Printer size={16} aria-hidden />}
                    </button>
                    <button type="button" onClick={novaTranscricao} title="Nova transcrição" aria-label="Nova transcrição" className="rounded-lg border border-[var(--border)] p-2">
                      <Plus size={16} aria-hidden />
                    </button>
                  </div>
                  {confirmarRestaurar && (
                    <div
                      role="alertdialog"
                      aria-label="Confirmar restauração do original do Hinário 5"
                      className="mt-1.5 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--erro)] bg-[var(--surface)] px-3 py-2 text-sm shadow-sm"
                    >
                      <span className="min-w-0 flex-1">
                        Restaurar o original descarta as edições desta cópia e
                        tira a marca ✎ Editado. Diário e trechos marcados ficam.
                      </span>
                      <button
                        type="button"
                        disabled={restaurarOriginal.isPending || partituraId === null}
                        onClick={() =>
                          partituraId !== null &&
                          restaurarOriginal.mutate(partituraId)
                        }
                        className="rounded-lg bg-[var(--erro)] px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                      >
                        {restaurarOriginal.isPending
                          ? "Restaurando…"
                          : "Restaurar mesmo"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmarRestaurar(false)}
                        className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium"
                      >
                        Cancelar
                      </button>
                    </div>
                  )}
                  {metaHinario?.revisaoNivel && !varianteAtual && <AvisoRevisao meta={metaHinario} />}
                  {ultimoAtalho && modoPartitura === "editar" && (
                    <p role="status" aria-live="polite" className="mt-1.5 inline-block rounded-lg bg-[var(--surface)] px-2.5 py-1 text-sm font-medium ring-1 ring-[var(--border)]">
                      {ultimoAtalho}
                    </p>
                  )}

                  {/* área de trabalho: toolbox à esquerda, folha protagonista */}
                  <div key="area-trabalho" className="relative mt-2 flex items-start gap-2">
                    {modoPartitura === "editar" && (
                      <nav
                        key="toolbox"
                        aria-label="Ferramentas de edição"
                        className="sticky top-[8.5rem] z-20 flex w-11 shrink-0 flex-col items-center gap-1 rounded-[var(--radius)] bg-[var(--sidebar-bg)] px-1 py-2 shadow-lg lg:top-16 lg:w-12"
                      >
                        {(
                          [
                            ["nota", "Nota", MousePointer2],
                            ["sinais", "Sinais e inserção", Sparkles],
                            ["juntar", "Juntar notas", Link2],
                            ["barras", "Barras e ritornelos", Repeat],
                            ["tonalidade", "Tonalidade e dinâmicas", SlidersHorizontal],
                          ] as const
                        ).map(([ferramenta, rotulo, Icone]) => (
                          <button
                            key={ferramenta}
                            type="button"
                            aria-label={rotulo}
                            aria-pressed={ferramentaAtiva === ferramenta}
                            title={rotulo}
                            onClick={() =>
                              setFerramentaAtiva((atual) =>
                                atual === ferramenta ? null : ferramenta,
                              )
                            }
                            className={`flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${
                              ferramentaAtiva === ferramenta
                                ? "bg-[var(--accent)] text-[var(--on-accent)] shadow"
                                : "text-[var(--sidebar-text)] hover:bg-[var(--sidebar-surface)]"
                            }`}
                          >
                            <Icone size={19} aria-hidden />
                          </button>
                        ))}
                        <span aria-hidden className="my-1 h-px w-7 bg-[var(--sidebar-border)]" />
                        <button
                          type="button"
                          aria-label="Inserir ao clicar"
                          aria-pressed={modoInserir}
                          title="Inserir ao clicar na folha"
                          onClick={() => setModoInserir((v) => !v)}
                          className={`flex h-10 w-10 items-center justify-center rounded-xl ${modoInserir ? "bg-[var(--accent)] text-[var(--on-accent)] shadow" : "text-[var(--sidebar-text)] hover:bg-[var(--sidebar-surface)]"}`}
                        >
                          <Plus size={19} aria-hidden />
                        </button>
                        <button
                          type="button"
                          aria-label="Apagar elemento selecionado (Delete)"
                          title="Apagar elemento (Del)"
                          disabled={!notaSelecionada && !sinalSelecionado}
                          onClick={() =>
                            sinalSelecionado
                              ? apagarSinalSelecionado()
                              : apagarSelecionadas()
                          }
                          className="flex h-10 w-10 items-center justify-center rounded-xl text-[var(--sidebar-text)] hover:bg-[var(--sidebar-surface)] disabled:opacity-40"
                        >
                          <Trash2 size={19} aria-hidden />
                        </button>
                      </nav>
                    )}
                    {/* painel fixo na tela (não na folha): rolar a
                        partitura não esconde a opção de edição
                        selecionada; ele acompanha a toolbox */}
                    {modoPartitura === "editar" && ferramentaAtiva && (
                      <aside
                        key="painel-ferramenta"
                        aria-label="Painel da ferramenta"
                        className={`fixed left-[3.75rem] top-[8.5rem] z-30 max-h-[calc(100dvh-13.5rem)] w-80 max-w-[calc(100vw-4.5rem)] overflow-y-auto rounded-[var(--radius)] bg-[var(--surface)] p-3 shadow-2xl ring-1 ring-[var(--border)] lg:top-16 lg:max-h-[calc(100dvh-5rem)] ${
                          menuRecolhido ? "lg:left-[9.25rem]" : "lg:left-[20.25rem]"
                        }`}
                      >
                        <button
                          type="button"
                          aria-label="Fechar o painel da ferramenta"
                          onClick={() => setFerramentaAtiva(null)}
                          className="absolute right-2 top-2 rounded-lg border border-[var(--border)] p-1.5"
                        >
                          <X size={15} aria-hidden />
                        </button>
                        {ferramentaAtiva === "nota" && (
                      <div>
                        <h3 className="font-serif text-base font-bold">Editar nota</h3>
                        {ultimoAtalho && (
                          <p
                            role="status"
                            aria-live="polite"
                            className="mt-2 rounded-lg bg-[var(--surface-2)] px-2.5 py-1.5 text-sm font-medium"
                          >
                            {ultimoAtalho}
                          </p>
                        )}
                        {notaSelecionada && selecao ? (
                          <>
                            <div className="mt-2 flex items-center gap-2">
                              <button
                                type="button"
                                aria-label="Nota anterior (seta para a esquerda)"
                                title="Nota anterior (←)"
                                onClick={() => navegar(-1)}
                                className="rounded-lg border border-[var(--border)] px-2 py-2"
                              >
                                <ChevronLeft size={18} aria-hidden />
                              </button>
                              <div className="min-w-0 flex-1 text-center">
                                <p className="font-serif text-2xl leading-tight">
                                  {notaSelecionada.pausa
                                    ? "Pausa"
                                    : nomeNota(
                                        notaSelecionada.passo,
                                        notaSelecionada.alteracao,
                                        notaSelecionada.oitava,
                                      )}
                                </p>
                                <p className="text-xs text-[var(--dim)]">
                                  {info.nomesPartes[selecao.parte] ??
                                    `Voz ${selecao.parte + 1}`}{" "}
                                  · compasso {selecao.compasso + 1} ·{" "}
                                  {FIGURAS.find(
                                    (f) => f.valor === notaSelecionada.figura,
                                  )?.nome ?? notaSelecionada.figura}
                                  {notaSelecionada.pontos > 0
                                    ? ` com ${notaSelecionada.pontos} ponto${notaSelecionada.pontos > 1 ? "s" : ""}`
                                    : ""}
                                  {notaSelecionada.fermata
                                    ? " · com fermata (segura +3 tempos no player)"
                                    : ""}
                                  {notaSelecionada.quialtera
                                    ? ` · ${nomeQuialtera(notaSelecionada.quialtera.reais)} (${notaSelecionada.quialtera.reais} no tempo de ${notaSelecionada.quialtera.normais})`
                                    : ""}
                                  {notaSelecionada.ligadaInicio || notaSelecionada.ligadaFim
                                    ? " · ligada"
                                    : ""}
                                </p>
                              </div>
                              <button
                                type="button"
                                aria-label="Próxima nota (seta para a direita)"
                                title="Próxima nota (→)"
                                onClick={() => navegar(1)}
                                className="rounded-lg border border-[var(--border)] px-2 py-2"
                              >
                                <ChevronRight size={18} aria-hidden />
                              </button>
                            </div>

                            <div className="mt-3">
                              <label
                                htmlFor="tipo-figura"
                                className="text-sm font-medium"
                              >
                                Tipo de figura
                                {selecoes.length > 1
                                  ? ` · ${selecoes.length} selecionadas`
                                  : ""}
                              </label>
                              <select
                                id="tipo-figura"
                                value={notaSelecionada.pausa ? "silencio" : "som"}
                                onChange={(e) =>
                                  definirTipoAtual(e.target.value === "silencio")
                                }
                                className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                              >
                                <option value="som">Figura de SOM (nota)</option>
                                <option value="silencio">
                                  Figura de SILÊNCIO (pausa)
                                </option>
                              </select>
                            </div>

                            {quantidadeNotasAltura > 0 && (
                              <div className="mt-4">
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-sm font-medium">
                                    Altura
                                    {quantidadeNotasAltura > 1
                                      ? ` · ${quantidadeNotasAltura} notas`
                                      : ""}
                                  </p>
                                  <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--dim)]">
                                    <input
                                      type="checkbox"
                                      checked={ouvirAoAlterar}
                                      onChange={(e) => {
                                        setOuvirAoAlterar(e.target.checked);
                                        localStorage.setItem(
                                          "ouvir-ao-alterar",
                                          e.target.checked ? "sim" : "nao",
                                        );
                                        e.target.blur();
                                      }}
                                      className="h-4 w-4 accent-[var(--accent)]"
                                    />
                                    Ouvir ao alterar
                                  </label>
                                </div>
                                <div className="mt-1 grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    title="Descer um semitom (seta para baixo)"
                                    className="rounded-lg border border-[var(--border)] px-3 py-2"
                                    onClick={() => moverSemitons(-1, "↓ −1 semitom")}
                                  >
                                    ↓ − semitom
                                  </button>
                                  <button
                                    type="button"
                                    title="Subir um semitom (seta para cima)"
                                    className="rounded-lg border border-[var(--border)] px-3 py-2"
                                    onClick={() => moverSemitons(1, "↑ +1 semitom")}
                                  >
                                    ↑ + semitom
                                  </button>
                                  <button
                                    type="button"
                                    title="Descer um grau da escala (tecla −)"
                                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2"
                                    onClick={() => moverGrau(-1, "− grau")}
                                  >
                                    <ArrowDown size={16} aria-hidden /> − grau
                                  </button>
                                  <button
                                    type="button"
                                    title="Subir um grau da escala (tecla +)"
                                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2"
                                    onClick={() => moverGrau(1, "+ grau")}
                                  >
                                    <ArrowUp size={16} aria-hidden /> + grau
                                  </button>
                                  <button
                                    type="button"
                                    title="Descer uma oitava (Shift + seta para baixo)"
                                    className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
                                    onClick={() => moverOitava(-1, "Shift+↓")}
                                  >
                                    Shift+↓ oitava
                                  </button>
                                  <button
                                    type="button"
                                    title="Subir uma oitava (Shift + seta para cima)"
                                    className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
                                    onClick={() => moverOitava(1, "Shift+↑")}
                                  >
                                    Shift+↑ oitava
                                  </button>
                                  <button
                                    type="button"
                                    title="Ouvir a nota selecionada (Enter)"
                                    className="col-span-2 inline-flex items-center justify-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2"
                                    onClick={ouvirNota}
                                  >
                                    <Volume2 size={16} aria-hidden /> Ouvir nota
                                    (Enter)
                                  </button>
                                </div>
                              </div>
                            )}

                            <div className="mt-4">
                              <p className="text-sm font-medium">
                                Figura
                                {selecoes.length > 1
                                  ? ` · ${selecoes.length} selecionadas`
                                  : ""}{" "}
                                <span className="text-xs font-normal text-[var(--dim)]">
                                  ([ menor · ] maior · . ponto)
                                </span>
                              </p>
                              <div className="mt-1 flex flex-wrap gap-2">
                                {FIGURAS.map((f) => (
                                  <button
                                    key={f.valor}
                                    type="button"
                                    aria-pressed={
                                      notaSelecionada.figura === f.valor
                                    }
                                    className={`rounded-lg px-3 py-2 ${
                                      notaSelecionada.figura === f.valor
                                        ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                                        : "border border-[var(--border)]"
                                    }`}
                                    onClick={() =>
                                      trocarValorAtual(f.valor, null)
                                    }
                                  >
                                    {f.nome}
                                  </button>
                                ))}
                                <button
                                  type="button"
                                  aria-pressed={notaSelecionada.pontos > 0}
                                  className={`rounded-lg px-3 py-2 ${
                                    notaSelecionada.pontos > 0
                                      ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                                      : "border border-[var(--border)]"
                                  }`}
                                  title="Ponto de aumento (tecla .)"
                                  onClick={() => alternarPonto(". ponto")}
                                >
                                  Ponto
                                  {notaSelecionada.pontos > 1 ? "s (2)" : ""}
                                </button>
                              </div>
                              {compassoNaoFecha && soma && (
                                <p
                                  role="status"
                                  className="mt-2 text-sm text-[var(--erro)]"
                                >
                                  Atenção: este compasso soma{" "}
                                  {soma.soma.toLocaleString("pt-BR")} tempos e
                                  a fórmula pede{" "}
                                  {soma.esperado?.toLocaleString("pt-BR")}.
                                  Ajuste as figuras para fechar o compasso.
                                </p>
                              )}
                            </div>

                            <details className="mt-4">
                              <summary className="cursor-pointer text-sm font-medium">
                                Atalhos do teclado
                              </summary>
                              <ul className="mt-2 space-y-1 text-sm text-[var(--dim)]">
                                {[
                                  ["Espaço / P", "no modo Tocar, toca/pausa o player; no Editar, ouve a nota"],
                                  ["Clique no sinal", "seleciona arcada/fermata/ligadura…; arcada de novo vira"],
                                  ["↑ / ↓", "altura: sobe/desce 1 semitom"],
                                  ["Shift+↑ / Shift+↓", "sobe/desce 1 oitava"],
                                  ["+ / −", "sobe/desce 1 grau da escala"],
                                  ["S / Shift+S", "cria / apaga arco de frase"],
                                  ["L / Shift+L", "cria / apaga ligadura de valor"],
                                  ["F", "fermata"],
                                  [",", "vírgula de respiração"],
                                  ["V / Shift+V", "arcada para cima / para baixo"],
                                  ["B / N / #", "bemol / bequadro / sustenido"],
                                  ["K", "staccato"],
                                  ["Delete", "apaga o elemento selecionado"],
                                  ["Alt+Delete", "apaga os sinais da nota"],
                                  ["Alt+A–G", "insere nota depois da selecionada"],
                                  ["Alt+R", "insere pausa depois da selecionada"],
                                  ["← / →", "nota anterior / próxima"],
                                  [
                                    "Shift+← / Shift+→",
                                    "estende a seleção múltipla",
                                  ],
                                  [
                                    "Shift+clique",
                                    "marca/desmarca nota na seleção múltipla",
                                  ],
                                  ["T", "junta a seleção em tercina/quiáltera"],
                                  
                                  ["G", "agrupa os valores selecionados"],
                                  ["Esc", "deseleciona tudo (ou clique fora da partitura)"],
                                  ["< / >", "regulador crescendo/diminuendo entre as notas selecionadas"],
                                  ["[ / ]", "figura menor / maior"],
                                  [".", "ponto de aumento"],
                                  ["R", "figura de som ↔ silêncio nas selecionadas"],
                                  ["Enter", "ouve a nota selecionada"],
                                  ["Ctrl+Z", "desfazer"],
                                ].map(([tecla, descricao]) => (
                                  <li
                                    key={tecla}
                                    className="flex items-baseline gap-2"
                                  >
                                    <kbd className="shrink-0 rounded border border-[var(--border)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-xs text-[var(--text)]">
                                      {tecla}
                                    </kbd>
                                    <span>{descricao}</span>
                                  </li>
                                ))}
                              </ul>
                              <p className="mt-2 text-xs">
                                Os atalhos valem no modo Editar, fora dos
                                campos de texto. Segurar a seta repete o
                                movimento.
                              </p>
                            </details>
                          </>
                        ) : (
                          <p className="mt-2 text-sm text-[var(--dim)]">Nenhuma nota selecionada.</p>
                        )}
                      </div>

                        )}
                        {ferramentaAtiva === "sinais" && (
                      <div>
                        <h3 className="font-serif text-base font-bold">
                          Sinais e inserção
                        </h3>
                        {mensagemFerramenta && (
                          <p
                            role={
                              mensagemFerramenta.tipo === "erro"
                                ? "alert"
                                : "status"
                            }
                            className={`mt-2 rounded-lg px-3 py-2 text-sm ${
                              mensagemFerramenta.tipo === "erro"
                                ? "bg-[color-mix(in_srgb,var(--erro)_10%,transparent)] text-[var(--erro)]"
                                : "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)]"
                            }`}
                          >
                            {mensagemFerramenta.texto}
                          </p>
                        )}

                        <p className="mt-3 text-sm font-medium">
                          Ligaduras e arcos
                        </p>
                        <div className="mt-1 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={selecoes.length < 2}
                            onClick={ligarSelecionadas}
                            title="Ligadura de prolongação entre notas da mesma altura (tecla L)"
                            className="rounded-lg border border-[var(--border)] px-2 py-2 text-sm disabled:opacity-40"
                          >
                            ‿ Ligadura de valor (L)
                          </button>
                          <button
                            type="button"
                            disabled={selecoes.length < 2}
                            onClick={arcoSelecionadas}
                            title="Arco de frase entre a primeira e a última nota selecionada, ancorado só nesta voz (tecla S)"
                            className="rounded-lg border border-[var(--border)] px-2 py-2 text-sm disabled:opacity-40"
                          >
                            ⌒ Arco de frase (S)
                          </button>
                          <button
                            type="button"
                            onClick={apagarLigaduraSelecionadas}
                            title="Apaga a ligadura de prolongação das notas selecionadas (Shift+L)"
                            className="rounded-lg border border-[var(--border)] px-2 py-2 text-sm"
                          >
                            Apagar ligadura
                          </button>
                          <button
                            type="button"
                            onClick={apagarArcoSelecionadas}
                            title="Apaga o arco de frase das notas selecionadas, início e fim (Shift+S)"
                            className="rounded-lg border border-[var(--border)] px-2 py-2 text-sm"
                          >
                            Apagar arco
                          </button>
                        </div>

                        <p className="mt-3 text-sm font-medium">Acidentes</p>
                        <div className="mt-1 grid grid-cols-3 gap-2">
                          {(
                            [
                              [-1, "♭ Bemol (B)"],
                              [0, "♮ Bequadro (N)"],
                              [1, "♯ Sustenido (#)"],
                            ] as [number, string][]
                          ).map(([alteracao, rotulo]) => (
                            <button
                              key={rotulo}
                              type="button"
                              disabled={quantidadeNotasAltura === 0}
                              aria-pressed={
                                notaSelecionada?.alteracao === alteracao
                              }
                              onClick={() => acidenteSelecionada(alteracao)}
                              className={`rounded-lg px-2 py-2 text-sm disabled:opacity-40 ${
                                notaSelecionada &&
                                !notaSelecionada.pausa &&
                                notaSelecionada.alteracao === alteracao
                                  ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                                  : "border border-[var(--border)]"
                              }`}
                            >
                              {rotulo}
                            </button>
                          ))}
                        </div>

                        <p className="mt-3 text-sm font-medium">
                          Sinais e arcadas
                        </p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          {(
                            [
                              ["fermata", "𝄐 Fermata (F)", notaSelecionada?.fermata],
                              [
                                "respiracao",
                                "ʼ Vírgula (,)",
                                notaSelecionada?.respiro,
                              ],
                              [
                                "arcada-baixo",
                                "⊓ Arco p/ baixo (Shift+V)",
                                notaSelecionada?.arcada === "baixo",
                              ],
                              [
                                "arcada-cima",
                                "∨ Arco p/ cima (V)",
                                notaSelecionada?.arcada === "cima",
                              ],
                              [
                                "staccato",
                                "· Staccato (K)",
                                notaSelecionada?.staccato,
                              ],
                              ["acento", "> Acento", notaSelecionada?.acento],
                              ["tenuto", "— Tenuto", notaSelecionada?.tenuto],
                              [
                                "marcato",
                                "∧ Marcato",
                                notaSelecionada?.marcato,
                              ],
                            ] as [SinalFerramenta, string, boolean | undefined][]
                          ).map(([sinal, rotulo, ativo]) => (
                            <button
                              key={sinal}
                              type="button"
                              disabled={!notaSelecionada}
                              aria-pressed={Boolean(ativo)}
                              onClick={() => sinalSelecionadas(sinal)}
                              className={`rounded-lg px-2.5 py-2 text-sm disabled:opacity-40 ${
                                ativo
                                  ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                                  : "border border-[var(--border)]"
                              }`}
                            >
                              {rotulo}
                            </button>
                          ))}
                          <button
                            type="button"
                            disabled={!notaSelecionada}
                            aria-pressed={(notaSelecionada?.pontos ?? 0) > 0}
                            onClick={() => alternarPonto(". ponto")}
                            title="Ponto de aumento (tecla .)"
                            className={`rounded-lg px-2.5 py-2 text-sm disabled:opacity-40 ${
                              (notaSelecionada?.pontos ?? 0) > 0
                                ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                                : "border border-[var(--border)]"
                            }`}
                          >
                            . Ponto de aumento
                          </button>
                        </div>

                        <p className="mt-3 text-sm font-medium">
                          Inserir nota, pausa ou acorde
                        </p>
                        <div className="mt-1 grid grid-cols-4 gap-2">
                          <div>
                            <label
                              htmlFor="inserir-passo"
                              className="text-xs text-[var(--dim)]"
                            >
                              Nota
                            </label>
                            <select
                              id="inserir-passo"
                              value={inserirPasso}
                              onChange={(e) => setInserirPasso(e.target.value)}
                              className="mt-0.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm"
                            >
                              {(
                                [
                                  ["C", "Dó"],
                                  ["D", "Ré"],
                                  ["E", "Mi"],
                                  ["F", "Fá"],
                                  ["G", "Sol"],
                                  ["A", "Lá"],
                                  ["B", "Si"],
                                ] as [string, string][]
                              ).map(([valor, nome]) => (
                                <option key={valor} value={valor}>
                                  {nome}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label
                              htmlFor="inserir-oitava"
                              className="text-xs text-[var(--dim)]"
                            >
                              Oitava
                            </label>
                            <select
                              id="inserir-oitava"
                              value={inserirOitava}
                              onChange={(e) =>
                                setInserirOitava(Number(e.target.value))
                              }
                              className="mt-0.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm"
                            >
                              {[2, 3, 4, 5, 6].map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-2">
                            <label
                              htmlFor="inserir-figura"
                              className="text-xs text-[var(--dim)]"
                            >
                              Figura
                            </label>
                            <select
                              id="inserir-figura"
                              value={inserirFigura}
                              onChange={(e) => setInserirFigura(e.target.value)}
                              className="mt-0.5 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm"
                            >
                              {FIGURAS.map((f) => (
                                <option key={f.valor} value={f.valor}>
                                  {f.nome}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={!notaSelecionada}
                            onClick={() => inserirNaSelecao("depois")}
                            className="rounded-lg border border-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-40"
                          >
                            Inserir nota depois
                          </button>
                          <button
                            type="button"
                            disabled={!notaSelecionada}
                            onClick={() => inserirNaSelecao("antes")}
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            Inserir antes
                          </button>
                          <button
                            type="button"
                            disabled={!notaSelecionada}
                            onClick={() => inserirNaSelecao("depois", true)}
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            Inserir pausa depois
                          </button>
                          <button
                            type="button"
                            disabled={!notaSelecionada || notaSelecionada.pausa}
                            onClick={() => inserirNaSelecao("acorde")}
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            Adicionar ao acorde
                          </button>
                          <button
                            type="button"
                            disabled={!notaSelecionada}
                            onClick={() => inserirNaSelecao("substituir")}
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            Substituir selecionado
                          </button>
                          <button
                            type="button"
                            aria-pressed={inserirPontos > 0}
                            onClick={() =>
                              setInserirPontos((p) => (p + 1) % 3)
                            }
                            title="Ponto de aumento da nota inserida"
                            className={`rounded-lg px-3 py-2 text-sm disabled:opacity-40 ${
                              inserirPontos > 0
                                ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                                : "border border-[var(--border)]"
                            }`}
                          >
                            . Ponto{inserirPontos > 1 ? "s (2)" : ""}
                          </button>
                          <button
                            type="button"
                            aria-pressed={modoInserir}
                            onClick={() => setModoInserir((v) => !v)}
                            className={`rounded-lg px-3 py-2 text-sm font-medium ${
                              modoInserir
                                ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                : "border border-[var(--border)]"
                            }`}
                          >
                            Inserir ao clicar {modoInserir ? "ligado" : "desligado"}
                          </button>
                        </div>

                        <p className="mt-3 text-sm font-medium">Apagar</p>
                        <div className="mt-1 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={!notaSelecionada}
                            onClick={apagarSelecionadas}
                            title="Apaga o elemento selecionado; nota vira pausa do mesmo valor (Delete)"
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--erro)] px-2 py-2 text-sm font-medium text-[var(--erro)] disabled:opacity-40"
                          >
                            <Trash2 size={15} aria-hidden /> Apagar elemento
                            (Del)
                          </button>
                          <button
                            type="button"
                            disabled={!notaSelecionada}
                            onClick={apagarSinaisSelecionadas}
                            title="Apaga arcadas, arcos, ligaduras, fermata e articulações da nota (Alt+Delete)"
                            className="rounded-lg border border-[var(--border)] px-2 py-2 text-sm disabled:opacity-40"
                          >
                            Apagar sinais (Alt+Del)
                          </button>
                        </div>

                        <p className="mt-3 text-sm font-medium">
                          Compassos, fórmula e andamento
                        </p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={!selecao}
                            onClick={() =>
                              selecao &&
                              info?.formula &&
                              aplicarFerramenta((doc) =>
                                adicionarCompasso(
                                  doc,
                                  selecao.compasso,
                                  info.formula!,
                                ),
                              )
                            }
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            + Compasso depois
                          </button>
                          <button
                            type="button"
                            disabled={!selecao}
                            onClick={() =>
                              selecao &&
                              aplicarFerramenta((doc) =>
                                duplicarCompasso(doc, selecao.compasso),
                              )
                            }
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            Duplicar compasso
                          </button>
                          <button
                            type="button"
                            disabled={!selecao}
                            onClick={() =>
                              selecao &&
                              aplicarFerramenta((doc) =>
                                apagarCompasso(doc, selecao.compasso),
                              )
                            }
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            Apagar compasso
                          </button>
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <div>
                            <label
                              htmlFor="formula-nova"
                              className="text-xs text-[var(--dim)]"
                            >
                              Fórmula
                            </label>
                            <div className="mt-0.5 flex gap-1.5">
                              <select
                                id="formula-nova"
                                value={formulaNova}
                                onChange={(e) => setFormulaNova(e.target.value)}
                                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm"
                              >
                                {[
                                  "4/4",
                                  "3/4",
                                  "2/4",
                                  "6/8",
                                  "9/8",
                                  "12/8",
                                  "2/2",
                                  "6/4",
                                  "3/2",
                                  "5/4",
                                ].map((f) => (
                                  <option key={f} value={f}>
                                    {f}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => {
                                  const [n = 4, d = 4] = formulaNova
                                    .split("/")
                                    .map(Number);
                                  aplicarFerramenta((doc) =>
                                    definirFormula(doc, n, d),
                                  );
                                }}
                                className="rounded-lg border border-[var(--border)] px-2.5 py-2 text-sm"
                              >
                                Aplicar
                              </button>
                            </div>
                          </div>
                          <div>
                            <label
                              htmlFor="andamento-novo"
                              className="text-xs text-[var(--dim)]"
                            >
                              Andamento ♩ = bpm
                            </label>
                            <div className="mt-0.5 flex gap-1.5">
                              <input
                                id="andamento-novo"
                                type="number"
                                value={andamentoNovo}
                                onChange={(e) =>
                                  setAndamentoNovo(Number(e.target.value))
                                }
                                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-sm"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  aplicarFerramenta((doc) =>
                                    definirAndamento(
                                      doc,
                                      Math.min(
                                        240,
                                        Math.max(30, andamentoNovo || 84),
                                      ),
                                    ),
                                  )
                                }
                                className="rounded-lg border border-[var(--border)] px-2.5 py-2 text-sm"
                              >
                                Aplicar
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                        )}
                        {ferramentaAtiva === "juntar" && (
                      <div>
                        <h3 className="font-serif text-base font-bold">Juntar notas</h3>
                        <p
                          role="status"
                          aria-live="polite"
                          className="mt-2 rounded-lg bg-[var(--surface-2)] px-2.5 py-1.5 text-sm font-medium"
                        >
                          {selecoes.length === 0
                            ? "Nenhuma nota selecionada."
                            : selecoes.length === 1
                              ? "1 nota selecionada — selecione mais para juntar."
                              : `${selecoes.length} notas selecionadas${
                                  notasSelecionadas.length > 0
                                    ? ` · ${notasSelecionadas
                                        .map((n) =>
                                          n.pausa
                                            ? "pausa"
                                            : nomeNota(
                                                n.passo,
                                                n.alteracao,
                                                n.oitava,
                                              ),
                                        )
                                        .join(", ")} · compasso ${(notasSelecionadas[0]?.ref.compasso ?? 0) + 1}`
                                    : ""
                                }`}
                        </p>
                        <p className="mt-2 text-xs text-[var(--dim)]">
                          Shift+clique marca/desmarca notas. A seleção fica
                          ao abrir as ferramentas; Esc ou clique fora da
                          partitura limpa.
                        </p>
                        <div className="mt-2 flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => navegar(1, true)}
                            title="Adiciona a próxima nota à seleção (Shift+→)"
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
                          >
                            Adicionar próxima
                          </button>
                          <button
                            type="button"
                            onClick={limparSelecaoMultipla}
                            disabled={selecoes.length === 0}
                            className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-40"
                          >
                            Limpar seleção
                          </button>
                        </div>

                        {selecoes.length >= 2 && (
                          <div className="mt-3">
                            <label
                              htmlFor="razao-quialtera"
                              className="block text-sm font-medium"
                            >
                              Quiáltera
                            </label>
                            <select
                              id="razao-quialtera"
                              value={normaisDaSelecao}
                              onChange={(e) =>
                                setNormaisEscolhidos({
                                  reais: selecoes.length,
                                  normais: Number(e.target.value),
                                })
                              }
                              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                            >
                              {opcoesDaSelecao.map((normais) => (
                                <option key={normais} value={normais}>
                                  {selecoes.length} no tempo de {normais} (
                                  {nomeQuialtera(selecoes.length)})
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                        <div className="mt-3 grid gap-2">
                          <button
                            type="button"
                            disabled={selecoes.length < 2}
                            onClick={juntarQuialteraSelecionadas}
                            title="Junta a seleção em tercina/quiáltera (tecla T)"
                            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-sm disabled:opacity-40"
                          >
                            <Music4 size={17} aria-hidden />
                            {selecoes.length >= 2
                              ? `Juntar em ${nomeQuialtera(selecoes.length)} (${selecoes.length}:${normaisDaSelecao})`
                              : "Juntar em tercina"}
                          </button>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={selecoes.length < 2}
                              onClick={ligarSelecionadas}
                              title="Ligadura de prolongação entre as selecionadas (tecla L)"
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)] px-3 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                            >
                              <Link2 size={16} aria-hidden /> Ligar notas
                            </button>
                            <button
                              type="button"
                              disabled={selecoes.length < 2}
                              onClick={agruparSelecionadas}
                              title="Agrupa os valores numa figura maior (tecla G)"
                              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--accent)] px-3 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                            >
                              <Layers size={16} aria-hidden /> Agrupar valores
                            </button>
                          </div>
                        </div>
                        {mensagemJuncao && (
                          <p
                            role={mensagemJuncao.tipo === "erro" ? "alert" : "status"}
                            className={`mt-3 rounded-lg px-3 py-2 text-sm ${
                              mensagemJuncao.tipo === "erro"
                                ? "bg-[color-mix(in_srgb,var(--erro)_10%,transparent)] text-[var(--erro)]"
                                : "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)]"
                            }`}
                          >
                            {mensagemJuncao.texto}
                          </p>
                        )}
                      </div>


                        )}
                        {ferramentaAtiva === "barras" && barrasInfo && (
                        <div>
                          <h3 className="flex items-center gap-2 font-serif text-lg">
                            <Repeat size={18} aria-hidden /> Barras e ritornelos
                          </h3>
                          <label
                            htmlFor="divisa-barra"
                            className="mt-3 block text-sm font-medium"
                          >
                            Divisa entre compassos
                          </label>
                          <select
                            id="divisa-barra"
                            value={divisaAtual}
                            onChange={(e) => {
                              setDivisaEscolhida(Number(e.target.value));
                              setRepeticoesExtras(null);
                              setMensagemBarras(null);
                            }}
                            className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                          >
                            {Array.from(
                              { length: barrasInfo.totalCompassos + 1 },
                              (_, d) => (
                                <option key={d} value={d}>
                                  {d === 0
                                    ? "Início da peça"
                                    : d === barrasInfo.totalCompassos
                                      ? `Fim da peça (depois do compasso ${d})`
                                      : `Entre os compassos ${d} e ${d + 1}`}
                                </option>
                              ),
                            )}
                          </select>
                          <p className="mt-2 text-sm" role="status">
                            Barra atual{" "}
                            {rotuloDivisa(divisaAtual, barrasInfo.totalCompassos)}
                            :{" "}
                            <strong>
                              {barraAtual
                                ? ROTULO_BARRA[barraAtual.tipo]
                                : "Simples"}
                            </strong>
                            {barraAtual?.vezes
                              ? ` — toca o trecho ${barraAtual.vezes} vezes`
                              : ""}
                          </p>
                          <div
                            className="mt-2 grid grid-cols-2 gap-2"
                            aria-label="Tipo de barra"
                          >
                            {(
                              [
                                "simples",
                                "dupla",
                                "final",
                                "ritornelo-inicial",
                                "ritornelo-final",
                                "inicial-e-final",
                                "remover",
                              ] as TipoBarra[]
                            ).map((tipo) => (
                              <button
                                key={tipo}
                                type="button"
                                aria-pressed={
                                  (barraAtual?.tipo ?? "simples") ===
                                  (tipo as string)
                                }
                                onClick={() => aplicarBarraEscolhida(tipo)}
                                className={`rounded-lg px-3 py-2 text-sm font-medium ${
                                  (barraAtual?.tipo ?? "simples") ===
                                  (tipo as string)
                                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                    : "border border-[var(--border)]"
                                }`}
                              >
                                {ROTULO_BARRA[tipo]}
                              </button>
                            ))}
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <label
                              htmlFor="repeticoes-extras"
                              className="text-sm font-medium"
                            >
                              Repetições do :| (vezes a mais)
                            </label>
                            <CampoNumerico
                              id="repeticoes-extras"
                              valor={repeticoesExtrasAtual}
                              onValor={(v) => setRepeticoesExtras(v)}
                              min={1}
                              max={15}
                              rotulo="Repetições a mais do ritornelo final"
                              className="w-16 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-center text-sm font-medium"
                            />
                            <span className="text-xs text-[var(--dim)]">
                              = tocar o trecho {repeticoesExtrasAtual + 1}{" "}
                              vezes. Vale ao aplicar o ritornelo final.
                            </span>
                          </div>

                          <h4 className="mt-4 text-sm font-semibold">
                            Casas de vez
                          </h4>
                          <div className="mt-2 flex flex-wrap items-end gap-2">
                            <div>
                              <label
                                htmlFor="casa-compasso"
                                className="block text-xs font-medium"
                              >
                                Compasso da casa
                              </label>
                              <select
                                id="casa-compasso"
                                value={casaCompassoAtual}
                                onChange={(e) => {
                                  setCasaCompassoEscolhido(
                                    Number(e.target.value),
                                  );
                                  setMensagemBarras(null);
                                }}
                                className="mt-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                              >
                                {Array.from(
                                  { length: barrasInfo.totalCompassos },
                                  (_, c) => (
                                    <option key={c} value={c}>
                                      Compasso {c + 1}
                                    </option>
                                  ),
                                )}
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor="casa-comprimento"
                                className="block text-xs font-medium"
                              >
                                Duração (compassos)
                              </label>
                              <CampoNumerico
                                id="casa-comprimento"
                                valor={casaComprimento}
                                onValor={setCasaComprimento}
                                min={1}
                                max={16}
                                rotulo="Duração da casa em compassos"
                                className="mt-1 w-16 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-center text-sm font-medium"
                              />
                            </div>
                          </div>
                          <p className="mt-2 text-sm" role="status">
                            {casaAtual
                              ? `Casa atual no compasso ${casaCompassoAtual + 1}: ${casaAtual.texto}`
                              : `Sem casa no compasso ${casaCompassoAtual + 1}.`}
                          </p>
                          <div
                            className="mt-2 flex flex-wrap gap-2"
                            aria-label="Marcar casa de vez"
                          >
                            {(
                              [
                                ["1", "Casa 1ª vez"],
                                ["2", "Casa 2ª vez"],
                                ["3", "Casa 3ª vez"],
                                ["1,2", "Casa 1,2ª vez"],
                              ] as [string, string][]
                            ).map(([numero, rotulo]) => (
                              <button
                                key={numero}
                                type="button"
                                aria-pressed={casaAtual?.numero === numero}
                                onClick={() => aplicarCasaEscolhida(numero)}
                                className={`rounded-lg px-3 py-2 text-sm font-medium ${
                                  casaAtual?.numero === numero
                                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                    : "border border-[var(--border)]"
                                }`}
                              >
                                {rotulo}
                              </button>
                            ))}
                            <button
                              type="button"
                              disabled={!casaAtual}
                              onClick={() => aplicarCasaEscolhida(null)}
                              className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium disabled:opacity-40"
                            >
                              Remover casa
                            </button>
                          </div>

                          {(barrasInfo.barras.length > 0 ||
                            barrasInfo.casas.length > 0) && (
                            <div className="mt-4">
                              <h4 className="text-sm font-semibold">
                                Na partitura agora
                              </h4>
                              <ul className="mt-1 space-y-1">
                                {barrasInfo.barras.map((b) => (
                                  <li key={`b-${b.divisa}`}>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setDivisaEscolhida(b.divisa);
                                        setRepeticoesExtras(null);
                                      }}
                                      className="text-left text-sm text-[var(--accent-strong)] underline-offset-2 hover:underline"
                                    >
                                      {ROTULO_BARRA[b.tipo]}{" "}
                                      {rotuloDivisa(
                                        b.divisa,
                                        barrasInfo.totalCompassos,
                                      )}
                                      {b.vezes
                                        ? ` (toca ${b.vezes} vezes)`
                                        : ""}
                                    </button>
                                  </li>
                                ))}
                                {barrasInfo.casas.map((c) => (
                                  <li key={`c-${c.compasso}`}>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCasaCompassoEscolhido(c.compasso)
                                      }
                                      className="text-left text-sm text-[var(--accent-strong)] underline-offset-2 hover:underline"
                                    >
                                      Casa {c.texto} no compasso{" "}
                                      {c.compasso + 1}
                                      {c.fim > c.compasso
                                        ? `–${c.fim + 1}`
                                        : ""}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}

                          {metaHinario && (
                            <button
                              type="button"
                              disabled={restaurarBarras.isPending}
                              onClick={() =>
                                restaurarBarras.mutate(metaHinario.numero)
                              }
                              className="mt-4 w-full rounded-lg border border-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-40"
                            >
                              {restaurarBarras.isPending
                                ? "Copiando as barras da biblioteca…"
                                : "Restaurar barras do Hinário 5 nesta cópia"}
                            </button>
                          )}


                          {mensagemBarras && (
                            <p
                              role={
                                mensagemBarras.tipo === "erro"
                                  ? "alert"
                                  : "status"
                              }
                              className={`mt-3 rounded-lg px-3 py-2 text-sm ${
                                mensagemBarras.tipo === "erro"
                                  ? "bg-[color-mix(in_srgb,var(--erro)_10%,transparent)] text-[var(--erro)]"
                                  : "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)]"
                              }`}
                            >
                              {mensagemBarras.texto}
                            </p>
                          )}
                        </div>
                        )}
                        {ferramentaAtiva === "tonalidade" && (
                      <div>
                        <h3 className="font-serif text-base font-bold">
                          Tonalidade e dinâmicas
                        </h3>
                        {mensagemFerramenta && (
                          <p
                            role={mensagemFerramenta.tipo === "erro" ? "alert" : "status"}
                            className={`mt-2 rounded-lg px-3 py-2 text-sm ${
                              mensagemFerramenta.tipo === "erro"
                                ? "bg-[color-mix(in_srgb,var(--erro)_10%,transparent)] text-[var(--erro)]"
                                : "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)]"
                            }`}
                          >
                            {mensagemFerramenta.texto}
                          </p>
                        )}
                        <label
                          htmlFor="armadura"
                          className="mt-3 block text-sm font-medium"
                        >
                          Armadura de clave
                        </label>
                        <select
                          id="armadura"
                          value={info.fifths}
                          onChange={(e) =>
                            aplicarEdicao((doc) =>
                              editarArmadura(doc, Number(e.target.value)),
                            )
                          }
                          className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
                        >
                          {[-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map(
                            (f) => (
                              <option key={f} value={f}>
                                {nomeTonalidade(f)}
                              </option>
                            ),
                          )}
                        </select>

                        <p className="mt-4 text-sm font-medium">
                          Dinâmicas da partitura ({info.dinamicas.length})
                        </p>
                        {info.dinamicas.length === 0 ? (
                          <p className="mt-1 text-sm text-[var(--dim)]">
                            Nenhuma dinâmica reconhecida. Adicione abaixo, na
                            nota selecionada.
                          </p>
                        ) : (
                          <ul className="mt-1 max-h-56 divide-y divide-[var(--border)] overflow-y-auto">
                            {info.dinamicas.map((din, i) => (
                              <li
                                key={`${din.parte}-${din.compasso}-${din.direcao}-${i}`}
                                className="flex items-center gap-2 py-1.5"
                              >
                                <span className="flex-1 text-sm">
                                  {info.nomesPartes[din.parte] ??
                                    `Voz ${din.parte + 1}`}{" "}
                                  · compasso {din.compasso + 1}
                                </span>
                                <label className="sr-only" htmlFor={`din-${i}`}>
                                  Dinâmica do compasso {din.compasso + 1}
                                </label>
                                <select
                                  id={`din-${i}`}
                                  value={din.valor}
                                  onChange={(e) =>
                                    aplicarEdicao((doc) =>
                                      editarDinamica(doc, din, e.target.value),
                                    )
                                  }
                                  className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 font-serif italic"
                                >
                                  {DINAMICAS.map((d) => (
                                    <option key={d} value={d}>
                                      {d}
                                    </option>
                                  ))}
                                  {!DINAMICAS.includes(din.valor) && (
                                    <option value={din.valor}>{din.valor}</option>
                                  )}
                                </select>
                                <button
                                  type="button"
                                  aria-label={`Excluir dinâmica ${din.valor} do compasso ${din.compasso + 1}`}
                                  onClick={() =>
                                    aplicarEdicao((doc) =>
                                      excluirDinamica(doc, din),
                                    )
                                  }
                                  className="rounded-lg border border-[var(--border)] px-2 py-1.5"
                                >
                                  <Trash2 size={15} aria-hidden />
                                </button>
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-3 flex flex-wrap items-end gap-2">
                          <div>
                            <label
                              htmlFor="nova-dinamica"
                              className="block text-sm font-medium"
                            >
                              Nova dinâmica
                            </label>
                            <select
                              id="nova-dinamica"
                              value={novaDinamica}
                              onChange={(e) => setNovaDinamica(e.target.value)}
                              className="mt-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-serif italic"
                            >
                              {DINAMICAS.map((d) => (
                                <option key={d} value={d}>
                                  {d}
                                </option>
                              ))}
                            </select>
                          </div>
                          <button
                            type="button"
                            disabled={!selecao}
                            onClick={() =>
                              selecao &&
                              aplicarEdicao((doc) =>
                                adicionarDinamica(doc, selecao, novaDinamica),
                              )
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--accent)] px-3 py-2 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                          >
                            <Plus size={16} aria-hidden /> Adicionar na nota
                            selecionada
                          </button>
                        </div>

                        <p className="mt-4 text-sm font-medium">
                          Regulador entre as notas selecionadas
                        </p>
                        <p
                          role="status"
                          aria-live="polite"
                          className="mt-1 text-xs text-[var(--dim)]"
                        >
                          {selecoes.length >= 2
                            ? `${selecoes.length} notas selecionadas — o regulador estica da primeira à última, entre a pauta da clave de sol e a da clave de dó.`
                            : "Shift+clique nas notas (pelo menos 2): o regulador estica da primeira à última, entre a pauta da clave de sol e a da clave de dó."}
                        </p>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            disabled={selecoes.length < 2}
                            onClick={() => reguladorSelecionadas("crescendo")}
                            aria-label="Criar regulador crescendo (<) entre as notas selecionadas"
                            title="Crescendo: ponta na primeira nota, abertura na última (tecla <)"
                            className="rounded-xl border border-[var(--accent)] px-3 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                          >
                            <span aria-hidden className="font-serif text-lg leading-none">&lt;</span>{" "}
                            Crescendo
                          </button>
                          <button
                            type="button"
                            disabled={selecoes.length < 2}
                            onClick={() => reguladorSelecionadas("diminuendo")}
                            aria-label="Criar regulador diminuendo (>) entre as notas selecionadas"
                            title="Diminuendo: abertura na primeira nota, ponta na última (tecla >)"
                            className="rounded-xl border border-[var(--accent)] px-3 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                          >
                            <span aria-hidden className="font-serif text-lg leading-none">&gt;</span>{" "}
                            Diminuendo
                          </button>
                        </div>
                        {info.reguladores.length > 0 && (
                          <>
                            <p className="mt-3 text-sm font-medium">
                              Reguladores da partitura ({info.reguladores.length})
                            </p>
                            <ul className="mt-1 max-h-40 divide-y divide-[var(--border)] overflow-y-auto">
                              {info.reguladores.map((reg) => (
                                <li
                                  key={chaveRegulador(reg)}
                                  className="flex items-center gap-2 py-1.5"
                                >
                                  <span className="flex-1 text-sm">
                                    <span aria-hidden className="font-serif">
                                      {reg.tipo === "crescendo" ? "<" : ">"}
                                    </span>{" "}
                                    {reg.tipo === "crescendo"
                                      ? "Crescendo"
                                      : "Diminuendo"}{" "}
                                    · compassos {reg.compassoInicio + 1}–
                                    {reg.compassoFim + 1}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Inverter regulador dos compassos ${reg.compassoInicio + 1} a ${reg.compassoFim + 1}`}
                                    title="Inverter < ↔ >"
                                    onClick={() =>
                                      aplicarFerramenta((doc) =>
                                        inverterRegulador(doc, reg),
                                      )
                                    }
                                    className="rounded-lg border border-[var(--border)] px-2 py-1.5 text-sm"
                                  >
                                    {reg.tipo === "crescendo" ? ">" : "<"}
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Excluir regulador dos compassos ${reg.compassoInicio + 1} a ${reg.compassoFim + 1}`}
                                    onClick={() =>
                                      aplicarFerramenta((doc) =>
                                        excluirRegulador(doc, reg),
                                      )
                                    }
                                    className="rounded-lg border border-[var(--border)] px-2 py-1.5"
                                  >
                                    <Trash2 size={15} aria-hidden />
                                  </button>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                        )}
                      </aside>
                    )}
                    <div key="folha-area" className="min-w-0 flex-1">
                      {modoPartitura === "editar" && notaSelecionada && selecao && (
                        <div key="barra-nota" className="sticky top-[8.5rem] z-10 mb-1.5 flex items-center gap-1.5 rounded-xl bg-[var(--surface)]/95 px-2 py-1 text-sm shadow-sm ring-1 ring-[var(--border)] backdrop-blur lg:top-16">
                          <button type="button" aria-label="Nota anterior (seta para a esquerda)" title="Nota anterior (←)" onClick={() => navegar(-1)} className="rounded-lg border border-[var(--border)] p-1.5">
                            <ChevronLeft size={16} aria-hidden />
                          </button>
                          <span className="min-w-0 flex-1 truncate">
                            <strong className="font-serif">
                              {notaSelecionada.pausa ? "Pausa" : nomeNota(notaSelecionada.passo, notaSelecionada.alteracao, notaSelecionada.oitava)}
                            </strong>{" "}
                            <span className="text-xs text-[var(--dim)]">
                              {info.nomesPartes[selecao.parte] ?? `Voz ${selecao.parte + 1}`} · c. {selecao.compasso + 1}
                              {selecoes.length > 1 ? ` · ${selecoes.length} selecionadas` : ""}
                            </span>
                          </span>
                          <select
                            aria-label="Tipo da figura selecionada: som ou silêncio"
                            title="Figura de som ou de silêncio (tecla R alterna)"
                            value={notaSelecionada.pausa ? "silencio" : "som"}
                            onChange={(e) =>
                              definirTipoAtual(e.target.value === "silencio")
                            }
                            className="w-28 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1.5 text-sm"
                          >
                            <option value="som">SOM (nota)</option>
                            <option value="silencio">SILÊNCIO</option>
                          </select>
                          <button type="button" aria-label="Ouvir nota selecionada" title="Ouvir nota (Enter)" onClick={ouvirNota} className="rounded-lg border border-[var(--border)] p-1.5">
                            <Volume2 size={16} aria-hidden />
                          </button>
                          <button type="button" aria-label="Próxima nota (seta para a direita)" title="Próxima nota (→)" onClick={() => navegar(1)} className="rounded-lg border border-[var(--border)] p-1.5">
                            <ChevronRight size={16} aria-hidden />
                          </button>
                        </div>
                      )}
                      {/* caixa do zoom: a folha cresce dentro dela e
                          rola na horizontal; pinça amplia mantendo o
                          ponto focado, um dedo arrasta a folha ampliada */}
                      <div
                        key="caixa-folha"
                        ref={caixaFolhaRef}
                        onPointerDown={ponteiroNaFolha}
                        onPointerMove={moverPonteiroNaFolha}
                        onPointerUp={soltarPonteiroNaFolha}
                        onPointerCancel={soltarPonteiroNaFolha}
                        className="overflow-x-auto rounded-[var(--radius)]"
                        style={{ touchAction: "pan-y" }}
                      >
                        <div style={{ width: `${zoomFolha * 100}%` }}>
                          <div
                            ref={folhaRef}
                            onClick={clicarNaFolha}
                            tabIndex={0}
                            className="folha overflow-hidden rounded-[var(--radius)] shadow-lg ring-1 ring-[var(--border)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                            aria-label={
                              modoPartitura === "tocar"
                                ? "Partitura no modo Tocar. Toque num compasso para pular a reprodução para ele. O marcador azul-esverdeado mostra a nota que o player está tocando. Pinça ou botões de zoom ampliam a folha."
                                : "Partitura no modo Editar, sem player. Toque numa nota para selecionar, Shift+clique marca várias notas (a seleção fica ao abrir as ferramentas; Esc ou clique fora da partitura limpa), ou toque direto num sinal — arcada, fermata, ligadura, arco, acidente, ponto, dinâmica, regulador. Arcada clicada de novo vira para cima ou para baixo; Delete apaga só o sinal selecionado. Pinça ou botões de zoom ampliam a folha."
                            }
                          >
                            {desenho?.paginas.map((paginaSvg, i) => (
                              <div
                                key={i}
                                dangerouslySetInnerHTML={{ __html: paginaSvg }}
                              />
                            ))}
                            {!desenho && (
                              <p className="px-4 py-16 text-center text-sm text-neutral-600">
                                {erroDesenho
                                  ? `Não consegui desenhar a folha (${erroDesenho}). A edição pelo painel ao lado continua funcionando.`
                                  : "Desenhando a partitura…"}
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                      {desenhando && desenho && (
                        <p role="status" className="mt-1 text-xs text-[var(--dim)]">
                          Redesenhando…
                        </p>
                      )}
                      {desenho && !desenho.cliqueConfiavel && (
                        <p className="mt-2 text-sm">
                          Clique direto indisponível nesta partitura — use Anterior/Próxima.
                        </p>
                      )}
                    </div>

                  </div>
                </>
              )}
            </section>
          )}

          {/* ============ PÁGINA: ESTUDO ============ */}
          {pagina === "estudo" && (
            <section key="estudo" className="entrada-pagina">
              <h1 className="hidden font-serif text-3xl font-bold lg:block">Estudo de violino</h1>
              {!xml || !info ? (
                <div className="mt-4 flex flex-col items-center rounded-[var(--radius)] bg-[var(--surface)] px-6 py-14 text-center shadow-sm ring-1 ring-[var(--border)]">
                  <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
                    <GraduationCap size={30} aria-hidden />
                  </span>
                  <h2 className="mt-4 font-serif text-xl">Abra uma partitura para estudar</h2>
                  <div className="mt-5 flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={() => irPara("minhas")} className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-md">
                      <LibraryBig size={18} aria-hidden /> Minhas transcrições
                    </button>
                    <button type="button" disabled={carregarExemplo.isPending || transcrevendo} onClick={() => carregarExemplo.mutate()} className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40">
                      <Play size={18} aria-hidden /> Usar o exemplo
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <p className="mt-1 max-w-3xl text-sm text-[var(--dim)] lg:text-base">
                    <strong className="text-[var(--text)]">{titulo}</strong>
                    {editadoHinario && (
                      <>
                        {" "}
                        <SeloEditado />
                      </>
                    )}{" "}
                    · {nomeTonalidade(info.fifths)} · {totalCompassos} compassos
                    {colecaoDaPeca
                      ? ` · coleção ${colecaoDaPeca.nome}`
                      : " · avulsa"}
.
                  </p>
                  {metaHinario && <ChipsHinario meta={metaHinario} />}
                    {metaHinario && !varianteAtual && <AvisoRevisao meta={metaHinario} />}
                  <div className="mt-4 grid items-start gap-4 xl:grid-cols-[26rem_minmax(0,1fr)]">
                    <div className="order-2 min-w-0 xl:order-1">
                      <PainelEstudo
                        titulo={titulo}
                        fifths={info.fifths}
                        totalCompassos={totalCompassos}
                        nomesVozes={info.nomesPartes}
                        notaSelecionadaRotulo={notaSelecionada && selecao ? `${notaSelecionada.pausa ? "Pausa" : nomeNota(notaSelecionada.passo, notaSelecionada.alteracao, notaSelecionada.oitava)} · compasso ${selecao.compasso + 1}` : null}
                        compassoSelecionado={selecao ? selecao.compasso + 1 : null}
                        marcacoes={marcacoes}
                        onMarcacao={(tipo, valor) => { if (selecao) aplicarEdicao((doc) => aplicarMarcacao(doc, selecao, tipo, valor)); }}
                        onRemoverMarcacao={(m) => aplicarEdicao((doc) => removerMarcacao(doc, m))}
                        onTranspor={(semitons) => {
                          if (!xmlOriginalRef.current && xml) xmlOriginalRef.current = xml;
                          aplicarEdicao((doc) => { transpor(doc, semitons, info.fifths); });
                          setTransposicaoTotal((t) => t + semitons);
                        }}
                        transposicaoTotal={transposicaoTotal}
                        onVoltarOriginal={() => {
                          const original = xmlOriginalRef.current;
                          if (!original || !xml) return;
                          setHistorico((h) => [...h.slice(-49), xml]);
                          setXml(original);
                          setSujo(true);
                          setTransposicaoTotal(0);
                          xmlOriginalRef.current = null;
                        }}
                        loopInicio={loopInicio}
                        loopFim={loopFim}
                        onLoop={(inicio, fim) => {
                          setLoopInicio(Math.min(Math.max(1, inicio), Math.max(1, totalCompassos)));
                          setLoopFim(Math.min(Math.max(1, fim), Math.max(1, totalCompassos)));
                        }}
                        loopAtivo={loopAtivo} onLoopAtivo={setLoopAtivo}
                        metronomo={metronomo} onMetronomo={setMetronomo}
                        contagem={contagemEntrada} onContagem={setContagemEntrada}
                        progressivo={progressivo} onProgressivo={setProgressivo}
                        bpmInicial={bpmEstudoInicial} onBpmInicial={setBpmEstudoInicial}
                        bpmAlvo={bpmAlvo} onBpmAlvo={setBpmAlvo}
                        incremento={incrementoBpm} onIncremento={setIncrementoBpm}
                        repeticoes={repeticoesEstudo}
                        bpmAtual={bpmAtualEstudo}
                        onIniciarLoop={() => {
                          setRepeticoesEstudo(0);
                          setBpmAtualEstudo(bpmEstudoInicial);
                          playerRef.current?.tocarDe(loopTempos.inicio, bpmEstudoInicial);
                        }}
                        onPararPlayer={() => playerRef.current?.parar()}
                        destaqueParte={destaqueParte} onDestaque={setDestaqueParte}
                        sessoes={diario.data?.sessoes ?? []}
                        trechos={diario.data?.trechos ?? []}
                        onRegistrarSessao={(minutos, bpm, nota) => registrarSessao.mutate({ minutos, bpm, nota })}
                        onExcluirSessao={(id) => excluirSessao.mutate(id)}
                        onMarcarTrecho={(nota) => marcarTrecho.mutate(nota)}
                        onExcluirTrecho={(id) => excluirTrecho.mutate(id)}
                        onUsarTrecho={(inicio, fim) => { setLoopInicio(inicio); setLoopFim(fim); setLoopAtivo(true); }}
                        salvandoDiario={registrarSessao.isPending || marcarTrecho.isPending}
                      />
                    </div>
                    <div className="order-1 min-w-0 xl:order-2 xl:sticky xl:top-4">
                      <div
                        ref={folhaRef}
                        onClick={clicarNaFolha}
                        tabIndex={0}
                        className="folha overflow-hidden rounded-[var(--radius)] shadow-lg ring-1 ring-[var(--border)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
                        aria-label="Partitura em estudo. Toque numa nota para selecionar; o marcador mostra a nota que o player está tocando."
                      >
                        {desenho?.paginas.map((paginaSvg, i) => (
                          <div key={i} dangerouslySetInnerHTML={{ __html: paginaSvg }} />
                        ))}
                        {!desenho && (
                          <p className="px-4 py-16 text-center text-sm text-neutral-600">
                            {erroDesenho ? `Não consegui desenhar a folha (${erroDesenho}).` : "Desenhando a partitura…"}
                          </p>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button type="button" onClick={() => setEscala((e) => Math.max(28, e - 6))} className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"><ZoomOut size={16} aria-hidden /> Diminuir</button>
                        <button type="button" onClick={() => setEscala((e) => Math.min(66, e + 6))} className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"><ZoomIn size={16} aria-hidden /> Aumentar</button>
                        <button type="button" onClick={() => irPara("editar")} className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm"><PencilLine size={16} aria-hidden /> Voltar à partitura</button>
                        <button type="button" onClick={() => void imprimirPdf()} disabled={gerandoPdf} className="inline-flex items-center gap-1 rounded-xl border border-[var(--accent)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-40">{gerandoPdf ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Printer size={16} aria-hidden />} {gerandoPdf ? "Gerando PDF…" : "Imprimir / PDF"}</button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {/* ============ PÁGINA: CÓDIGO E GITHUB ============ */}
          {pagina === "codigo" && (
            <section key="codigo" className="entrada-pagina mx-auto max-w-3xl">
              <h1 className="hidden font-serif text-3xl font-bold lg:block">
                Código e GitHub
              </h1>

              <div className="mt-5 flex items-start gap-3 rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
                  <Lock size={20} aria-hidden />
                </span>
                <div className="min-w-0">
                  <h2 className="font-serif text-lg font-bold">
                    Repositório privado aguardando a sua liberação
                  </h2>
                  <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">
                    O código já está pronto para subir; falta só o passo que
                    apenas você pode fazer na sua conta do GitHub.{" "}
                    {passosGithubFeitos === 3
                      ? "Checklist completo: é só avisar o Parça."
                      : `${passosGithubFeitos} de 3 passos feitos neste aparelho.`}
                  </p>
                </div>
              </div>

              <ol className="mt-5 flex flex-col gap-3">
                {passosParaGithub.map((passo, indice) => {
                  const feito = passosGithub[indice] ?? false;
                  return (
                    <li
                      key={passo.titulo}
                      className="rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]"
                    >
                      <div className="flex items-start gap-3">
                        <span
                          aria-hidden
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                            feito
                              ? "bg-[var(--ok)] text-white"
                              : "bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-[var(--accent-strong)]"
                          }`}
                        >
                          {feito ? <Check size={16} /> : indice + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="font-semibold">{passo.titulo}</h3>
                          <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">
                            {passo.texto}
                          </p>
                          {passo.copiar && (
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <code className="max-w-full whitespace-pre-wrap break-words rounded-lg bg-[var(--surface-2)] px-2.5 py-1.5 font-mono text-xs ring-1 ring-[var(--border)]">
                                {passo.copiar.texto}
                              </code>
                              <button
                                type="button"
                                onClick={() =>
                                  void copiarTexto(
                                    passo.copiar?.rotulo ?? "",
                                    passo.copiar?.texto ?? "",
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-strong)]"
                              >
                                {copiado === passo.copiar.rotulo ? (
                                  <Check size={15} aria-hidden />
                                ) : (
                                  <Copy size={15} aria-hidden />
                                )}
                                {copiado === passo.copiar.rotulo
                                  ? "Copiado"
                                  : passo.copiar.rotulo}
                              </button>
                            </div>
                          )}
                          <label className="mt-3 flex cursor-pointer items-center gap-2.5 text-sm font-medium">
                            <input
                              type="checkbox"
                              aria-label={`Já fiz este passo: ${passo.titulo}`}
                              checked={feito}
                              onChange={() => alternarPassoGithub(indice)}
                              className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                            />
                            Já fiz este passo
                          </label>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
                  <h3 className="flex items-center gap-2 font-semibold">
                    <GitBranch
                      size={17}
                      aria-hidden
                      className="text-[var(--accent-strong)]"
                    />
                    O que vai subir
                  </h3>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-[var(--dim)]">
                    <li>O código do aplicativo: transcrição, edição, player e estudo.</li>
                    <li>O motor de leitura de partitura (homr) que lê foto e PDF.</li>
                    <li>As instruções para rodar o projeto na sua máquina.</li>
                  </ul>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
                    Só o código: suas fotos e transcrições ficam fora do
                    repositório.
                  </p>
                </div>
                <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]">
                  <h3 className="flex items-center gap-2 font-semibold">
                    <Download
                      size={17}
                      aria-hidden
                      className="text-[var(--accent-strong)]"
                    />
                    Depois, no VS Code
                  </h3>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-relaxed text-[var(--dim)]">
                    <li>Abra o VS Code e aperte Ctrl+Shift+P.</li>
                    <li>Escolha “Git: Clone”.</li>
                    <li>Cole o endereço do repositório transcricao-partitura.</li>
                    <li>Escolha a pasta e abra o projeto clonado.</li>
                  </ol>
                  <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
                    A cada mudança nova aqui, o código atualizado sobe para o
                    mesmo repositório e você puxa com um “Git: Pull”.
                  </p>
                </div>
              </div>
            </section>
          )}
        </main>
      </div>

      {/* player fixo: só no modo Tocar e na página Estudo — no modo
          Editar ele sai da frente e a folha fica só para editar */}
      {xml &&
        info &&
        reproducao &&
        (pagina === "estudo" ||
          (pagina === "editar" && modoPartitura === "tocar")) && (
        <div
          className={`fixed inset-x-0 bottom-safe-offset-20 z-30 px-3 transition-[left] duration-200 lg:bottom-5 lg:px-6 ${
            menuRecolhido ? "lg:left-20" : "lg:left-64"
          }`}
        >
          <div className="mx-auto w-full max-w-6xl">
            <Player
              ref={playerRef}
              eventos={reproducao.eventos}
              totalTempos={reproducao.totalTempos}
              batidas={reproducao.batidas}
              batidasAcento={reproducao.batidasAcento}
              compassosTocados={reproducao.compassosTocados}
              temRepeticoes={reproducao.temRepeticoes}
              respeitarRepeticoes={respeitarRepeticoes}
              onRespeitarRepeticoes={(valor) => {
                setRespeitarRepeticoes(valor);
                try {
                  localStorage.setItem(
                    "respeitar-repeticoes",
                    valor ? "sim" : "nao",
                  );
                } catch {
                  // sem armazenamento neste aparelho: vale nesta tela
                }
              }}
              bpmInicial={reproducao.bpm ?? 84}
              nomesVozes={info.nomesPartes}
              inicioSelecionada={inicioSelecionada}
              rolagemAutomatica={rolagemAutomatica}
              onRolagemAutomatica={(valor) => {
                setRolagemAutomatica(valor);
                localStorage.setItem(
                  "player-acompanhar",
                  valor ? "sim" : "nao",
                );
              }}
              onMarcador={aplicarMarcador}
              metronomo={metronomo}
              onMetronomo={
                pagina === "editar" ? setMetronomo : undefined
              }
              estudo={{
                loopAtivo: pagina === "estudo" && loopAtivo,
                loopInicio: loopTempos.inicio,
                loopFim: loopTempos.fim,
                metronomo,
                contagemEntrada: pagina === "estudo" && contagemEntrada,
                temposPorCompasso,
                progressivo: pagina === "estudo" && progressivo,
                bpmAlvo,
                incremento: incrementoBpm,
                destaqueParte: pagina === "estudo" ? destaqueParte : null,
                onRepeticao: (reps, bpm) => {
                  setRepeticoesEstudo(reps);
                  setBpmAtualEstudo(bpm);
                },
              }}
            />
          </div>
        </div>
      )}

      {/* painel do sinal selecionado (modo Editar): virar a arcada,
          mover de nota, trocar a dinâmica ou apagar só o sinal */}
      {pagina === "editar" &&
        modoPartitura === "editar" &&
        sinalSelecionado &&
        info && (
          <div
            role="region"
            aria-label={`Sinal selecionado: ${ROTULO_SINAL[sinalSelecionado.tipo]}`}
            className={`fixed inset-x-0 bottom-safe-offset-20 z-30 px-3 transition-[left] duration-200 lg:bottom-5 lg:px-6 ${
              menuRecolhido ? "lg:left-20" : "lg:left-64"
            }`}
          >
            <div className="mx-auto w-full max-w-6xl rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-3 shadow-2xl backdrop-blur">
              <div className="flex flex-wrap items-center gap-2">
                <p className="min-w-0 flex-1 text-sm">
                  <strong className="font-serif text-base">
                    {ROTULO_SINAL[sinalSelecionado.tipo]}
                    {sinalSelecionado.dinamica
                      ? ` ${sinalSelecionado.dinamica.valor}`
                      : ""}
                  </strong>{" "}
                  <span className="text-[var(--dim)]">
                    · {info.nomesPartes[sinalSelecionado.ref.parte] ??
                      `Voz ${sinalSelecionado.ref.parte + 1}`}{" "}
                    · compasso {sinalSelecionado.ref.compasso + 1}
                    {sinalSelecionado.refFim &&
                    sinalSelecionado.refFim.compasso !==
                      sinalSelecionado.ref.compasso
                      ? `–${sinalSelecionado.refFim.compasso + 1}`
                      : ""}
                  </span>
                </p>
                <button
                  type="button"
                  aria-label="Fechar o painel do sinal"
                  onClick={() => setSinalSelecionado(null)}
                  className="rounded-lg border border-[var(--border)] p-2"
                >
                  <X size={16} aria-hidden />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {(sinalSelecionado.tipo === "arcada-baixo" ||
                  sinalSelecionado.tipo === "arcada-cima") && (
                  <button
                    type="button"
                    onClick={() => virarArcadaSelecionada(sinalSelecionado)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow"
                  >
                    {sinalSelecionado.tipo === "arcada-baixo"
                      ? "∨ Virar para cima"
                      : "⊓ Virar para baixo"}
                  </button>
                )}
                {sinalSelecionado.regulador && (
                  <button
                    type="button"
                    onClick={inverterReguladorSelecionado}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow"
                  >
                    {sinalSelecionado.regulador.tipo === "crescendo"
                      ? "> Virar para diminuendo"
                      : "< Virar para crescendo"}
                  </button>
                )}
                {sinalSelecionado.dinamica && (
                  <>
                    <label
                      className="sr-only"
                      htmlFor="dinamica-selecionada"
                    >
                      Trocar a dinâmica selecionada
                    </label>
                    <select
                      id="dinamica-selecionada"
                      value={sinalSelecionado.dinamica.valor}
                      onChange={(e) =>
                        trocarDinamicaSelecionada(e.target.value)
                      }
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 font-serif italic"
                    >
                      {DINAMICAS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                      {!DINAMICAS.includes(sinalSelecionado.dinamica.valor) && (
                        <option value={sinalSelecionado.dinamica.valor}>
                          {sinalSelecionado.dinamica.valor}
                        </option>
                      )}
                    </select>
                  </>
                )}
                {SINAL_FERRAMENTA[sinalSelecionado.tipo] && (
                  <>
                    <button
                      type="button"
                      onClick={() => moverSinalSelecionado(-1)}
                      title="Mover o sinal para a nota anterior da mesma voz"
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-2.5 font-medium"
                    >
                      <ChevronLeft size={16} aria-hidden /> Nota anterior
                    </button>
                    <button
                      type="button"
                      onClick={() => moverSinalSelecionado(1)}
                      title="Mover o sinal para a nota seguinte da mesma voz"
                      className="inline-flex items-center gap-1 rounded-xl border border-[var(--border)] px-3 py-2.5 font-medium"
                    >
                      Nota seguinte <ChevronRight size={16} aria-hidden />
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={apagarSinalSelecionado}
                  title="Apaga só este sinal; a nota fica (Delete)"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--erro)] px-3 py-2.5 font-medium text-[var(--erro)]"
                >
                  <Trash2 size={16} aria-hidden /> Apagar sinal (Del)
                </button>
              </div>
            </div>
          </div>
        )}

      {/* navegação inferior (celular) */}
      <nav
        aria-label="Páginas"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/95 pb-safe backdrop-blur lg:hidden"
      >
        <div className="grid grid-cols-7">
          {itensNav.map(({ destino, rotulo, Icone, selo, girando }) => {
            const ativa = pagina === destino || (destino === "colecoes" && pagina === "colecao");
            return (
              <button
                key={destino}
                type="button"
                onClick={() => irPara(destino)}
                aria-current={ativa ? "page" : undefined}
                className={`relative flex flex-col items-center gap-0.5 px-0.5 py-2.5 text-[10px] font-medium ${
                  ativa ? "text-[var(--accent-strong)]" : "text-[var(--dim)]"
                }`}
              >
                {ativa && (
                  <span className="absolute inset-x-8 top-0 h-0.5 rounded-full bg-[var(--accent)]" />
                )}
                <span className="relative">
                  <Icone size={22} aria-hidden />
                  {girando && (
                    <Loader2
                      size={12}
                      aria-hidden
                      className="absolute -right-2.5 -top-1.5 animate-spin"
                    />
                  )}
                  {selo && !girando && (
                    <span className="absolute -right-3 -top-1.5 rounded-full bg-[var(--accent)] px-1.5 py-px text-[10px] font-bold text-[var(--on-accent)]">
                      {selo}
                    </span>
                  )}
                </span>
                <span className="w-full truncate text-center">
                  {destino === "minhas"
                    ? "Minhas"
                    : destino === "transcrever"
                      ? "Foto/PDF"
                      : destino === "hinario"
                        ? "Hinário"
                        : rotulo}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
