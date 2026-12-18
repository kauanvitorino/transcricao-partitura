import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
ArrowLeft,
BookOpen,
Check,
FileMusic,
FolderOpen,
Loader2,
PencilLine,
Plus,
Search,
Trash2,
X,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { BotaoImprimir } from "./botao-imprimir";

const FIELDS = actionFields<typeof Actions>();

// Coleções: a permanente Hinário 5 (486 peças, cópias editadas com ✎
// dentro dela) e as coleções do usuário (ex.: Vivaldi). Peça com
// coleção aparece só dentro dela; sem coleção é avulsa e fica em
// Minhas transcrições. Excluir coleção não apaga peças: voltam avulsas.

export type Colecao = ApiResponse<
  typeof api,
  "listarColecoes"
>["colecoes"][number];

export function SeloEditado() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-strong)]">
      ✎ Editado
    </span>
  );
}

function formatarData(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function rotuloOrigem(origem: string): string {
  return origem === "exemplo"
    ? "Exemplo"
    : origem === "pdf"
      ? "PDF"
      : origem === "hinario"
        ? "Hinário 5"
        : origem === "importado"
          ? "MusicXML"
          : origem === "criada"
            ? "Criada aqui"
            : "Foto";
}

/**
 * Destino da transcrição: avulsa ou uma coleção, com atalho para criar
 * uma coleção nova ali mesmo e já deixar selecionada.
 */
export function SeletorDestino({
  colecoes,
  valor,
  onChange,
  disabled,
}: {
  colecoes: Colecao[];
  valor: number | null;
  onChange: (colecaoId: number | null) => void;
  disabled?: boolean;
}) {
  const queryClient = useQueryClient();
  const [criando, setCriando] = useState(false);
  const [nome, setNome] = useState("");
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const doUsuario = colecoes.filter((c) => c.tipo === "usuario");

  const criar = useMutation({
    mutationFn: (novoNome: string) => api.criarColecao({ nome: novoNome }),
    onSuccess: (colecao) => {
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
      onChange(colecao.id);
      setCriando(false);
      setNome("");
      setErroLocal(null);
    },
    onError: (e) => setErroLocal(e.message),
  });

  return (
    <div className="mt-4 rounded-xl bg-[var(--surface-2)] p-3 ring-1 ring-[var(--border)]">
      <label
        htmlFor="destino-transcricao"
        className="text-sm font-semibold"
      >
        Guardar a transcrição em
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select
          id="destino-transcricao"
          value={valor === null ? "" : String(valor)}
          disabled={disabled}
          onChange={(e) =>
            onChange(e.target.value === "" ? null : Number(e.target.value))
          }
          className="min-w-56 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-medium shadow-sm disabled:opacity-40"
        >
          <option value="">Avulsa (Minhas transcrições)</option>
          {doUsuario.map((c) => (
            <option key={c.id} value={c.id}>
              Coleção {c.nome} ({c.totalPecas}{" "}
              {c.totalPecas === 1 ? "peça" : "peças"})
            </option>
          ))}
        </select>
        {!criando && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              setCriando(true);
              setErroLocal(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--accent)] px-3.5 py-2.5 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-40"
          >
            <Plus size={16} aria-hidden />
            Nova coleção
          </button>
        )}
      </div>
      {criando && (
        <form
          className="mt-2 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!nome.trim()) {
              setErroLocal("Dê um nome à coleção, ex.: Vivaldi.");
              return;
            }
            criar.mutate(nome.trim());
          }}
        >
          <label className="sr-only" htmlFor="nome-nova-colecao">
            Nome da nova coleção
          </label>
          <input
            id="nome-nova-colecao"
            {...FIELDS.criarColecao.nome}
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Nome da coleção, ex.: Vivaldi"
            className="min-w-48 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm shadow-sm"
          />
          <button
            type="submit"
            disabled={criar.isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2.5 text-sm font-semibold text-[var(--on-accent)] disabled:opacity-40"
          >
            {criar.isPending ? (
              <Loader2 size={15} className="animate-spin" aria-hidden />
            ) : (
              <Check size={15} aria-hidden />
            )}
            Criar e selecionar
          </button>
          <button
            type="button"
            onClick={() => setCriando(false)}
            className="rounded-xl border border-[var(--border)] px-3 py-2.5 text-sm font-medium"
          >
            Cancelar
          </button>
        </form>
      )}
      {erroLocal && (
        <p role="alert" className="mt-2 text-sm text-[var(--erro)]">
          {erroLocal}
        </p>
      )}
    </div>
  );
}

