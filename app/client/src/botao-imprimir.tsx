import { useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { api } from "./api";
import { gerarPdfPartitura } from "./impressao";
import {
  analisar,
  editarTitulo,
  eventosDeReproducao,
  informacoes,
  nomeArquivo,
  nomeTonalidade,
  serializar,
} from "./musicxml";

// Botão Imprimir dos cartões das listas (Minhas transcrições,
// coleções, Hinário 5 e variantes): gera o mesmo PDF A4 da tela da
// partitura — folha limpa com título, autor e andamento no
// cabeçalho — direto do cartão, sem abrir a peça. A busca é só
// leitura (obterParaImpressao): imprimir um hino não cria cópia e,
// se houver cópia editada, é ela que sai no papel.

export interface PedidoImpressao {
  partituraId?: number;
  numeroHinario?: string;
  varianteId?: number;
}

function baixarPdf(pdf: Blob, nome: string) {
  const url = URL.createObjectURL(pdf);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function BotaoImprimir({
  titulo,
  pedido,
  onAviso,
  onErro,
  className,
}: {
  /** Título da peça, para o tooltip e o nome acessível do botão. */
  titulo: string;
  pedido: PedidoImpressao;
  onAviso?: (mensagem: string) => void;
  onErro?: (mensagem: string) => void;
  className?: string;
}) {
  const [gerando, setGerando] = useState(false);

  async function imprimir() {
    if (gerando) return;
    setGerando(true);
    try {
      const dados = await api.obterParaImpressao(pedido);
      const tituloPeca = dados.titulo.trim() || "Partitura";
      // Mesmo preparo da tela da partitura: título gravado no
      // MusicXML e, fora do Hinário 5, andamento/tonalidade lidos
      // da própria folha.
      const doc = analisar(dados.musicxml);
      editarTitulo(doc, tituloPeca);
      let andamento = dados.andamento;
      let detalhes = dados.detalhes;
      if (!andamento || !detalhes) {
        try {
          if (!andamento) {
            const bpm = eventosDeReproducao(doc).bpm;
            andamento = bpm ? `♩ = ${bpm}` : null;
          }
          if (!detalhes) detalhes = nomeTonalidade(informacoes(doc).fifths);
        } catch {
          // folha sem andamento/tonalidade legíveis: sai só o título
        }
      }
      const pdf = await gerarPdfPartitura(serializar(doc), {
        titulo: tituloPeca,
        autor: dados.autor,
        andamento,
        detalhes,
      });
      baixarPdf(pdf, nomeArquivo(tituloPeca, "pdf"));
      onAviso?.(
        `PDF A4 de “${tituloPeca}” gerado com título no cabeçalho. Abra o arquivo baixado para imprimir ou guardar.`,
      );
    } catch (e) {
      onErro?.(
        e instanceof Error
          ? `Não consegui gerar o PDF: ${e.message}`
          : "Não consegui gerar o PDF neste aparelho.",
      );
    } finally {
      setGerando(false);
    }
  }

  return (
    <button
      type="button"
      disabled={gerando}
      aria-label={`Imprimir / PDF de ${titulo}`}
      title={`Imprimir / PDF — ${titulo}`}
      onClick={(e) => {
        // Imprimir nunca abre o cartão.
        e.stopPropagation();
        void imprimir();
      }}
      className={
        className ??
        "shrink-0 rounded-xl border border-[var(--accent)] p-2.5 text-[var(--accent-strong)] disabled:opacity-40"
      }
    >
      {gerando ? (
        <Loader2 size={17} className="animate-spin" aria-hidden />
      ) : (
        <Printer size={17} aria-hidden />
      )}
    </button>
  );
}
