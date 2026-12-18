import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
AlertTriangle,
BookOpen,
Check,
Database,
Download,
Layers,
Loader2,
PencilLine,
RefreshCw,
Save,
Search,
Trash2,
X,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { SeloEditado } from "./colecoes";
import { BotaoImprimir } from "./botao-imprimir";

const FIELDS = actionFields<typeof Actions>();

// Página da coleção permanente Hinário 5: 480 hinos + 6 coros com
// título, autor, BPM, tonalidade, ocasião e expressão. Abrir uma peça
// cria (ou reaproveita) a cópia editável da partitura principal
// dentro desta coleção, sem aparecer em Minhas transcrições; cópia
// diferente da principal ganha o selo ✎ Editado. A principal só muda
// pelo "Salvar na base" na partitura; variante nomeada é outra
// versão do hino, guardada junto a ele, e nunca vira a principal —
// a marca de incerteza é só da principal.

const POR_PAGINA = 60;

type Tipo = "todos" | "hinos" | "coros";

function rotuloNumero(numero: string): string {
  return numero.startsWith("C-") ? `Coro ${numero.slice(2)}` : numero;
}

function rotuloPeca(numero: string): string {
  return numero.startsWith("C-") ? `Coro ${numero.slice(2)}` : `Hino ${numero}`;
}

