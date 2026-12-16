import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, bytesToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ImagePlus,
  Loader2,
  Music2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Undo2,
  Volume2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
  DINAMICAS,
  FIGURAS,
  adicionarDinamica,
  alternarPausa,
  analisar,
  editarArmadura,
  editarDinamica,
  editarFigura,
  editarGrau,
  editarOitava,
  editarSemitons,
  editarTitulo,
  excluirDinamica,
  gerarMidi,
  informacoes,
  midiDaNota,
  nomeArquivo,
  nomeNota,
  nomeTonalidade,
  serializar,
  somaCompasso,
  type NotaRef,
  type PartituraInfo,
} from "./musicxml";
import { chaveRef, desenhar, type Desenho } from "./verovio";
import { EXEMPLO_MUSICXML, EXEMPLO_TITULO } from "./assets/exemplo";
import exemploPng from "./assets/hino-1-exemplo.png";

const FIELDS = actionFields<typeof Actions>();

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
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function App() {
  const queryClient = useQueryClient();
  const [foto, setFoto] = useState<FotoPreparada | null>(null);
  const [exemploCarregado, setExemploCarregado] = useState(false);
  const [trabalhoId, setTrabalhoId] = useState<number | null>(() => {
    const guardado = Number(localStorage.getItem("trabalho-transcricao"));
    return guardado > 0 ? guardado : null;
  });
  const [partituraId, setPartituraId] = useState<number | null>(null);
  const [titulo, setTitulo] = useState("");
  const [xml, setXml] = useState<string | null>(null);
  const [origem, setOrigem] = useState<"foto" | "exemplo" | null>(null);
  const [selecao, setSelecao] = useState<NotaRef | null>(null);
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
  const folhaRef = useRef<HTMLDivElement>(null);
  const xmlRef = useRef<string | null>(null);
  xmlRef.current = xml;

  const lista = useQuery({
    queryKey: ["partituras"],
    queryFn: () => api.listarPartituras({}),
  });

  const info: PartituraInfo | null = useMemo(() => {
    if (!xml) return null;
    try {
      return informacoes(analisar(xml));
    } catch {
      return null;
    }
  }, [xml]);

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

  function abrirPartitura(dados: {
    id: number;
    titulo: string;
    musicxml: string;
    origem: "foto" | "exemplo";
    updatedAt: string;
  }) {
    setPartituraId(dados.id);
    setTitulo(dados.titulo);
    setXml(dados.musicxml);
    setOrigem(dados.origem);
    setHistorico([]);
    setSujo(false);
    setSalvoEm(dados.updatedAt);
    setErro(null);
    try {
      const inf = informacoes(analisar(dados.musicxml));
      setSelecao(inf.notas[0]?.ref ?? null);
    } catch {
      setSelecao(null);
    }
  }

  const transcrever = useMutation({
    mutationFn: (f: FotoPreparada) =>
      api.iniciarTranscricao({ imagemBase64: f.base64, extensao: f.extensao }),
    onSuccess: (dados) => {
      setTrabalhoId(dados.trabalhoId);
      localStorage.setItem("trabalho-transcricao", String(dados.trabalhoId));
      setErro(null);
      setAviso(
        "Foto recebida. A inteligência está lendo a partitura em segundo plano — pode levar de 1 a 2 minutos. Você pode continuar nesta tela; o resultado abre sozinho.",
      );
    },
    onError: (e) => setErro(e.message),
  });

  const statusTrabalho = useQuery({
    queryKey: ["status-transcricao", trabalhoId],
    queryFn: () => api.statusTranscricao({ trabalhoId: trabalhoId ?? 0 }),
    enabled: trabalhoId !== null,
    refetchInterval: 4000,
  });

  useEffect(() => {
    const dados = statusTrabalho.data;
    if (!dados || trabalhoId === null) return;
    if (dados.status === "pronta" && dados.partitura) {
      setTrabalhoId(null);
      localStorage.removeItem("trabalho-transcricao");
      abrirPartitura(dados.partitura);
      setAviso(
        "Transcrição pronta. Confira nota a nota contra a foto: o motor acerta a maioria, mas erra algumas.",
      );
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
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
      setFoto({
        base64: "",
        extensao: "png",
        preview: exemploPng,
        nome: "hino-1-exemplo.png (página do exemplo)",
      });
      abrirPartitura(dados);
      setAviso(
        dados.reaproveitado
          ? "Exemplo reaberto com as suas edições anteriores. A imagem é a página original."
          : "Exemplo carregado: transcrição já pronta do Hino 1 (4 vozes). Toque numa nota para editar.",
      );
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    },
    onError: (e) => setErro(e.message),
  });

  async function transcreverExemploDeVerdade() {
    try {
      const resposta = await fetch(exemploPng);
      const blob = await resposta.blob();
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

  const excluir = useMutation({
    mutationFn: (id: number) => api.excluirPartitura({ id }),
    onSuccess: (_dados, id) => {
      setConfirmarExcluir(null);
      if (id === partituraId) {
        setPartituraId(null);
        setXml(null);
        setSelecao(null);
        setDesenho(null);
      }
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    },
    onError: (e) => setErro(e.message),
  });

  const salvar = useMutation({
    mutationFn: (args: { id: number; titulo: string; musicxml: string }) =>
      api.salvarPartitura(args),
    onSuccess: (dados, args) => {
      setSalvoEm(dados.updatedAt);
      if (xmlRef.current === args.musicxml) setSujo(false);
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    },
    onError: (e) => setErro(`Não consegui salvar: ${e.message}`),
  });

  const transcrevendo = transcrever.isPending || trabalhoId !== null;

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
      desenhar(xml, info.notas, escala)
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

  // destaca a nota selecionada na folha
  useEffect(() => {
    const folha = folhaRef.current;
    if (!folha) return;
    folha
      .querySelectorAll("g.nota-selecionada")
      .forEach((g) => g.classList.remove("nota-selecionada"));
    if (desenho && selecao) {
      const id = desenho.mapaDestaque.get(chaveRef(selecao));
      if (id) {
        folha
          .querySelector(`g[id="${CSS.escape(id)}"]`)
          ?.classList.add("nota-selecionada");
      }
    }
  }, [desenho, selecao]);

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

  function aplicarEdicao(mutator: (doc: Document) => void) {
    if (!xml) return;
    const doc = analisar(xml);
    mutator(doc);
    const novo = serializar(doc);
    setHistorico((h) => [...h.slice(-49), xml]);
    setXml(novo);
    setSujo(true);
  }

  function desfazer() {
    const anterior = historico[historico.length - 1];
    if (!anterior) return;
    setHistorico((h) => h.slice(0, -1));
    setXml(anterior);
    setSujo(true);
  }

  async function aoEscolherFoto(evento: ChangeEvent<HTMLInputElement>) {
    const arquivo = evento.target.files?.[0];
    evento.target.value = "";
    if (!arquivo) return;
    setErro(null);
    try {
      const preparada = await prepararFoto(arquivo);
      setFoto(preparada);
      setExemploCarregado(false);
      setAviso(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui abrir a foto.");
    }
  }

  function clicarNaFolha(evento: React.MouseEvent<HTMLDivElement>) {
    if (!desenho?.cliqueConfiavel) return;
    const alvo = (evento.target as Element).closest("g.note, g.rest");
    const id = alvo?.getAttribute("id");
    if (!id) return;
    const ref = desenho.mapaClique.get(id);
    if (ref) setSelecao(ref);
  }

  function navegar(delta: number) {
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
    if (proximo) setSelecao(proximo.ref);
  }

  function ouvirNota() {
    if (!notaSelecionada || notaSelecionada.pausa) return;
    const midi = midiDaNota(
      notaSelecionada.passo,
      notaSelecionada.alteracao,
      notaSelecionada.oitava,
    );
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
    ganho.gain.setValueAtTime(0.0001, ctx.currentTime);
    ganho.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.03);
    ganho.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.9);
    osc.connect(ganho).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.95);
    osc.onended = () => void ctx.close();
  }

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
      gerarMidi(analisar(conteudo)) as BlobPart,
      "audio/midi",
      nomeArquivo(titulo, "mid"),
    );
  }

  function novaTranscricao() {
    setPartituraId(null);
    setXml(null);
    setTitulo("");
    setOrigem(null);
    setSelecao(null);
    setDesenho(null);
    setFoto(null);
    setExemploCarregado(false);
    setHistorico([]);
    setSujo(false);
    setAviso(null);
    setErro(null);
  }

  const etapa = xml ? 3 : transcrevendo ? 2 : 1;
  const soma =
    info && notaSelecionada
      ? somaCompasso(info, selecao?.parte ?? 0, selecao?.compasso ?? 0)
      : null;
  const compassoNaoFecha =
    soma && soma.esperado !== null && Math.abs(soma.soma - soma.esperado) > 0.01;

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto w-full max-w-6xl px-4 pb-10">
        {/* etapas */}
        <ol className="flex flex-wrap gap-2 pt-4" aria-label="Etapas">
          {["1 · Foto da partitura", "2 · Transcrição", "3 · Edição e exportação"].map(
            (rotulo, i) => (
              <li
                key={rotulo}
                aria-current={etapa === i + 1 ? "step" : undefined}
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  etapa === i + 1
                    ? "bg-[var(--accent)] text-[var(--on-accent)]"
                    : "bg-[var(--surface)] text-[var(--dim)]"
                }`}
              >
                {rotulo}
              </li>
            ),
          )}
          <li className="ml-auto hidden items-center text-sm text-[var(--dim)] sm:flex">
            Protótipo · fase 1
          </li>
        </ol>

        {erro && (
          <div
            role="alert"
            className="mt-4 rounded-[var(--radius)] border border-[var(--erro)] bg-[var(--surface)] px-4 py-3 text-sm"
          >
            <strong className="text-[var(--erro)]">Algo deu errado: </strong>
            {erro}
          </div>
        )}
        {aviso && !erro && (
          <div
            role="status"
            className="mt-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm"
          >
            {aviso}
          </div>
        )}

        {/* envio + exemplo */}
        <section className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
            <h2 className="font-serif text-xl">Foto da partitura</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              Envie uma foto ou imagem da página impressa. A foto é usada só
              para transcrever e é apagada ao final.
            </p>
            {foto ? (
              <figure className="mt-3">
                <img
                  src={foto.preview}
                  alt={`Imagem enviada: ${foto.nome}`}
                  className="max-h-80 w-full rounded-lg object-contain bg-white"
                />
                <figcaption className="mt-1 truncate text-xs text-[var(--dim)]">
                  {foto.nome}
                </figcaption>
              </figure>
            ) : (
              <label className="mt-3 flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-[var(--border)] px-4 py-10 text-center hover:border-[var(--accent)]">
                <ImagePlus size={36} aria-hidden className="text-[var(--accent)]" />
                <span className="font-medium">Escolher foto da partitura</span>
                <span className="text-sm text-[var(--dim)]">
                  Toque para fotografar ou escolher da galeria
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  aria-label="Escolher foto da partitura"
                  onChange={(e) => void aoEscolherFoto(e)}
                />
              </label>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!foto?.base64 || transcrevendo}
                onClick={() => foto && transcrever.mutate(foto)}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-[var(--on-accent)] disabled:opacity-40"
              >
                {transcrevendo ? (
                  <Loader2 size={18} className="animate-spin" aria-hidden />
                ) : (
                  <Music2 size={18} aria-hidden />
                )}
                {transcrevendo ? "Transcrevendo…" : "Transcrever"}
              </button>
              {foto && (
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 font-medium">
                  Trocar foto
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    aria-label="Trocar foto da partitura"
                    onChange={(e) => void aoEscolherFoto(e)}
                  />
                </label>
              )}
            </div>
            {transcrevendo && (
              <p role="status" className="pulsando mt-3 text-sm">
                A inteligência está lendo a partitura — pode levar de 1 a 2
                minutos por página. Não feche esta tela. ({segundos}s)
              </p>
            )}
          </div>

          <div className="flex flex-col gap-4">
            <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
              <h2 className="font-serif text-xl">Sem foto agora?</h2>
              <p className="mt-1 text-sm text-[var(--dim)]">
                Use o exemplo: a página do Hino 1 a 4 vozes, com a transcrição
                já pronta, para testar a edição na hora.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={carregarExemplo.isPending || transcrevendo}
                  onClick={() => carregarExemplo.mutate()}
                  className="inline-flex items-center gap-2 rounded-lg border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-strong)] disabled:opacity-40"
                >
                  <Play size={18} aria-hidden />
                  Usar exemplo (transcrição pronta)
                </button>
                {exemploCarregado && (
                  <button
                    type="button"
                    disabled={transcrevendo}
                    onClick={() => void transcreverExemploDeVerdade()}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-4 py-2 font-medium disabled:opacity-40"
                  >
                    <RefreshCw size={18} aria-hidden />
                    Transcrever a imagem do exemplo de verdade
                  </button>
                )}
              </div>
              {exemploCarregado && (
                <p className="mt-2 text-xs text-[var(--dim)]">
                  O segundo botão roda o motor na imagem do exemplo (1 a 2
                  minutos) e cria uma transcrição nova, sem apagar a atual.
                </p>
              )}
            </div>

            <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface-2)] p-4 text-sm">
              <p className="flex items-start gap-2">
                <AlertTriangle
                  size={18}
                  aria-hidden
                  className="mt-0.5 shrink-0 text-[var(--accent-strong)]"
                />
                <span>
                  Funciona melhor com <strong>partitura impressa</strong> e foto
                  reta, bem iluminada, só da página. Partitura manuscrita é
                  fase futura. A leitura acerta a maioria das notas, mas erra
                  algumas — <strong>confira a transcrição</strong> e corrija
                  clicando nas notas.
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* salvas */}
        {lista.data && lista.data.partituras.length > 0 && (
          <section className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-4">
            <h2 className="font-serif text-xl">Minhas transcrições</h2>
            <ul className="mt-2 divide-y divide-[var(--border)]">
              {lista.data.partituras.map((p) => (
                <li key={p.id} className="flex items-center gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{p.titulo}</p>
                    <p className="text-xs text-[var(--dim)]">
                      {p.origem === "exemplo" ? "Exemplo" : "Foto"} ·{" "}
                      {formatarData(p.updatedAt)}
                      {p.id === partituraId ? " · aberta agora" : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => abrirSalva.mutate(p.id)}
                    className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm font-medium"
                  >
                    Abrir
                  </button>
                  {confirmarExcluir === p.id ? (
                    <button
                      type="button"
                      onClick={() => excluir.mutate(p.id)}
                      className="rounded-lg bg-[var(--erro)] px-3 py-1.5 text-sm font-medium text-white"
                    >
                      Excluir mesmo?
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Excluir ${p.titulo}`}
                      onClick={() => setConfirmarExcluir(p.id)}
                      className="rounded-lg border border-[var(--border)] px-2.5 py-1.5"
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* partitura + edição */}
        {xml && info && (
          <section className="mt-6">
            <div className="flex flex-wrap items-center gap-2">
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
                }}
                className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-serif text-lg"
              />
              <span role="status" className="text-xs text-[var(--dim)]">
                {salvar.isPending
                  ? "Salvando…"
                  : sujo
                    ? "Alterações não salvas"
                    : salvoEm
                      ? `Salvo ${formatarData(salvoEm)}`
                      : ""}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={exportarMusicXml}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-[var(--on-accent)]"
              >
                <Download size={18} aria-hidden /> Exportar MusicXML
              </button>
              <button
                type="button"
                onClick={exportarMidi}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-strong)]"
              >
                <Download size={18} aria-hidden /> Exportar MIDI
              </button>
              <button
                type="button"
                onClick={desfazer}
                disabled={historico.length === 0}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border)] px-3 py-2 font-medium disabled:opacity-40"
              >
                <Undo2 size={18} aria-hidden /> Desfazer
              </button>
              <div className="ml-auto flex gap-2">
                <button
                  type="button"
                  aria-label="Diminuir a partitura"
                  onClick={() => setEscala((e) => Math.max(28, e - 6))}
                  className="rounded-lg border border-[var(--border)] px-2.5 py-2"
                >
                  <ZoomOut size={18} aria-hidden />
                </button>
                <button
                  type="button"
                  aria-label="Aumentar a partitura"
                  onClick={() => setEscala((e) => Math.min(66, e + 6))}
                  className="rounded-lg border border-[var(--border)] px-2.5 py-2"
                >
                  <ZoomIn size={18} aria-hidden />
                </button>
                <button
                  type="button"
                  onClick={novaTranscricao}
                  className="rounded-lg border border-[var(--border)] px-3 py-2 font-medium"
                >
                  Nova transcrição
                </button>
              </div>
            </div>
            <p className="mt-2 text-xs text-[var(--dim)]">
              {info.nomesPartes.length}{" "}
              {info.nomesPartes.length === 1 ? "voz" : "vozes"} ·{" "}
              {Math.max(...info.compassosPorParte, 0)} compassos ·{" "}
              {info.notas.length} notas e pausas ·{" "}
              {nomeTonalidade(info.fifths)}
              {origem === "exemplo" ? " · exemplo" : ""}
            </p>

            <div
              ref={folhaRef}
              onClick={clicarNaFolha}
              className="folha mt-3 overflow-hidden rounded-[var(--radius)] shadow-lg"
              aria-label="Partitura transcrita. Toque numa nota para editar."
            >
              {desenho?.paginas.map((pagina, i) => (
                <div
                  key={i}
                  dangerouslySetInnerHTML={{ __html: pagina }}
                />
              ))}
              {!desenho && (
                <p className="px-4 py-16 text-center text-sm text-neutral-600">
                  {erroDesenho
                    ? `Não consegui desenhar a folha (${erroDesenho}). A edição pelos botões abaixo continua funcionando.`
                    : "Desenhando a partitura…"}
                </p>
              )}
            </div>
            {desenhando && desenho && (
              <p role="status" className="mt-1 text-xs text-[var(--dim)]">
                Redesenhando…
              </p>
            )}
            {desenho && !desenho.cliqueConfiavel && (
              <p className="mt-2 text-sm">
                Nesta partitura o clique direto na nota não pôde ser conferido
                com segurança; use os botões Anterior/Próxima no painel de
                edição para selecionar cada nota.
              </p>
            )}

            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              {/* painel da nota */}
              <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
                <h3 className="font-serif text-lg">Editar nota</h3>
                {notaSelecionada && selecao ? (
                  <>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        aria-label="Nota anterior"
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
                          {FIGURAS.find((f) => f.valor === notaSelecionada.figura)
                            ?.nome ?? notaSelecionada.figura}
                          {notaSelecionada.pontos > 0
                            ? ` com ${notaSelecionada.pontos} ponto${notaSelecionada.pontos > 1 ? "s" : ""}`
                            : ""}
                        </p>
                      </div>
                      <button
                        type="button"
                        aria-label="Próxima nota"
                        onClick={() => navegar(1)}
                        className="rounded-lg border border-[var(--border)] px-2 py-2"
                      >
                        <ChevronRight size={18} aria-hidden />
                      </button>
                    </div>

                    {!notaSelecionada.pausa && (
                      <div className="mt-4">
                        <p className="text-sm font-medium">Altura</p>
                        <div className="mt-1 flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="rounded-lg border border-[var(--border)] px-3 py-2"
                            onClick={() =>
                              aplicarEdicao((doc) =>
                                editarSemitons(doc, selecao, -1, notaSelecionada, info.fifths),
                              )
                            }
                          >
                            − semitom
                          </button>
                          <button
                            type="button"
                            className="rounded-lg border border-[var(--border)] px-3 py-2"
                            onClick={() =>
                              aplicarEdicao((doc) =>
                                editarSemitons(doc, selecao, 1, notaSelecionada, info.fifths),
                              )
                            }
                          >
                            + semitom
                          </button>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2"
                            onClick={() =>
                              aplicarEdicao((doc) =>
                                editarGrau(doc, selecao, -1, notaSelecionada, info.fifths),
                              )
                            }
                          >
                            <ArrowDown size={16} aria-hidden /> grau
                          </button>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2"
                            onClick={() =>
                              aplicarEdicao((doc) =>
                                editarGrau(doc, selecao, 1, notaSelecionada, info.fifths),
                              )
                            }
                          >
                            <ArrowUp size={16} aria-hidden /> grau
                          </button>
                          <button
                            type="button"
                            className="rounded-lg border border-[var(--border)] px-3 py-2"
                            onClick={() =>
                              aplicarEdicao((doc) =>
                                editarOitava(doc, selecao, -1, notaSelecionada, info.fifths),
                              )
                            }
                          >
                            − oitava
                          </button>
                          <button
                            type="button"
                            className="rounded-lg border border-[var(--border)] px-3 py-2"
                            onClick={() =>
                              aplicarEdicao((doc) =>
                                editarOitava(doc, selecao, 1, notaSelecionada, info.fifths),
                              )
                            }
                          >
                            + oitava
                          </button>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-2"
                            onClick={ouvirNota}
                          >
                            <Volume2 size={16} aria-hidden /> Ouvir
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="mt-4">
                      <p className="text-sm font-medium">Figura</p>
                      <div className="mt-1 flex flex-wrap gap-2">
                        {FIGURAS.map((f) => (
                          <button
                            key={f.valor}
                            type="button"
                            aria-pressed={notaSelecionada.figura === f.valor}
                            className={`rounded-lg px-3 py-2 ${
                              notaSelecionada.figura === f.valor
                                ? "bg-[var(--accent)] font-medium text-[var(--on-accent)]"
                                : "border border-[var(--border)]"
                            }`}
                            onClick={() =>
                              aplicarEdicao((doc) =>
                                editarFigura(
                                  doc,
                                  selecao,
                                  f.valor,
                                  notaSelecionada.pontos,
                                  notaSelecionada,
                                ),
                              )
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
                          onClick={() =>
                            aplicarEdicao((doc) =>
                              editarFigura(
                                doc,
                                selecao,
                                notaSelecionada.figura,
                                (notaSelecionada.pontos + 1) % 3,
                                notaSelecionada,
                              ),
                            )
                          }
                        >
                          Ponto{notaSelecionada.pontos > 1 ? "s (2)" : ""}
                        </button>
                      </div>
                      {compassoNaoFecha && soma && (
                        <p role="status" className="mt-2 text-sm text-[var(--erro)]">
                          Atenção: este compasso soma{" "}
                          {soma.soma.toLocaleString("pt-BR")} tempos e a
                          fórmula pede{" "}
                          {soma.esperado?.toLocaleString("pt-BR")}. Ajuste as
                          figuras para fechar o compasso.
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      className="mt-4 rounded-lg border border-[var(--border)] px-3 py-2"
                      onClick={() =>
                        aplicarEdicao((doc) =>
                          alternarPausa(doc, selecao, notaSelecionada, info.fifths),
                        )
                      }
                    >
                      {notaSelecionada.pausa
                        ? "Transformar em nota (Dó 4)"
                        : "Transformar em pausa"}
                    </button>
                  </>
                ) : (
                  <p className="mt-2 text-sm text-[var(--dim)]">
                    Toque numa nota da folha para selecionar e corrigir altura
                    e figura aqui.
                  </p>
                )}
              </div>

              {/* tonalidade + dinâmicas */}
              <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4">
                <h3 className="font-serif text-lg">Tonalidade e dinâmicas</h3>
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
                <p className="mt-1 text-xs text-[var(--dim)]">
                  Muda a armadura desenhada; não transpõe as notas (transposição
                  é fase 2).
                </p>

                <p className="mt-4 text-sm font-medium">
                  Dinâmicas da partitura ({info.dinamicas.length})
                </p>
                {info.dinamicas.length === 0 ? (
                  <p className="mt-1 text-sm text-[var(--dim)]">
                    Nenhuma dinâmica reconhecida. Adicione abaixo, na nota
                    selecionada.
                  </p>
                ) : (
                  <ul className="mt-1 max-h-56 divide-y divide-[var(--border)] overflow-y-auto">
                    {info.dinamicas.map((din, i) => (
                      <li
                        key={`${din.parte}-${din.compasso}-${din.direcao}-${i}`}
                        className="flex items-center gap-2 py-1.5"
                      >
                        <span className="flex-1 text-sm">
                          {info.nomesPartes[din.parte] ?? `Voz ${din.parte + 1}`}{" "}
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
                            aplicarEdicao((doc) => excluirDinamica(doc, din))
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
                    <Plus size={16} aria-hidden /> Adicionar na nota selecionada
                  </button>
                </div>
              </div>
            </div>

            <p className="mt-4 flex items-start gap-2 text-xs text-[var(--dim)]">
              <Check size={14} aria-hidden className="mt-0.5 shrink-0" />
              <span>
                As edições salvam sozinhas nesta tela e valem para os arquivos
                exportados. O MusicXML abre no MuseScore, Finale e Sibelius; o
                MIDI toca em qualquer tocador. Limites da fase 1: uma página
                por vez, partitura impressa, sem transposição nem reprodução
                completa da partitura (só a nota selecionada).
              </span>
            </p>
          </section>
        )}

        {!xml && !transcrevendo && (
          <p className="mt-6 text-center text-sm text-[var(--dim)]">
            Envie a foto ou use o exemplo para ver a partitura editável aqui.
          </p>
        )}
      </main>
    </div>
  );
}
