// Leitura de PDF no aparelho: abre o arquivo com o pdf.js (embutido no
// pacote unpdf, já que o pdfjs-dist direto não passou na revisão de
// pacotes), gera miniaturas para escolher as páginas e renderiza as
// páginas escolhidas em imagens boas para o motor OMR. O PDF em si nunca
// sai do aparelho — só as imagens das páginas escolhidas são enviadas,
// e são apagadas depois da transcrição, como a foto.

import { bytesToBase64 } from "@hatch/space-sdk/client";
import type { PDFDocumentProxy } from "unpdf/pdfjs";

/** Limite prático de páginas por PDF (1 a 2 minutos de motor por página). */
export const LIMITE_PAGINAS_PDF = 10;
/** Teto do arquivo aceito, para não travar o aparelho ao abrir. */
export const LIMITE_BYTES_PDF = 50 * 1024 * 1024;

export interface PaginaPdf {
  /** número da página no PDF, contando de 1 */
  numero: number;
  /** miniatura em data URL, ou null se a página não renderizou */
  miniatura: string | null;
  largura: number;
  altura: number;
}

export interface PdfAberto {
  nome: string;
  totalPaginas: number;
  paginas: PaginaPdf[];
  /** documento aberto, para renderizar as páginas escolhidas */
  documento: PDFDocumentProxy;
}

export function ehPdf(arquivo: File): boolean {
  return (
    arquivo.type === "application/pdf" ||
    arquivo.name.toLowerCase().endsWith(".pdf")
  );
}

function mensagemErroPdf(erro: unknown): string {
  const nome = erro instanceof Error ? erro.name : "";
  const mensagem = erro instanceof Error ? erro.message : "";
  if (nome === "PasswordException" || /password/i.test(mensagem)) {
    return "Este PDF está protegido por senha. Remova a senha (ou exporte uma cópia sem proteção) e envie de novo.";
  }
  if (nome === "InvalidPDFException" || /invalid pdf/i.test(mensagem)) {
    return "Não consegui abrir este arquivo: ele não parece um PDF válido, ou está corrompido.";
  }
  return "Não consegui abrir este PDF neste aparelho. Tente exportar o arquivo de novo ou enviar fotos das páginas.";
}

async function renderizarPagina(
  documento: PDFDocumentProxy,
  numero: number,
  escalaAlvo: (largura: number, altura: number) => number,
): Promise<HTMLCanvasElement> {
  const pagina = await documento.getPage(numero);
  try {
    const base = pagina.getViewport({ scale: 1 });
    const escala = escalaAlvo(base.width, base.height);
    const viewport = pagina.getViewport({ scale: escala });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    // Fundo branco: página transparente viraria preto no JPEG.
    await pagina.render({ canvas, viewport, background: "#ffffff" }).promise;
    return canvas;
  } finally {
    pagina.cleanup();
  }
}

/**
 * Abre o PDF e gera as miniaturas de todas as páginas.
 * Lança Error com mensagem em português para senha/corrupção/sem páginas.
 */
export async function abrirPdf(
  arquivo: File,
  aoProgresso?: (feitas: number, total: number) => void,
): Promise<PdfAberto> {
  if (arquivo.size > LIMITE_BYTES_PDF) {
    throw new Error(
      `Este PDF tem ${(arquivo.size / 1024 / 1024).toFixed(0)} MB, acima do limite de ${LIMITE_BYTES_PDF / 1024 / 1024} MB. Envie um arquivo menor ou fotos das páginas.`,
    );
  }
  const { getDocumentProxy } = await import("unpdf");
  let documento: PDFDocumentProxy;
  try {
    const dados = new Uint8Array(await arquivo.arrayBuffer());
    documento = await getDocumentProxy(dados, {
      // Recursos do pdf.js servidos junto do aplicativo (a plataforma
      // copia a pasta ao ver este caminho no pacote; a versão no caminho
      // é a do pdfjs-dist que acompanha o SDK).
      cMapUrl: "./assets/pdfjs/5.4.624/cmaps/",
      cMapPacked: true,
      standardFontDataUrl: "./assets/pdfjs/5.4.624/standard_fonts/",
      wasmUrl: "./assets/pdfjs/5.4.624/wasm/",
    });
  } catch (erro) {
    throw new Error(mensagemErroPdf(erro));
  }
  const total = documento.numPages;
  if (!total || total < 1) {
    await documento.loadingTask.destroy().catch(() => undefined);
    throw new Error("Este PDF não tem páginas legíveis para transcrever.");
  }
  const paginas: PaginaPdf[] = [];
  for (let numero = 1; numero <= total; numero++) {
    try {
      const canvas = await renderizarPagina(documento, numero, (largura) =>
        Math.min(360 / largura, 2),
      );
      paginas.push({
        numero,
        miniatura: canvas.toDataURL("image/jpeg", 0.72),
        largura: canvas.width,
        altura: canvas.height,
      });
    } catch {
      paginas.push({ numero, miniatura: null, largura: 0, altura: 0 });
    }
    aoProgresso?.(numero, total);
  }
  if (paginas.every((p) => p.miniatura === null)) {
    await documento.loadingTask.destroy().catch(() => undefined);
    throw new Error(
      "Não consegui desenhar nenhuma página deste PDF. Ele pode estar protegido ou corrompido; tente exportar de novo ou enviar fotos das páginas.",
    );
  }
  return { nome: arquivo.name, totalPaginas: total, paginas, documento };
}

/**
 * Renderiza uma página em resolução boa para o OMR (lado maior perto de
 * 2600 px, como a foto) e devolve o JPEG em base64.
 */
export async function paginaParaTranscrever(
  pdf: PdfAberto,
  numero: number,
): Promise<{ base64: string; extensao: "jpg" }> {
  const canvas = await renderizarPagina(pdf.documento, numero, (largura, altura) => {
    const maior = Math.max(largura, altura);
    // Mira 2600 px no lado maior, sem ampliar página minúscula além de 5x.
    return Math.min(2600 / maior, 5);
  });
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) {
    throw new Error(`Não consegui preparar a página ${numero} neste aparelho.`);
  }
  return {
    base64: bytesToBase64(new Uint8Array(await blob.arrayBuffer())),
    extensao: "jpg",
  };
}

export async function fecharPdf(pdf: PdfAberto | null): Promise<void> {
  if (!pdf) return;
  await pdf.documento.loadingTask.destroy().catch(() => undefined);
}

/** Nome do PDF sem a extensão, para título das transcrições. */
export function nomeSemExtensao(nome: string): string {
  return nome.replace(/\.pdf$/i, "").trim() || "Partitura do PDF";
}