function formatarDataBase(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function campoCsv(valor: string | number | null): string {
  const texto = valor === null ? "" : String(valor);
  return /[",\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

export function PaginaHinario({
  onAbrir,
  abrindoNumero,
  onAbrirVariante,
  abrindoVarianteId,
  numeroDestacado,
  varianteDestacadaId,
  onAviso,
  onErro,
}: {
  onAbrir: (numero: string) => void;
  abrindoNumero: string | null;
  onAbrirVariante: (varianteId: number) => void;
  abrindoVarianteId: number | null;
  /** Peça de onde o usuário voltou (botão Voltar): destacada na
   * lista, com a página já aberta até ela e rolagem até o cartão.
   * Variante destacada marca o botão dela dentro do hino. */
  numeroDestacado?: string | null;
  varianteDestacadaId?: number | null;
  /** Avisos do botão Imprimir do cartão (PDF gerado / erro). */
  onAviso?: (mensagem: string) => void;
  onErro?: (mensagem: string) => void;
}) {
  // buscaDigitada é o que está no campo; busca é o termo já aplicado
  // na consulta. Número: 3+ dígitos aplica na hora, 1–2 dígitos só
  // após ~900ms sem digitar (dá tempo de completar o número).
  // Texto (título/autor): debounce normal de ~300ms. Enter aplica já.
  const [buscaDigitada, setBuscaDigitada] = useState("");
  const [busca, setBusca] = useState("");
  const [ocasiao, setOcasiao] = useState("");
  const [expressao, setExpressao] = useState("");
  const [tipo, setTipo] = useState<Tipo>("todos");
  const [somenteRevisao, setSomenteRevisao] = useState(false);
  // Voltando de uma peça: a lista já nasce aberta até o número dela
  // (coros ficam no fim), para o cartão destacado estar na tela.
  const [limite, setLimite] = useState(() => {
    if (!numeroDestacado) return POR_PAGINA;
    if (numeroDestacado.startsWith("C-")) return 540;
    const numero = Number(numeroDestacado);
    return Number.isFinite(numero)
      ? Math.max(POR_PAGINA, Math.ceil(numero / POR_PAGINA) * POR_PAGINA)
      : POR_PAGINA;
  });
  const secaoRef = useRef<HTMLElement>(null);
  const destaqueRoladoRef = useRef<string | null>(null);
  const timerBusca = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerBusca.current) clearTimeout(timerBusca.current);
    },
    [],
  );

  function aplicarBusca(valor: string) {
    if (timerBusca.current) {
      clearTimeout(timerBusca.current);
      timerBusca.current = null;
    }
    setBusca(valor.trim());
    setLimite(POR_PAGINA);
  }

  function aoDigitarBusca(valor: string) {
    setBuscaDigitada(valor);
    if (timerBusca.current) clearTimeout(timerBusca.current);
    const termo = valor.trim();
    if (termo === "" || /^\d{3,}$/.test(termo)) {
      aplicarBusca(valor);
      return;
    }
    const espera = /^\d{1,2}$/.test(termo) ? 900 : 300;
    timerBusca.current = setTimeout(() => aplicarBusca(valor), espera);
  }

  const aguardandoNumero =
    /^\d{1,2}$/.test(buscaDigitada.trim()) &&
    buscaDigitada.trim() !== busca;

  const [importando, setImportando] = useState(false);
  const lista = useQuery({
    queryKey: ["hinario", busca, ocasiao, expressao, tipo, somenteRevisao, limite],
    queryFn: () =>
      api.listarHinario({
        busca,
        ocasiao,
        expressao,
        tipo,
        somenteRevisao,
        limite,
        deslocamento: 0,
      }),
    // durante a importação/atualização da base, acompanha até as
    // marcas de revisão aparecerem (58 peças) ou a biblioteca fechar
    refetchInterval: importando ? 8000 : false,
  });

  const importar = useMutation({
    mutationFn: () => api.solicitarImportacaoHinario({}),
    onSuccess: () => setImportando(true),
  });

  // Voltou de uma peça: rola até o cartão destacado uma vez.
  useEffect(() => {
    if (!numeroDestacado || !lista.data) return;
    if (destaqueRoladoRef.current === numeroDestacado) return;
    const elemento = secaoRef.current?.querySelector(
      `[data-hino-numero="${numeroDestacado}"]`,
    );
    if (!elemento) return;
    destaqueRoladoRef.current = numeroDestacado;
    elemento.scrollIntoView({ block: "center" });
  }, [numeroDestacado, lista.data]);

  useEffect(() => {
    if (!importando) return;
    if ((lista.data?.totalRevisao ?? 0) >= 58) {
      setImportando(false);
      return;
    }
    const limite = setTimeout(() => setImportando(false), 10 * 60 * 1000);
    return () => clearTimeout(limite);
  }, [importando, lista.data?.totalRevisao]);

  const exportarIndice = useMutation({
    mutationFn: () =>
      api.listarHinario({
        busca: "",
        ocasiao: "",
        expressao: "",
        tipo: "todos",
        limite: 600,
        deslocamento: 0,
      }),
    onSuccess: (dados) => {
      const linhas = [
        "numero,titulo,compositor,bpm_faixa,bpm,tonalidade,ocasiao,expressao,compassos",
        ...dados.itens.map((i) =>
          [
            i.numero,
            i.titulo,
            i.compositor,
            i.bpmFaixa,
            i.bpm,
            i.tonalidade,
            i.ocasiao,
            i.expressao,
            i.compassos,
          ]
            .map(campoCsv)
            .join(","),
        ),
      ];
      const blob = new Blob(["﻿" + linhas.join("\n")], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hinario-5-indice.csv";
      a.click();
      URL.revokeObjectURL(url);
    },
  });

  const [exportandoBase, setExportandoBase] = useState(false);
  const [erroBase, setErroBase] = useState<string | null>(null);
  async function exportarBase() {
    setExportandoBase(true);
    setErroBase(null);
    try {
      const pecas: unknown[] = [];
      let total = Number.POSITIVE_INFINITY;
      for (let deslocamento = 0; pecas.length < total; deslocamento += 40) {
        const lote = await api.exportarBaseHinario({
          deslocamento,
          limite: 40,
        });
        total = lote.total;
        pecas.push(...lote.pecas);
        if (lote.pecas.length === 0) break;
      }
      const base = {
        descricao:
          "Base do Hinário 5 corrigida nota a nota pelo Hinário Nº 5 de Cordas impresso (486 peças, 4 vozes com tenor dobrado no violoncelo, arcadas, arcos/ligaduras por voz, vírgulas, rótulos e barras; sem dinâmica inventada e sem letras). Cada peça traz metadados, a partitura principal com marca de revisão e data de atualização da base, o MusicXML completo e as variantes nomeadas com o MusicXML delas — banco de dados reutilizável para próximos projetos.",
        fonte: "Hinário Nº 5 de Cordas impresso, leitura nota a nota de 2026-12-16/17",
        total: pecas.length,
        pecas,
      };
      const blob = new Blob([JSON.stringify(base, null, 1)], {
        type: "application/json;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hinario-5-base.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErroBase(
        e instanceof Error ? e.message : "Não consegui exportar a base agora.",
      );
    } finally {
      setExportandoBase(false);
    }
  }

  const dados = lista.data;
  const filtrando =
    buscaDigitada !== "" ||
    busca !== "" ||
    ocasiao !== "" ||
    expressao !== "" ||
    tipo !== "todos" ||
    somenteRevisao;

  function limparFiltros() {
    if (timerBusca.current) {
      clearTimeout(timerBusca.current);
      timerBusca.current = null;
    }
    setBuscaDigitada("");
    setBusca("");
    setOcasiao("");
    setExpressao("");
    setTipo("todos");
    setSomenteRevisao(false);
    setLimite(POR_PAGINA);
  }

  return (
    <section key="hinario" ref={secaoRef} className="entrada-pagina">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="hidden font-serif text-3xl font-bold lg:block">
            Hinário 5
          </h1>
          <p className="mt-1 text-sm text-[var(--dim)]">{dados ? `${dados.totalBiblioteca} peças` : "480 hinos e 6 coros"}</p>
        </div>
        {dados && dados.totalBiblioteca > 0 && (
          <button
            type="button"
            onClick={() => exportarIndice.mutate()}
            disabled={exportarIndice.isPending}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
          >
            {exportarIndice.isPending ? (
              <Loader2 size={16} className="animate-spin" aria-hidden />
            ) : (
              <Download size={16} aria-hidden />
            )}
            Baixar índice (CSV)
          </button>
        )}
        {dados && dados.totalBiblioteca > 0 && (
          <button
            type="button"
            onClick={() => void exportarBase()}
            disabled={exportandoBase}
            title="Baixa a base inteira (metadados + MusicXML das 486 peças) em JSON, para usar como banco de dados em próximos projetos"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-strong)] disabled:opacity-40"
          >
            {exportandoBase ? (
              <Loader2 size={16} className="animate-spin" aria-hidden />
            ) : (
              <Database size={16} aria-hidden />
            )}
            Baixar base (JSON + MusicXML)
          </button>
        )}
        {dados && dados.totalBiblioteca >= 486 && (
          <button
            type="button"
            onClick={() => importar.mutate()}
            disabled={importar.isPending || importando}
            title="Reimporta a base corrigida pelo Cordas impresso; cópias sem edição acompanham, cópias editadas são preservadas"
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-4 py-2.5 font-medium disabled:opacity-40"
          >
            <RefreshCw size={16} aria-hidden />
            {importando ? "Atualizando base…" : "Atualizar base corrigida"}
          </button>
        )}
      </div>
      {dados && dados.totalBiblioteca > 0 && dados.totalBiblioteca < 486 && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[var(--radius)] bg-[var(--surface)] px-4 py-3 text-sm shadow-sm ring-1 ring-[var(--border)]">
          <Loader2 size={16} className="animate-spin text-[var(--accent)]" aria-hidden />
          <span className="flex-1">
            Biblioteca incompleta: {dados.totalBiblioteca} de 486 peças
            importadas.
            {importando
              ? " A importação está em andamento e esta página atualiza sozinha."
              : " Toque para completar a importação."}
          </span>
          {!importando && (
            <button
              type="button"
              onClick={() => importar.mutate()}
              disabled={importar.isPending}
              className="rounded-xl bg-[var(--accent)] px-3.5 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-40"
            >
              Completar importação
            </button>
          )}
        </div>
      )}
      {erroBase && (
        <p role="alert" className="mt-3 text-sm text-[var(--erro)]">
          Não consegui exportar a base agora: {erroBase}
        </p>
      )}
      {exportarIndice.isError && (
        <p role="alert" className="mt-3 text-sm text-[var(--erro)]">
          Não consegui gerar o índice agora: {exportarIndice.error.message}
        </p>
      )}

      {lista.isPending ? (
        <p role="status" className="mt-8 flex items-center gap-2 text-[var(--dim)]">
          <Loader2 size={18} className="animate-spin" aria-hidden />
          Carregando a biblioteca do Hinário 5…
        </p>
      ) : lista.isError ? (
        <div className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]">
          <p className="text-sm">Não consegui carregar a biblioteca agora.</p>
          <button
            type="button"
            onClick={() => void lista.refetch()}
            className="mt-3 inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-strong)]"
          >
            <RefreshCw size={16} aria-hidden />
            Tentar de novo
          </button>
        </div>
      ) : dados && dados.totalBiblioteca === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-[var(--radius)] bg-[var(--surface)] px-6 py-14 text-center shadow-sm ring-1 ring-[var(--border)]">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
            <BookOpen size={30} aria-hidden />
          </span>
          <h2 className="mt-4 font-serif text-xl">Biblioteca ainda vazia</h2>
          <p className="mt-1 max-w-sm text-sm text-[var(--dim)]">
            {importando
              ? "Importação em andamento: os 486 hinos e coros estão entrando em lotes e esta página atualiza sozinha. Leva alguns minutos."
              : "Os 486 hinos e coros ainda não foram importados para o aplicativo. Toque abaixo para importar a biblioteca completa, pesquisável por número e título."}
          </p>
          {!importando && (
            <button
              type="button"
              onClick={() => importar.mutate()}
              disabled={importar.isPending}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-md disabled:opacity-40"
            >
              {importar.isPending ? (
                <Loader2 size={16} className="animate-spin" aria-hidden />
              ) : (
                <BookOpen size={16} aria-hidden />
              )}
              Importar os 486 agora
            </button>
          )}
          {importar.isError && (
            <p role="alert" className="mt-3 text-sm text-[var(--erro)]">
              Não consegui acionar a importação: {importar.error.message}
            </p>
          )}
        </div>
      ) : dados ? (
        <>
          <div className="mt-5 flex flex-col gap-3">
            <div className="relative max-w-md">
              <Search
                size={18}
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]"
              />
              <label className="sr-only" htmlFor="busca-hinario">
                Buscar hino ou coro por número, título ou autor
              </label>
              <input
                id="busca-hinario"
                type="search"
                {...FIELDS.listarHinario.busca}
                value={buscaDigitada}
                onChange={(e) => aoDigitarBusca(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    aplicarBusca(buscaDigitada);
                  }
                }}
                placeholder="Buscar por número, título ou autor…"
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-3 shadow-sm"
              />
              {aguardandoNumero && (
                <p role="status" className="mt-1.5 text-xs text-[var(--dim)]">
                  Continue digitando o número, ou pause um instante para
                  filtrar.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-2">
              {(
                [
                  ["todos", "Todos"],
                  ["hinos", "Hinos"],
                  ["coros", "Coros"],
                ] as [Tipo, string][]
              ).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={tipo === valor}
                  onClick={() => {
                    setTipo(valor);
                    setLimite(POR_PAGINA);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${
                    tipo === valor
                      ? "bg-[var(--accent)] text-[var(--on-accent)]"
                      : "border border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"
                  }`}
                >
                  {rotulo}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={somenteRevisao}
                onClick={() => {
                  setSomenteRevisao((v) => !v);
                  setLimite(POR_PAGINA);
                }}
                title="Mostra só as peças com divergência de soprano (⚠) ou incerteza registrada (◐) para conferir e arrumar"
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium ${
                  somenteRevisao
                    ? "bg-[var(--erro)] text-white"
                    : "border border-[var(--erro)] text-[var(--erro)]"
                }`}
              >
                <AlertTriangle size={14} aria-hidden />
                Só conferir
                {dados.totalRevisao > 0 ? ` (${dados.totalRevisao})` : ""}
              </button>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="filtro-ocasiao"
                  className="text-xs font-semibold text-[var(--dim)]"
                >
                  Ocasião
                </label>
                <select
                  id="filtro-ocasiao"
                  value={ocasiao}
                  onChange={(e) => {
                    setOcasiao(e.target.value);
                    setLimite(POR_PAGINA);
                  }}
                  className="min-w-52 rounded-xl border border-[var(--accent)] bg-[var(--surface)] px-3 py-2 text-sm font-medium shadow-sm"
                >
                  <option value="">
                    Todas as ocasiões ({dados.totalBiblioteca})
                  </option>
                  {dados.ocasioes.map((o) => (
                    <option key={o.nome} value={o.nome}>
                      {o.nome} ({o.total})
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label
                  htmlFor="filtro-expressao"
                  className="text-xs font-semibold text-[var(--dim)]"
                >
                  Expressão
                </label>
                <select
                  id="filtro-expressao"
                  value={expressao}
                  onChange={(e) => {
                    setExpressao(e.target.value);
                    setLimite(POR_PAGINA);
                  }}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm shadow-sm"
                >
                  <option value="">Expressão: todas</option>
                  {dados.expressoes.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </div>
              {filtrando && (
                <button
                  type="button"
                  onClick={limparFiltros}
                  className="rounded-full px-3 py-1.5 text-sm font-medium text-[var(--accent-strong)] underline"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          </div>

          <p role="status" className="mt-4 text-sm text-[var(--dim)]">
            {dados.total === 0
              ? "Nenhuma peça com esses critérios."
              : dados.total === 1
                ? "1 peça encontrada."
                : `${dados.total} peças encontradas.`}
            {dados.itens.length < dados.total &&
              ` Mostrando as primeiras ${dados.itens.length}.`}
            {dados.totalEditados > 0 &&
              ` ${dados.totalEditados} ${dados.totalEditados === 1 ? "peça editada" : "peças editadas"} ✎ nesta coleção.`}
          </p>

          <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {dados.itens.map((item) => (
              <li
                key={item.numero}
                data-hino-numero={item.numero}
                className={`flex scroll-mt-24 flex-col rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 transition-shadow hover:shadow-md ${
                  item.numero === numeroDestacado
                    ? "ring-2 ring-[var(--accent)]"
                    : "ring-[var(--border)]"
                }`}
              >
                <div className="flex flex-wrap items-start gap-3">
                  <span className="flex h-11 min-w-11 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] px-1 font-serif text-base font-bold text-[var(--accent-strong)]">
                    {rotuloNumero(item.numero)}
                  </span>
                  <div className="min-w-40 flex-1">
                    <p className="font-serif text-lg font-bold leading-snug">
                      {item.titulo}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--dim)]">
                      {item.compositor}
                    </p>
                  </div>
                  {item.numero === numeroDestacado && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--accent)] px-2 py-0.5 text-xs font-semibold text-[var(--on-accent)]">
                      aberta agora
                    </span>
                  )}
                  {item.editado && <SeloEditado />}
                  {item.revisaoNivel && (
                    <span
                      title={item.revisaoNota ?? undefined}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
                        item.revisaoNivel === "divergencia"
                          ? "bg-[var(--erro)] text-white"
                          : "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--accent-strong)]"
                      }`}
                    >
                      <AlertTriangle size={12} aria-hidden />
                      {item.revisaoNivel === "divergencia"
                        ? "⚠ Conferir soprano"
                        : "◐ Incerteza"}
                    </span>
                  )}
                </div>
                <p className="mt-3 flex flex-wrap gap-1.5 text-xs text-[var(--dim)]">
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                    {item.bpmFaixa === "Não confirmado"
                      ? "BPM não confirmado"
                      : `BPM ${item.bpmFaixa}`}
                  </span>
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                    {item.tonalidade}
                  </span>
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                    {item.ocasiao}
                  </span>
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                    {item.expressao}
                  </span>
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                    {item.compassos} compassos
                  </span>
                </p>
                {item.revisaoNota && (
                  <p className="mt-2 rounded-lg bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] px-2.5 py-1.5 text-xs">
                    {item.revisaoNota}
                  </p>
                )}
                {item.baseAtualizadaEm && (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ok)]">
                    <Check size={13} aria-hidden />
                    Base atualizada em {formatarDataBase(item.baseAtualizadaEm)}
                  </p>
                )}
                <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onAbrir(item.numero)}
                  disabled={abrindoNumero !== null || abrindoVarianteId !== null}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-sm disabled:opacity-40"
                >
                  {abrindoNumero === item.numero ? (
                    <Loader2 size={16} className="animate-spin" aria-hidden />
                  ) : (
                    <PencilLine size={16} aria-hidden />
                  )}
                  {item.editado
                    ? "Abrir cópia editada"
                    : item.variantes.length > 0
                      ? "Abrir principal"
                      : "Abrir partitura"}
                </button>
                <BotaoImprimir
                  titulo={`${rotuloPeca(item.numero)} — ${item.titulo}`}
                  pedido={{ numeroHinario: item.numero }}
                  onAviso={onAviso}
                  onErro={onErro}
                />
                </div>
                {item.variantes.length > 0 && (
                  <div className="mt-2 flex flex-col gap-1.5">
                    {item.variantes.map((variante) => (
                      <div key={variante.id} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onAbrirVariante(variante.id)}
                        disabled={
                          abrindoNumero !== null || abrindoVarianteId !== null
                        }
                        aria-label={`Abrir variante ${variante.nome} do ${rotuloPeca(item.numero)}`}
                        className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl border px-4 py-2 text-sm font-medium disabled:opacity-40 ${
                          variante.id === varianteDestacadaId
                            ? "border-[var(--accent)] ring-2 ring-[var(--accent)]"
                            : "border-[var(--border)]"
                        }`}
                      >
                        {abrindoVarianteId === variante.id ? (
                          <Loader2 size={15} className="animate-spin" aria-hidden />
                        ) : (
                          <Layers size={15} aria-hidden />
                        )}
                        Variante: {variante.nome}
                      </button>
                      <BotaoImprimir
                        titulo={`${rotuloPeca(item.numero)} — ${item.titulo} · Variante: ${variante.nome}`}
                        pedido={{ varianteId: variante.id }}
                        onAviso={onAviso}
                        onErro={onErro}
                        className="shrink-0 rounded-xl border border-[var(--accent)] p-2 text-[var(--accent-strong)] disabled:opacity-40"
                      />
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>

          {dados.itens.length < dados.total && (
            <button
              type="button"
              onClick={() => setLimite((atual) => atual + POR_PAGINA)}
              className="mt-5 inline-flex items-center gap-2 rounded-xl border border-[var(--accent)] px-4 py-2.5 font-medium text-[var(--accent-strong)]"
            >
              Mostrar mais ({dados.total - dados.itens.length} restantes)
            </button>
          )}
        </>
      ) : null}
    </section>
  );
}

/** Partitura devolvida pelas ações da base, para reabrir no editor. */
export interface PartituraAbertaBase {
  id: number;
  titulo: string;
  musicxml: string;
  origem: "foto" | "exemplo" | "pdf" | "hinario" | "importado" | "criada";
  updatedAt: string;
  hinario: {
    numero: string;
    compositor: string;
    bpmFaixa: string;
    bpm: number | null;
    tonalidade: string;
    ocasiao: string;
    expressao: string;
    revisaoNivel: "divergencia" | "incerteza" | null;
    revisaoNota: string | null;
    baseAtualizadaEm: string | null;
  } | null;
  colecao: { id: number; nome: string; tipo: "usuario" | "hinario" } | null;
  editadoHinario: boolean;
  variante: { id: number; nome: string } | null;
}

type ModoSalvarBase = "principal" | "variante" | "atualizar-variante";

/**
 * Botão "Salvar na base" da barra da partitura + diálogo curto.
 * Na cópia da principal: salvar como principal (substitui, retira
 * incerteza/Editado) ou guardar como variante nomeada. Numa variante
 * aberta: atualizar a variante ou guardar outra — variante nunca
 * vira a principal e nunca carrega a marca de incerteza dela.
 */
export function SalvarNaBaseHinario({
  partituraId,
  titulo,
  musicxml,
  meta,
  editado,
  varianteAtual,
  onAplicarPartitura,
  onVarianteSalva,
}: {
  partituraId: number;
  titulo: string;
  musicxml: string;
  meta: {
    numero: string;
    revisaoNivel?: "divergencia" | "incerteza" | null;
    revisaoNota?: string | null;
    baseAtualizadaEm?: string | null;
  };
  editado: boolean;
  varianteAtual: { id: number; nome: string } | null;
  onAplicarPartitura: (partitura: PartituraAbertaBase, aviso: string) => void;
  onVarianteSalva: (partitura: PartituraAbertaBase, aviso: string) => void;
}) {
  const queryClient = useQueryClient();
  const [aberto, setAberto] = useState(false);
  const [etapa, setEtapa] = useState<"escolha" | "confirmar-principal">(
    "escolha",
  );
  const [modo, setModo] = useState<ModoSalvarBase>("principal");
  const [nomeVariante, setNomeVariante] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [sucesso, setSucesso] = useState<string | null>(null);
  const [excluirId, setExcluirId] = useState<number | null>(null);

  const variantes = useQuery({
    queryKey: ["hinario-variantes", meta.numero],
    queryFn: () => api.listarVariantesHinario({ numero: meta.numero }),
    enabled: aberto,
  });

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") setAberto(false);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [aberto]);

  function invalidarBase() {
    void queryClient.invalidateQueries({ queryKey: ["hinario"] });
    void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
    void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    void queryClient.invalidateQueries({
      queryKey: ["hinario-variantes", meta.numero],
    });
  }

  const salvar = useMutation({
    mutationFn: (args: {
      modo: "principal" | "variante";
      nomeVariante?: string;
      varianteId?: number;
    }) =>
      api.salvarNaBaseHinario({
        id: partituraId,
        titulo: titulo.trim() || rotuloPeca(meta.numero),
        musicxml,
        ...args,
      }),
    onSuccess: (dados, args) => {
      invalidarBase();
      setErro(null);
      if (dados.modo === "principal") {
        setAberto(false);
        onAplicarPartitura(
          dados.partitura,
          meta.revisaoNivel
            ? `${rotuloPeca(meta.numero)} salvo como partitura principal. Marca de incerteza e ✎ Editado retirados${
                dados.baseAtualizadaEm
                  ? `; base atualizada em ${formatarDataBase(dados.baseAtualizadaEm)}`
                  : ""
              }.`
            : `${rotuloPeca(meta.numero)} salvo como partitura principal. ✎ Editado retirado${
                dados.baseAtualizadaEm
                  ? `; base atualizada em ${formatarDataBase(dados.baseAtualizadaEm)}`
                  : ""
              }.`,
        );
        return;
      }
      const nome = dados.variante?.nome ?? args.nomeVariante ?? "";
      const aviso =
        args.varianteId !== undefined
          ? `Variante “${nome}” atualizada. Principal mantida.`
          : `Variante “${nome}” guardada junto ao ${rotuloPeca(meta.numero)}. ${
              meta.revisaoNivel
                ? "Principal e marca de incerteza mantidas."
                : "Principal mantida."
            }`;
      setSucesso(aviso);
      if (args.varianteId === undefined) setNomeVariante("");
      onVarianteSalva(dados.partitura, aviso);
    },
    onError: (e) => setErro(e.message),
  });

  const abrirVariante = useMutation({
    mutationFn: (varianteId: number) =>
      api.abrirVarianteHinario({ varianteId }),
    onSuccess: (dados) => {
      invalidarBase();
      setAberto(false);
      onAplicarPartitura(
        dados,
        `Variante “${dados.variante.nome}” aberta.${
          meta.revisaoNivel
            ? " A marca de incerteza fica só na principal."
            : ""
        }`,
      );
    },
    onError: (e) => setErro(e.message),
  });

  const excluirVariante = useMutation({
    mutationFn: (varianteId: number) =>
      api.excluirVarianteHinario({ varianteId }),
    onSuccess: () => {
      invalidarBase();
      setExcluirId(null);
      setErro(null);
      setSucesso("Variante excluída. Principal mantida.");
    },
    onError: (e) => setErro(e.message),
  });

  const ocupado =
    salvar.isPending || abrirVariante.isPending || excluirVariante.isPending;
  const marca =
    meta.revisaoNivel === "divergencia"
      ? "⚠ Conferir soprano"
      : meta.revisaoNivel === "incerteza"
        ? "◐ Incerteza"
        : null;

  function abrirDialogo() {
    setEtapa("escolha");
    setErro(null);
    setSucesso(null);
    setExcluirId(null);
    if (varianteAtual) {
      setModo("atualizar-variante");
      setNomeVariante(varianteAtual.nome);
    } else if (editado) {
      setModo("principal");
      setNomeVariante("");
    } else {
      setModo("variante");
      setNomeVariante("");
    }
    setAberto(true);
  }

  function trocarModo(novo: ModoSalvarBase) {
    setModo(novo);
    setErro(null);
    setSucesso(null);
    if (novo === "atualizar-variante" && varianteAtual) {
      setNomeVariante(varianteAtual.nome);
    } else if (novo === "variante") {
      setNomeVariante("");
    }
  }

  function confirmarSalvar() {
    setErro(null);
    setSucesso(null);
    if (modo === "principal") {
      setEtapa("confirmar-principal");
      return;
    }
    const nome = nomeVariante.trim();
    if (!nome) {
      setErro("Dê um nome à variante.");
      return;
    }
    salvar.mutate({
      modo: "variante",
      nomeVariante: nome,
      ...(modo === "atualizar-variante" && varianteAtual
        ? { varianteId: varianteAtual.id }
        : {}),
    });
  }

  const opcaoClasse = (ativa: boolean, desabilitada = false) =>
    `flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 ${
      ativa
        ? "border-[var(--accent)] bg-[color-mix(in_srgb,var(--accent)_10%,transparent)]"
        : "border-[var(--border)]"
    } ${desabilitada ? "cursor-not-allowed opacity-50" : ""}`;

  const campoNome = (
    <span className="mt-2 block">
      <label
        htmlFor="nome-variante-base"
        className="text-xs font-semibold text-[var(--dim)]"
      >
        Nome da variante
      </label>
      <input
        id="nome-variante-base"
        {...FIELDS.salvarNaBaseHinario.nomeVariante}
        value={nomeVariante}
        onChange={(e) => setNomeVariante(e.target.value)}
        placeholder="Ex.: Outra tonalidade"
        autoFocus={modo === "variante"}
        className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2"
      />
    </span>
  );

  return (
    <>
      <button
        type="button"
        onClick={abrirDialogo}
        aria-label={
          varianteAtual
            ? `Salvar variante ${varianteAtual.nome} do ${rotuloPeca(meta.numero)}`
            : `Salvar na base o ${rotuloPeca(meta.numero)}`
        }
        title={
          varianteAtual
            ? "Salvar esta variante (não troca a principal)"
            : "Salvar na base: principal ou variante"
        }
        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-sm font-semibold ${
          editado && !varianteAtual
            ? "bg-[var(--accent)] text-[var(--on-accent)] shadow"
            : "border border-[var(--accent)] text-[var(--accent-strong)]"
        }`}
      >
        <Database size={15} aria-hidden />
        {varianteAtual ? "Salvar variante" : "Salvar na base"}
      </button>

      {/* portal: a barra superior tem backdrop-blur, que prenderia o
          fixed do diálogo dentro dela e cortaria o topo no celular */}
      {aberto &&
        createPortal(
          <div
            className="entrada-fundo fixed inset-0 z-50 flex items-end justify-center bg-black/50 px-3 pb-safe-offset-4 pt-3 sm:items-center sm:pb-3"
          onClick={() => {
            if (!ocupado) setAberto(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={
              varianteAtual
                ? `Salvar variante do ${rotuloPeca(meta.numero)}`
                : `Salvar na base o ${rotuloPeca(meta.numero)}`
            }
            className="max-h-[calc(100dvh-7rem)] w-full max-w-lg overflow-y-auto rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-2xl ring-1 ring-[var(--border)] sm:max-h-[92dvh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-2">
              <h2 className="min-w-0 flex-1 font-serif text-lg font-bold">
                {varianteAtual
                  ? `Variante: ${varianteAtual.nome}`
                  : `Salvar na base — ${rotuloPeca(meta.numero)}`}
              </h2>
              <button
                type="button"
                aria-label="Fechar salvar na base"
                disabled={ocupado}
                onClick={() => setAberto(false)}
                className="rounded-lg border border-[var(--border)] p-1.5 disabled:opacity-40"
              >
                <X size={16} aria-hidden />
              </button>
            </div>

            <p className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">
              {varianteAtual ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] px-2 py-0.5 font-semibold text-[var(--accent-strong)]">
                  <Layers size={12} aria-hidden />
                  Variante do {rotuloPeca(meta.numero)}
                </span>
              ) : (
                <>
                  {marca && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold ${
                        meta.revisaoNivel === "divergencia"
                          ? "bg-[var(--erro)] text-white"
                          : "bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--accent-strong)]"
                      }`}
                    >
                      <AlertTriangle size={12} aria-hidden />
                      {marca} na principal
                    </span>
                  )}
                  {editado && (
                    <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-semibold">
                      ✎ Editado
                    </span>
                  )}
                </>
              )}
              {meta.baseAtualizadaEm && (
                <span className="inline-flex items-center gap-1 font-medium text-[var(--ok)]">
                  <Check size={12} aria-hidden />
                  Base atualizada em {formatarDataBase(meta.baseAtualizadaEm)}
                </span>
              )}
            </p>

            {etapa === "confirmar-principal" ? (
              <>
                <p className="mt-3 font-semibold">
                  Substituir a partitura principal do {rotuloPeca(meta.numero)}?
                </p>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  <li>A principal atual é substituída pela versão aberta.</li>
                  {marca ? (
                    <li>
                      A marca {marca} sai e o hino deixa o filtro “Só
                      conferir”.
                    </li>
                  ) : (
                    <li>Nenhuma marca de incerteza neste hino.</li>
                  )}
                  <li>O selo ✎ Editado sai.</li>
                  <li>
                    A data fica registrada e a exportação da base traz esta
                    versão. Variantes ficam como estão.
                  </li>
                </ul>
                {erro && (
                  <p role="alert" className="mt-3 text-sm text-[var(--erro)]">
                    {erro}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    autoFocus
                    disabled={ocupado}
                    onClick={() => setEtapa("escolha")}
                    className="rounded-lg border border-[var(--border)] px-3.5 py-2 font-medium disabled:opacity-40"
                  >
                    Voltar
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => salvar.mutate({ modo: "principal" })}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-40"
                  >
                    {salvar.isPending ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden />
                    ) : (
                      <Database size={15} aria-hidden />
                    )}
                    Substituir principal
                  </button>
                </div>
              </>
            ) : (
              <>
                <div
                  role="radiogroup"
                  aria-label="Como salvar na base"
                  className="mt-3 flex flex-col gap-2"
                >
                  {varianteAtual ? (
                    <>
                      <label className={opcaoClasse(modo === "atualizar-variante")}>
                        <input
                          type="radio"
                          name="modo-salvar-base"
                          checked={modo === "atualizar-variante"}
                          autoFocus
                          aria-label="Atualizar esta variante"
                          onChange={() => trocarModo("atualizar-variante")}
                          className="mt-1"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">
                            Atualizar esta variante
                          </span>
                          <span className="block text-sm text-[var(--dim)]">
                            Não troca a principal.
                          </span>
                          {modo === "atualizar-variante" && campoNome}
                        </span>
                      </label>
                      <label className={opcaoClasse(modo === "variante")}>
                        <input
                          type="radio"
                          name="modo-salvar-base"
                          checked={modo === "variante"}
                          aria-label="Guardar como nova variante"
                          onChange={() => trocarModo("variante")}
                          className="mt-1"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">
                            Guardar como nova variante
                          </span>
                          <span className="block text-sm text-[var(--dim)]">
                            Outra versão junto ao hino.
                          </span>
                          {modo === "variante" && campoNome}
                        </span>
                      </label>
                    </>
                  ) : (
                    <>
                      <label
                        className={opcaoClasse(modo === "principal", !editado)}
                      >
                        <input
                          type="radio"
                          name="modo-salvar-base"
                          checked={modo === "principal"}
                          autoFocus={editado}
                          aria-label="Partitura principal"
                          disabled={!editado}
                          onChange={() => trocarModo("principal")}
                          className="mt-1"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">
                            Partitura principal
                          </span>
                          <span className="block text-sm text-[var(--dim)]">
                            {editado
                              ? `Substitui a principal e retira ${marca ? "a marca e " : ""}o ✎ Editado.`
                              : "Edite a correção para salvar como principal."}
                          </span>
                        </span>
                      </label>
                      <label className={opcaoClasse(modo === "variante")}>
                        <input
                          type="radio"
                          name="modo-salvar-base"
                          checked={modo === "variante"}
                          aria-label="Guardar como variante"
                          autoFocus={!editado}
                          onChange={() => trocarModo("variante")}
                          className="mt-1"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="font-semibold">
                            Guardar como variante
                          </span>
                          <span className="block text-sm text-[var(--dim)]">
                            Outra versão do hino; não troca a principal
                            {marca ? " nem a marca dela" : ""}.
                          </span>
                          {modo === "variante" && campoNome}
                        </span>
                      </label>
                    </>
                  )}
                </div>

                {erro && (
                  <p role="alert" className="mt-3 text-sm text-[var(--erro)]">
                    {erro}
                  </p>
                )}
                {sucesso && (
                  <p
                    role="status"
                    className="mt-3 rounded-lg bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] px-3 py-2 text-sm font-medium"
                  >
                    {sucesso}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={() => setAberto(false)}
                    className="rounded-lg border border-[var(--border)] px-3.5 py-2 font-medium disabled:opacity-40"
                  >
                    Fechar
                  </button>
                  <button
                    type="button"
                    disabled={ocupado}
                    onClick={confirmarSalvar}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-40"
                  >
                    {salvar.isPending ? (
                      <Loader2 size={15} className="animate-spin" aria-hidden />
                    ) : modo === "principal" ? (
                      <Database size={15} aria-hidden />
                    ) : (
                      <Save size={15} aria-hidden />
                    )}
                    {modo === "principal"
                      ? "Salvar como principal"
                      : modo === "atualizar-variante"
                        ? "Atualizar variante"
                        : "Salvar variante"}
                  </button>
                </div>

                <h3 className="mt-5 font-serif text-base font-bold">
                  Variantes deste hino
                </h3>
                {variantes.isPending ? (
                  <p role="status" className="mt-2 flex items-center gap-2 text-sm text-[var(--dim)]">
                    <Loader2 size={15} className="animate-spin" aria-hidden />
                    Carregando variantes…
                  </p>
                ) : variantes.isError ? (
                  <p role="alert" className="mt-2 text-sm text-[var(--erro)]">
                    Não consegui carregar as variantes: {variantes.error.message}
                  </p>
                ) : (variantes.data?.variantes.length ?? 0) === 0 ? (
                  <p className="mt-2 text-sm text-[var(--dim)]">
                    Nenhuma variante guardada.
                  </p>
                ) : (
                  <ul className="mt-2 flex flex-col gap-1.5">
                    {variantes.data?.variantes.map((variante) => (
                      <li
                        key={variante.id}
                        className="rounded-xl border border-[var(--border)] px-3 py-2"
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <Layers
                            size={15}
                            aria-hidden
                            className="shrink-0 text-[var(--accent-strong)]"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">
                              {variante.nome}
                            </span>
                            <span className="block text-xs text-[var(--dim)]">
                              {variante.compassos} compassos ·{" "}
                              {formatarDataBase(variante.atualizadaEm)}
                            </span>
                          </span>
                          {varianteAtual?.id === variante.id ? (
                            <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 text-xs font-semibold">
                              Aberta
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => abrirVariante.mutate(variante.id)}
                              aria-label={`Abrir variante ${variante.nome}`}
                              className="rounded-lg border border-[var(--accent)] px-3 py-1.5 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-40"
                            >
                              Abrir
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={ocupado || varianteAtual?.id === variante.id}
                            onClick={() => setExcluirId(variante.id)}
                            aria-label={`Excluir variante ${variante.nome}`}
                            title={
                              varianteAtual?.id === variante.id
                                ? "Feche a variante para excluir"
                                : "Excluir variante"
                            }
                            className="rounded-lg border border-[var(--border)] p-2 disabled:opacity-40"
                          >
                            <Trash2 size={15} aria-hidden />
                          </button>
                        </div>
                        {excluirId === variante.id && (
                          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                            <span className="min-w-0 flex-1">
                              Excluir a variante “{variante.nome}”?
                            </span>
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => excluirVariante.mutate(variante.id)}
                              className="rounded-lg bg-[var(--erro)] px-3 py-1.5 font-semibold text-white disabled:opacity-40"
                            >
                              Excluir mesmo
                            </button>
                            <button
                              type="button"
                              disabled={ocupado}
                              onClick={() => setExcluirId(null)}
                              className="rounded-lg border border-[var(--border)] px-3 py-1.5 font-medium disabled:opacity-40"
                            >
                              Cancelar
                            </button>
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
