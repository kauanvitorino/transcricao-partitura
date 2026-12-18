// Imprimir / salvar em PDF: gera um PDF A4 de verdade no aparelho.
//
// O Verovio desenha a partitura paginada em A4 (um SVG por página);
// cada página é rasterizada num canvas com o cabeçalho (título, autor,
// andamento) desenhado por cima, vira JPEG e entra num PDF montado à
// mão (imagem DCTDecode por página). Não usa window.print, que não
// funciona dentro do aplicativo: o botão baixa o PDF pronto para
// imprimir ou guardar.

import { desenharParaImpressao } from "./verovio";

export interface CabecalhoImpressao {
  titulo: string;
  /** autor/compositor, quando conhecido (ex.: peça do Hinário 5) */
  autor?: string | null;
  /** andamento legível, ex.: "♩ = 72" ou "BPM 60–72" */
  andamento?: string | null;
  /** linha menor sob o título: tonalidade, ocasião, expressão… */
  detalhes?: string | null;
}

// A4 a ~220 dpi: nítido para imprimir, arquivo leve.
const LARGURA_PX = 1820;
const ALTURA_PX = Math.round((LARGURA_PX * 297) / 210);

function carregarImagemSvg(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(
      new Blob([svg], { type: "image/svg+xml;charset=utf-8" }),
    );
    const imagem = new Image();
    imagem.onload = () => {
      URL.revokeObjectURL(url);
      resolve(imagem);
    };
    imagem.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Não consegui preparar a folha para o PDF neste aparelho."));
    };
    imagem.src = url;
  });
}

function desenharCabecalho(
  ctx: CanvasRenderingContext2D,
  cabecalho: CabecalhoImpressao,
  pagina: number,
  totalPaginas: number,
) {
  const margem = LARGURA_PX * 0.085;
  ctx.fillStyle = "#111111";
  ctx.textBaseline = "alphabetic";
  if (pagina === 1) {
    ctx.textAlign = "center";
    ctx.font = `bold ${Math.round(LARGURA_PX * 0.034)}px Georgia, "Times New Roman", serif`;
    const titulo = cabecalho.titulo.trim() || "Partitura";
    // encolhe o título se for comprido demais para a folha
    let tamanho = LARGURA_PX * 0.034;
    while (
      ctx.measureText(titulo).width > LARGURA_PX - margem * 2 &&
      tamanho > LARGURA_PX * 0.016
    ) {
      tamanho *= 0.92;
      ctx.font = `bold ${Math.round(tamanho)}px Georgia, "Times New Roman", serif`;
    }
    ctx.fillText(titulo, LARGURA_PX / 2, ALTURA_PX * 0.052);
    if (cabecalho.detalhes) {
      ctx.font = `${Math.round(LARGURA_PX * 0.016)}px Georgia, "Times New Roman", serif`;
      ctx.fillStyle = "#444444";
      ctx.fillText(cabecalho.detalhes, LARGURA_PX / 2, ALTURA_PX * 0.074);
      ctx.fillStyle = "#111111";
    }
    ctx.font = `${Math.round(LARGURA_PX * 0.018)}px Georgia, "Times New Roman", serif`;
    if (cabecalho.andamento) {
      ctx.textAlign = "left";
      ctx.fillText(cabecalho.andamento, margem, ALTURA_PX * 0.096);
    }
    if (cabecalho.autor) {
      ctx.textAlign = "right";
      ctx.fillText(cabecalho.autor, LARGURA_PX - margem, ALTURA_PX * 0.096);
    }
  } else {
    ctx.textAlign = "left";
    ctx.font = `italic ${Math.round(LARGURA_PX * 0.015)}px Georgia, "Times New Roman", serif`;
    ctx.fillStyle = "#444444";
    ctx.fillText(cabecalho.titulo.trim() || "Partitura", margem, ALTURA_PX * 0.045);
  }
  if (totalPaginas > 1) {
    ctx.textAlign = "center";
    ctx.font = `${Math.round(LARGURA_PX * 0.015)}px Georgia, "Times New Roman", serif`;
    ctx.fillStyle = "#444444";
    ctx.fillText(
      `${pagina} / ${totalPaginas}`,
      LARGURA_PX / 2,
      ALTURA_PX * 0.972,
    );
  }
}