/** Mover uma peça comum entre coleções ou de volta para avulsa. */
export function MoverPeca({
  pecaId,
  titulo,
  colecaoAtualId,
  colecoes,
  onMovida,
  onErro,
}: {
  pecaId: number;
  titulo: string;
  colecaoAtualId: number | null;
  colecoes: Colecao[];
  onMovida: (destinoNome: string | null, destinoId: number | null) => void;
  onErro: (mensagem: string) => void;
}) {
  const queryClient = useQueryClient();
  const [destino, setDestino] = useState<string>(
    colecaoAtualId === null ? "" : String(colecaoAtualId),
  );
  const doUsuario = colecoes.filter((c) => c.tipo === "usuario");
  const destinoId = destino === "" ? null : Number(destino);
  const mudou = destinoId !== colecaoAtualId;

  const mover = useMutation({
    mutationFn: () => api.moverPartitura({ id: pecaId, colecaoId: destinoId }),
    onSuccess: (dados) => {
      void queryClient.invalidateQueries({ queryKey: ["partituras"] });
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
      onMovida(dados.colecao?.nome ?? null, dados.colecao?.id ?? null);
    },
    onError: (e) => onErro(e.message),
  });

  const idCampo = `mover-peca-${pecaId}`;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <label htmlFor={idCampo} className="text-xs font-semibold text-[var(--dim)]">
        Mover para
      </label>
      <select
        id={idCampo}
        aria-label={`Mover ${titulo} para outra coleção ou para avulsa`}
        value={destino}
        onChange={(e) => setDestino(e.target.value)}
        className="min-w-44 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm"
      >
        <option value="">Avulsa (Minhas transcrições)</option>
        {doUsuario.map((c) => (
          <option key={c.id} value={c.id}>
            Coleção {c.nome}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!mudou || mover.isPending}
        onClick={() => mover.mutate()}
        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-40"
      >
        {mover.isPending && (
          <Loader2 size={14} className="animate-spin" aria-hidden />
        )}
        Mover
      </button>
    </div>
  );
}

/** Página Coleções: Hinário 5 permanente + coleções do usuário. */
export function PaginaColecoes({
  onAbrirColecao,
  onAbrirHinario,
  onAviso,
}: {
  onAbrirColecao: (colecao: Colecao) => void;
  onAbrirHinario: () => void;
  onAviso: (mensagem: string) => void;
}) {
  const queryClient = useQueryClient();
  const [nome, setNome] = useState("");
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const lista = useQuery({
    queryKey: ["colecoes"],
    queryFn: () => api.listarColecoes({}),
  });

  const criar = useMutation({
    mutationFn: (novoNome: string) => api.criarColecao({ nome: novoNome }),
    onSuccess: (colecao) => {
      void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
      setNome("");
      setErroLocal(null);
      onAviso(
        `Coleção “${colecao.nome}” criada. Na tela Transcrever, escolha ela como destino, ou mova peças para ela a partir dos cartões.`,
      );
    },
    onError: (e) => setErroLocal(e.message),
  });

  const dados = lista.data;
  return (
    <section key="colecoes" className="entrada-pagina">
      <h1 className="hidden font-serif text-3xl font-bold lg:block">Coleções</h1>
      {dados && dados.copiasHinario > 0 && (
        <p role="status" className="mt-2 max-w-2xl text-sm">
          {dados.copiasHinario}{" "}
          {dados.copiasHinario === 1
            ? "cópia de hino mora"
            : "cópias de hinos moram"}{" "}
          dentro da coleção Hinário 5
          {dados.editadasHinario > 0
            ? `, ${dados.editadasHinario} com ✎ Editado`
            : ""}
          , sem poluir Minhas transcrições.
        </p>
      )}

      <form
        className="mt-5 flex max-w-xl flex-wrap items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!nome.trim()) {
            setErroLocal("Dê um nome à coleção, ex.: Vivaldi.");
            return;
          }
          criar.mutate(nome.trim());
        }}
      >
        <label className="sr-only" htmlFor="nome-colecao-pagina">
          Nome da nova coleção
        </label>
        <input
          id="nome-colecao-pagina"
          {...FIELDS.criarColecao.nome}
          value={nome}
          onChange={(e) => setNome(e.target.value)}
          placeholder="Nova coleção, ex.: Vivaldi"
          className="min-w-52 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-sm"
        />
        <button
          type="submit"
          disabled={criar.isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-md disabled:opacity-40"
        >
          {criar.isPending ? (
            <Loader2 size={16} className="animate-spin" aria-hidden />
          ) : (
            <Plus size={16} aria-hidden />
          )}
          Criar coleção
        </button>
      </form>
      {erroLocal && (
        <p role="alert" className="mt-2 text-sm text-[var(--erro)]">
          {erroLocal}
        </p>
      )}

      {lista.isPending ? (
        <p role="status" className="mt-8 flex items-center gap-2 text-[var(--dim)]">
          <Loader2 size={18} className="animate-spin" aria-hidden />
          Carregando as coleções…
        </p>
      ) : lista.isError ? (
        <div className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]">
          <p className="text-sm">Não consegui carregar as coleções agora.</p>
          <button
            type="button"
            onClick={() => void lista.refetch()}
            className="mt-3 rounded-xl border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-strong)]"
          >
            Tentar de novo
          </button>
        </div>
      ) : dados ? (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {dados.colecoes.map((c) => (
            <li
              key={c.id}
              className="flex flex-col rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)] transition-shadow hover:shadow-md"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
                  {c.tipo === "hinario" ? (
                    <BookOpen size={22} aria-hidden />
                  ) : (
                    <FolderOpen size={22} aria-hidden />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-serif text-lg font-bold leading-snug">
                    {c.nome}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--dim)]">
                    {c.tipo === "hinario"
                      ? "Coleção permanente da biblioteca"
                      : "Coleção sua"}
                  </p>
                </div>
              </div>
              <p className="mt-3 flex flex-wrap gap-1.5 text-xs text-[var(--dim)]">
                <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                  {c.totalPecas} {c.totalPecas === 1 ? "peça" : "peças"}
                </span>
                {c.tipo === "hinario" && (
                  <span className="rounded-full bg-[var(--surface-2)] px-2 py-0.5 font-medium">
                    {c.totalEditadas}{" "}
                    {c.totalEditadas === 1 ? "editado ✎" : "editados ✎"}
                  </span>
                )}
              </p>
              <button
                type="button"
                onClick={() =>
                  c.tipo === "hinario" ? onAbrirHinario() : onAbrirColecao(c)
                }
                className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-sm"
              >
                <FolderOpen size={16} aria-hidden />
                Abrir coleção
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {dados && dados.colecoes.filter((c) => c.tipo === "usuario").length === 0 && (
        <p className="mt-4 text-sm text-[var(--dim)]">
          Nenhuma coleção sua ainda. Crie a primeira acima — ex.: Vivaldi —
          e escolha ela como destino ao transcrever.
        </p>
      )}
    </section>
  );
}

/** Dentro de uma coleção do usuário: peças, busca, ordem, renomear/excluir. */
export function PaginaColecao({
  colecao,
  colecoes,
  partituraAbertaId,
  destaqueId,
  onVoltar,
  onAbrirPeca,
  onAviso,
  onErro,
}: {
  colecao: Colecao;
  colecoes: Colecao[];
  partituraAbertaId: number | null;
  /** Peça de onde o usuário voltou: destacada e rolada até ela. */
  destaqueId?: number | null;
  onVoltar: () => void;
  onAbrirPeca: (id: number) => void;
  onAviso: (mensagem: string) => void;
  onErro: (mensagem: string) => void;
}) {
  const queryClient = useQueryClient();
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<"recentes" | "nome">("recentes");
  const [renomeando, setRenomeando] = useState(false);
  const [novoNome, setNovoNome] = useState(colecao.nome);
  const [erroRenomear, setErroRenomear] = useState<string | null>(null);
  const [confirmarExcluirColecao, setConfirmarExcluirColecao] = useState(false);
  const [confirmarExcluirPeca, setConfirmarExcluirPeca] = useState<number | null>(
    null,
  );

  const lista = useQuery({
    queryKey: ["partituras", "colecao", colecao.id],
    queryFn: () => api.listarPartituras({ colecaoId: colecao.id }),
  });
  const secaoRef = useRef<HTMLElement>(null);
  const destaqueRoladoRef = useRef<number | null>(null);
  useEffect(() => {
    if (!destaqueId || !lista.data) return;
    if (destaqueRoladoRef.current === destaqueId) return;
    const elemento = secaoRef.current?.querySelector(
      `[data-peca-id="${destaqueId}"]`,
    );
    if (!elemento) return;
    destaqueRoladoRef.current = destaqueId;
    elemento.scrollIntoView({ block: "center" });
  }, [destaqueId, lista.data]);
  const pecas = (lista.data?.partituras ?? [])
    .filter((p) => p.titulo.toLowerCase().includes(busca.trim().toLowerCase()))
    .sort((a, b) =>
      ordem === "nome"
        ? a.titulo.localeCompare(b.titulo, "pt-BR")
        : b.updatedAt.localeCompare(a.updatedAt),
    );
  const total = lista.data?.partituras.length ?? 0;

  const invalidarTudo = () => {
    void queryClient.invalidateQueries({ queryKey: ["partituras"] });
    void queryClient.invalidateQueries({ queryKey: ["colecoes"] });
  };

  const renomear = useMutation({
    mutationFn: (nome: string) =>
      api.renomearColecao({ id: colecao.id, nome }),
    onSuccess: (dados) => {
      invalidarTudo();
      setRenomeando(false);
      onAviso(`Coleção renomeada para “${dados.nome}”.`);
    },
    onError: (e) => onErro(e.message),
  });

  const excluirColecao = useMutation({
    mutationFn: () => api.excluirColecao({ id: colecao.id }),
    onSuccess: (dados) => {
      invalidarTudo();
      onAviso(
        dados.pecasLiberadas === 0
          ? `Coleção “${colecao.nome}” excluída.`
          : `Coleção “${colecao.nome}” excluída. As ${dados.pecasLiberadas} ${dados.pecasLiberadas === 1 ? "peça voltou" : "peças voltaram"} para Minhas transcrições como avulsas — nada foi apagado.`,
      );
      onVoltar();
    },
    onError: (e) => onErro(e.message),
  });

  const excluirPeca = useMutation({
    mutationFn: (id: number) => api.excluirPartitura({ id }),
    onSuccess: () => {
      setConfirmarExcluirPeca(null);
      invalidarTudo();
    },
    onError: (e) => onErro(e.message),
  });

  return (
    <section
      key={`colecao-${colecao.id}`}
      ref={secaoRef}
      className="entrada-pagina"
    >
      <button
        type="button"
        onClick={onVoltar}
        className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium"
      >
        <ArrowLeft size={16} aria-hidden />
        Coleções
      </button>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-serif text-3xl font-bold">{colecao.nome}</h1>
          <p className="mt-1 text-sm text-[var(--dim)] lg:text-base">
            {total === 0
              ? "Nenhuma peça nesta coleção ainda."
              : total === 1
                ? "1 peça nesta coleção."
                : `${total} peças nesta coleção.`}{" "}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setNovoNome(colecao.nome);
              setRenomeando(true);
              setConfirmarExcluirColecao(false);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-medium"
          >
            <PencilLine size={16} aria-hidden />
            Renomear
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmarExcluirColecao(true);
              setRenomeando(false);
            }}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 font-medium text-[var(--erro)]"
          >
            <Trash2 size={16} aria-hidden />
            Excluir coleção
          </button>
        </div>
      </div>

      {renomeando && (
        <form
          className="mt-4 flex max-w-xl flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!novoNome.trim()) {
              setErroRenomear("Dê um nome à coleção para salvar.");
              return;
            }
            setErroRenomear(null);
            renomear.mutate(novoNome.trim());
          }}
        >
          <label className="sr-only" htmlFor="renomear-colecao">
            Novo nome da coleção
          </label>
          <input
            id="renomear-colecao"
            {...FIELDS.renomearColecao.nome}
            value={novoNome}
            onChange={(e) => setNovoNome(e.target.value)}
            className="min-w-52 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 shadow-sm"
          />
          <button
            type="submit"
            disabled={renomear.isPending}
            className="rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] disabled:opacity-40"
          >
            Salvar nome
          </button>
          <button
            type="button"
            onClick={() => setRenomeando(false)}
            className="rounded-xl border border-[var(--border)] px-3 py-2.5 font-medium"
          >
            Cancelar
          </button>
          {erroRenomear && (
            <p role="alert" className="w-full text-sm text-[var(--erro)]">
              {erroRenomear}
            </p>
          )}
        </form>
      )}

      {confirmarExcluirColecao && (
        <div
          role="alertdialog"
          aria-label={`Confirmar exclusão da coleção ${colecao.nome}`}
          className="mt-4 max-w-xl rounded-[var(--radius)] border border-[var(--erro)] bg-[var(--surface)] p-4 shadow-sm"
        >
          <p className="text-sm">
            Excluir a coleção <strong>“{colecao.nome}”</strong>? As peças{" "}
            <strong>não serão apagadas</strong>:{" "}
            {total === 0
              ? "a coleção está vazia."
              : total === 1
                ? "a peça volta para Minhas transcrições como avulsa."
                : `as ${total} peças voltam para Minhas transcrições como avulsas.`}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={excluirColecao.isPending}
              onClick={() => excluirColecao.mutate()}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--erro)] px-4 py-2.5 font-semibold text-white disabled:opacity-40"
            >
              {excluirColecao.isPending && (
                <Loader2 size={15} className="animate-spin" aria-hidden />
              )}
              Excluir coleção mesmo
            </button>
            <button
              type="button"
              onClick={() => setConfirmarExcluirColecao(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-2.5 font-medium"
            >
              <X size={15} aria-hidden />
              Cancelar
            </button>
          </div>
        </div>
      )}

      {total > 0 && (
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <div className="relative min-w-56 flex-1 sm:max-w-md">
            <Search
              size={18}
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--dim)]"
            />
            <label className="sr-only" htmlFor="busca-colecao">
              Buscar peça pelo título nesta coleção
            </label>
            <input
              id="busca-colecao"
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar pelo título…"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-3 shadow-sm"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label
              htmlFor="ordem-colecao"
              className="text-xs font-semibold text-[var(--dim)]"
            >
              Ordenar por
            </label>
            <select
              id="ordem-colecao"
              value={ordem}
              onChange={(e) => setOrdem(e.target.value as "recentes" | "nome")}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-medium shadow-sm"
            >
              <option value="recentes">Mais recentes</option>
              <option value="nome">Nome</option>
            </select>
          </div>
        </div>
      )}

      {lista.isPending ? (
        <p role="status" className="mt-8 flex items-center gap-2 text-[var(--dim)]">
          <Loader2 size={18} className="animate-spin" aria-hidden />
          Carregando as peças da coleção…
        </p>
      ) : lista.isError ? (
        <div className="mt-8 rounded-[var(--radius)] bg-[var(--surface)] p-5 ring-1 ring-[var(--border)]">
          <p className="text-sm">Não consegui carregar as peças agora.</p>
          <button
            type="button"
            onClick={() => void lista.refetch()}
            className="mt-3 rounded-xl border border-[var(--accent)] px-4 py-2 font-medium text-[var(--accent-strong)]"
          >
            Tentar de novo
          </button>
        </div>
      ) : total === 0 ? (
        <div className="mt-8 flex flex-col items-center rounded-[var(--radius)] bg-[var(--surface)] px-6 py-14 text-center shadow-sm ring-1 ring-[var(--border)]">
          <span className="flex h-16 w-16 items-center justify-center rounded-3xl bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-[var(--accent-strong)]">
            <FolderOpen size={30} aria-hidden />
          </span>
          <h2 className="mt-4 font-serif text-xl">Coleção vazia</h2>
          <p className="mt-1 max-w-sm text-sm text-[var(--dim)]">
            Transcreva uma foto ou PDF escolhendo “{colecao.nome}” como
            destino, ou mova uma peça avulsa para cá a partir do cartão
            dela em Minhas transcrições.
          </p>
        </div>
      ) : pecas.length === 0 ? (
        <p className="mt-8 text-sm text-[var(--dim)]">
          Nenhuma peça com “{busca}” no título nesta coleção.
        </p>
      ) : (
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {pecas.map((p) => (
            <li
              key={p.id}
              data-peca-id={p.id}
              className={`flex scroll-mt-24 flex-col rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 transition-shadow hover:shadow-md ${
                p.id === partituraAbertaId || p.id === destaqueId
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
                      {rotuloOrigem(p.origem)}
                    </span>
                    <span>{formatarData(p.updatedAt)}</span>
                    {p.id === partituraAbertaId && (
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
                  onClick={() => onAbrirPeca(p.id)}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-sm"
                >
                  <PencilLine size={16} aria-hidden />
                  Abrir partitura
                </button>
                <BotaoImprimir
                  titulo={p.titulo}
                  pedido={{ partituraId: p.id }}
                  onAviso={onAviso}
                  onErro={onErro}
                />
                {confirmarExcluirPeca === p.id ? (
                  <>
                    <button
                      type="button"
                      onClick={() => excluirPeca.mutate(p.id)}
                      className="rounded-xl bg-[var(--erro)] px-3 py-2.5 text-sm font-semibold text-white"
                    >
                      Excluir mesmo?
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmarExcluirPeca(null)}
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
                    onClick={() => setConfirmarExcluirPeca(p.id)}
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
                colecoes={colecoes}
                onMovida={(destinoNome) =>
                  onAviso(
                    destinoNome
                      ? `“${p.titulo}” movida para a coleção ${destinoNome}.`
                      : `“${p.titulo}” voltou para Minhas transcrições como avulsa.`,
                  )
                }
                onErro={onErro}
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