async function paginaParaJpeg(
  svg: string,
  cabecalho: CabecalhoImpressao,
  pagina: number,
  totalPaginas: number,
): Promise<Uint8Array> {
  const imagem = await carregarImagemSvg(svg);
  const canvas = document.createElement("canvas");
  canvas.width = LARGURA_PX;
  canvas.height = ALTURA_PX;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não consegui preparar a folha para o PDF neste aparelho.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, LARGURA_PX, ALTURA_PX);
  ctx.drawImage(imagem, 0, 0, LARGURA_PX, ALTURA_PX);
  desenharCabecalho(ctx, cabecalho, pagina, totalPaginas);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.92),
  );
  if (!blob) throw new Error("Não consegui gerar o PDF neste aparelho.");
  return new Uint8Array(await blob.arrayBuffer());
}

/** Monta o PDF (A4) com uma imagem JPEG de página inteira por folha. */
export function montarPdf(paginasJpeg: Uint8Array[]): Blob {
  const codificador = new TextEncoder();
  const partes: Uint8Array[] = [];
  const deslocamentos: number[] = [];
  let tamanho = 0;
  const empurrar = (dados: Uint8Array) => {
    partes.push(dados);
    tamanho += dados.length;
  };
  const texto = (s: string) => empurrar(codificador.encode(s));
  const objeto = (numero: number, corpo: () => void) => {
    deslocamentos[numero] = tamanho;
    texto(`${numero} 0 obj\n`);
    corpo();
    texto("\nendobj\n");
  };

  texto("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n");
  const totalPaginas = paginasJpeg.length;
  // 1 catálogo, 2 páginas, depois por página: página, conteúdo, imagem
  objeto(1, () => texto("<< /Type /Catalog /Pages 2 0 R >>"));
  const filhos = paginasJpeg
    .map((_, i) => `${3 + i * 3} 0 R`)
    .join(" ");
  objeto(2, () =>
    texto(`<< /Type /Pages /Kids [${filhos}] /Count ${totalPaginas} >>`),
  );
  paginasJpeg.forEach((jpeg, i) => {
    const paginaObj = 3 + i * 3;
    const conteudoObj = paginaObj + 1;
    const imagemObj = paginaObj + 2;
    objeto(paginaObj, () =>
      texto(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] ` +
          `/Resources << /XObject << /Folha ${imagemObj} 0 R >> >> ` +
          `/Contents ${conteudoObj} 0 R >>`,
      ),
    );
    const desenho = "q 595.28 0 0 841.89 0 0 cm /Folha Do Q";
    objeto(conteudoObj, () => {
      texto(`<< /Length ${desenho.length} >>\nstream\n${desenho}\nendstream`);
    });
    objeto(imagemObj, () => {
      texto(
        `<< /Type /XObject /Subtype /Image /Width ${LARGURA_PX} /Height ${ALTURA_PX} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode ` +
          `/Length ${jpeg.length} >>\nstream\n`,
      );
      empurrar(jpeg);
      texto("\nendstream");
    });
  });

  const totalObjetos = 2 + totalPaginas * 3;
  const inicioXref = tamanho;
  texto(`xref\n0 ${totalObjetos + 1}\n`);
  texto("0000000000 65535 f \n");
  for (let n = 1; n <= totalObjetos; n++) {
    texto(`${String(deslocamentos[n] ?? 0).padStart(10, "0")} 00000 n \n`);
  }
  texto(
    `trailer\n<< /Size ${totalObjetos + 1} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`,
  );

  const tudo = new Uint8Array(tamanho);
  let posicao = 0;
  for (const parte of partes) {
    tudo.set(parte, posicao);
    posicao += parte.length;
  }
  return new Blob([tudo], { type: "application/pdf" });
}

/** Gera o PDF A4 da partitura aberta, com cabeçalho e paginação. */
export async function gerarPdfPartitura(
  musicxml: string,
  cabecalho: CabecalhoImpressao,
): Promise<Blob> {
  const svgs = await desenharParaImpressao(musicxml);
  const jpegs: Uint8Array[] = [];
  for (const [i, svg] of svgs.entries()) {
    jpegs.push(await paginaParaJpeg(svg, cabecalho, i + 1, svgs.length));
  }
  return montarPdf(jpegs);
}
