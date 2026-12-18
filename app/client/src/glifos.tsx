// Ícones musicais da toolbox desenhados com os MESMOS glifos da
// folha (fonte Bravura que o Verovio usa na transcrição — caminhos
// em glifos-bravura.ts, extraídos do SVG do próprio Verovio).
// Figura de som é composta como na partitura: cabeça + haste +
// bandeirola; pausa é o glifo de silêncio da fonte. Nada de desenho
// à mão nem símbolo Unicode de fonte do sistema, que ficava
// esquisito e não batia com a folha.
//
// Coordenadas em unidades da fonte (espaço da pauta = 250), y para
// cima dentro da tela; o grupo interno vira para o SVG.
import type { ReactNode } from "react";
import { GLIFOS_BRAVURA } from "./glifos-bravura";

type Caixa = [number, number, number, number];

/** Tela SVG em unidades da fonte, altura fixa e largura pela caixa. */
function Tela({
  caixa,
  tamanho = 32,
  larguraMaxima,
  children,
}: {
  caixa: Caixa;
  tamanho?: number;
  larguraMaxima?: number;
  children: ReactNode;
}) {
  const [minX, minY, maxX, maxY] = caixa;
  const larguraCaixa = Math.max(1, maxX - minX);
  const alturaCaixa = Math.max(1, maxY - minY);
  const largura = Math.min(
    larguraMaxima ?? tamanho * 2.2,
    Math.max(10, (tamanho * larguraCaixa) / alturaCaixa),
  );
  return (
    <svg
      width={largura}
      height={tamanho}
      viewBox={`${minX} ${-maxY} ${larguraCaixa} ${alturaCaixa}`}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden
      className="shrink-0"
    >
      <g transform="scale(1,-1)" fill="currentColor">
        {children}
      </g>
    </svg>
  );
}

function caminho(codigo: string, x = 0, y = 0, escala = 1) {
  const glifo = GLIFOS_BRAVURA[codigo];
  if (!glifo) return null;
  return (
    <path
      key={`${codigo}-${x}-${y}-${escala}`}
      d={glifo.d}
      transform={`translate(${x} ${y}) scale(${escala})`}
    />
  );
}

/** Um glifo da fonte (acidente, clave, articulação, ornamento…). */
export function Glifo({
  codigo,
  tamanho = 30,
}: {
  codigo: string;
  tamanho?: number;
}) {
  const glifo = GLIFOS_BRAVURA[codigo];
  if (!glifo) return null;
  const [minX, minY, maxX, maxY] = glifo.caixa;
  const folga = 30;
  return (
    <Tela
      caixa={[minX - folga, minY - folga, maxX + folga, maxY + folga]}
      tamanho={tamanho}
    >
      {caminho(codigo)}
    </Tela>
  );
}

const CABECA: Record<string, string> = {
  whole: "E0A2",
  half: "E0A3",
  quarter: "E0A4",
  eighth: "E0A4",
  "16th": "E0A4",
  "32nd": "E0A4",
};
const BANDEIROLA: Record<string, string> = {
  eighth: "E240",
  "16th": "E242",
  "32nd": "E244",
};
const PAUSA: Record<string, string> = {
  whole: "E4E3",
  half: "E4E4",
  quarter: "E4E5",
  eighth: "E4E6",
  "16th": "E4E7",
  "32nd": "E4E8",
};
// haste como na folha: 25 de largura, 875 de comprimento (3,5 espaços)
const HASTE_X = 283;
const HASTE_TOPO = 875;

function pontosDeAumento(x: number, y: number, pontos: number) {
  // ponto da folha: círculo de raio 50 ao lado da cabeça
  return (
    <>
      {pontos > 0 && <circle cx={x} cy={y} r={50} />}
      {pontos > 1 && <circle cx={x + 280} cy={y} r={50} />}
    </>
  );
}

/**
 * Figura de som (semibreve…fusa) composta dos glifos da folha:
 * cabeça + haste + bandeirola. `pontos` só para a prévia do
 * modificador ponto de aumento — ponto não é figura e não entra
 * na fileira de valores.
 */
export function GlifoFigura({
  figura,
  pontos = 0,
  tamanho = 34,
}: {
  figura: string;
  pontos?: number;
  tamanho?: number;
}) {
  const cabeca = CABECA[figura] ?? "E0A4";
  const bandeirola = BANDEIROLA[figura];
  const semHaste = figura === "whole";
  const larguraFigura = semHaste ? 405 : bandeirola ? 556 : 314;
  const topo = semHaste ? 170 : figura === "32nd" ? 1090 : 920;
  const caixa: Caixa = [
    -40,
    -190,
    larguraFigura + (pontos > 0 ? 190 : 40) + (pontos > 1 ? 280 : 0),
    topo,
  ];
  return (
    <Tela caixa={caixa} tamanho={tamanho}>
      {caminho(cabeca)}
      {!semHaste && (
        <rect x={HASTE_X} y={0} width={25} height={HASTE_TOPO} />
      )}
      {bandeirola && caminho(bandeirola, 280, HASTE_TOPO)}
      {pontosDeAumento(larguraFigura + 125, 0, pontos)}
    </Tela>
  );
}

/** Figura de silêncio: o glifo de pausa da própria folha. */
export function GlifoPausa({
  figura,
  pontos = 0,
  tamanho = 34,
}: {
  figura: string;
  pontos?: number;
  tamanho?: number;
}) {
  const codigo = PAUSA[figura] ?? "E4E5";
  const glifo = GLIFOS_BRAVURA[codigo];
  const [minX, minY, maxX, maxY] = glifo?.caixa ?? [0, -250, 300, 250];
  const comLinha = figura === "whole" || figura === "half";
  const caixa: Caixa = [
    minX - (comLinha ? 90 : 40),
    Math.min(minY, -190) - 20,
    maxX + (pontos > 0 ? 240 : comLinha ? 90 : 40) + (pontos > 1 ? 280 : 0),
    Math.max(maxY, 190) + 20,
  ];
  return (
    <Tela caixa={caixa} tamanho={tamanho}>
      {comLinha && (
        <rect x={minX - 80} y={-9} width={maxX - minX + 160} height={18} />
      )}
      {caminho(codigo)}
      {pontosDeAumento(maxX + 140, 0, pontos)}
    </Tela>
  );
}

/** Acorde: uma haste com duas cabeças, glifos da folha. */
export function GlifoAcorde({ tamanho = 34 }: { tamanho?: number }) {
  return (
    <Tela caixa={[-40, -190, 360, 1420]} tamanho={tamanho}>
      {caminho("E0A4", 0, 0)}
      {caminho("E0A4", 0, 500)}
      <rect x={HASTE_X} y={0} width={25} height={1375} />
    </Tela>
  );
}

/**
 * Apojatura como na folha e no material de ornamentos: nota
 * pequena ligada à nota real (mínima). Curta/breve = colcheia
 * pequena COM corte na haste; real/longa = semínima pequena SEM
 * corte, roubando valor da nota real.
 */
export function GlifoApojatura({
  curta,
  tamanho = 34,
}: {
  curta: boolean;
  tamanho?: number;
}) {
  const escala = 0.62;
  const graceY = 250;
  const hasteX = HASTE_X * escala;
  const hasteTopo = graceY + HASTE_TOPO * escala;
  const realX = 560;
  return (
    <Tela caixa={[-60, -760, realX + 460, hasteTopo + 80]} tamanho={tamanho}>
      {/* nota pequena */}
      {caminho("E0A4", 0, graceY, escala)}
      <rect
        x={hasteX}
        y={graceY}
        width={25 * escala}
        height={HASTE_TOPO * escala}
      />
      {curta && caminho("E240", 280 * escala, hasteTopo, escala)}
      {curta && (
        <line
          x1={hasteX - 80}
          y1={hasteTopo - 320}
          x2={hasteX + 160}
          y2={hasteTopo - 80}
          stroke="currentColor"
          strokeWidth={26}
        />
      )}
      {/* ligadura da apojatura para a nota real */}
      <path
        d={`M 90 ${graceY - 170} Q ${(90 + realX + 150) / 2} ${graceY - 330} ${realX + 150} -170`}
        fill="none"
        stroke="currentColor"
        strokeWidth={22}
      />
      {/* nota real: mínima com haste para baixo */}
      {caminho("E0A3", realX, 0)}
      <rect x={realX} y={-700} width={25} height={700} />
    </Tela>
  );
}

/** Ligadura de valor / arco de frase: a curva como desenhada na folha. */
export function GlifoLigadura({
  frase = false,
  apagar = false,
  tamanho = 30,
}: {
  frase?: boolean;
  apagar?: boolean;
  tamanho?: number;
}) {
  const largura = frase ? 760 : 560;
  const altura = frase ? 330 : 230;
  return (
    <Tela caixa={[-40, -altura - 60, largura + 40, 120]} tamanho={tamanho}>
      <path
        d={`M 0 0 Q ${largura / 2} ${-altura * 2} ${largura} 0 Q ${largura / 2} ${-altura * 2 + 90} 0 0 Z`}
      />
      {apagar && (
        <g stroke="currentColor" strokeWidth={42} strokeLinecap="round">
          <line x1={largura / 2 - 90} y1={-altura / 2 - 90} x2={largura / 2 + 90} y2={-altura / 2 + 90} />
          <line x1={largura / 2 - 90} y1={-altura / 2 + 90} x2={largura / 2 + 90} y2={-altura / 2 - 90} />
        </g>
      )}
    </Tela>
  );
}

/** Glissando: linha ondulada como na folha. */
export function GlifoGlissando({ tamanho = 30 }: { tamanho?: number }) {
  return (
    <Tela caixa={[-40, -260, 800, 260]} tamanho={tamanho}>
      <path
        d="M 0 0 q 95 190 190 0 t 190 0 t 190 0 t 190 0"
        fill="none"
        stroke="currentColor"
        strokeWidth={34}
      />
    </Tela>
  );
}

/** Regulador crescendo/diminuendo: as duas linhas da folha. */
export function GlifoRegulador({
  tipo,
  tamanho = 30,
}: {
  tipo: "crescendo" | "diminuendo";
  tamanho?: number;
}) {
  const abertura = 190;
  const comprimento = 780;
  const [x1, x2] =
    tipo === "crescendo" ? [0, comprimento] : [comprimento, 0];
  return (
    <Tela caixa={[-40, -abertura - 60, comprimento + 40, abertura + 60]} tamanho={tamanho}>
      <g stroke="currentColor" strokeWidth={30}>
        <line x1={x1} y1={0} x2={x2} y2={abertura} />
        <line x1={x1} y1={0} x2={x2} y2={-abertura} />
      </g>
    </Tela>
  );
}

/** Feixe: colcheias unidas pelo travessão ou com bandeirolas. */
export function GlifoFeixe({
  unir,
  tamanho = 34,
}: {
  unir: boolean;
  tamanho?: number;
}) {
  const segundaX = 620;
  return (
    <Tela caixa={[-40, -190, segundaX + 600, 960]} tamanho={tamanho}>
      {caminho("E0A4", 0, 0)}
      {caminho("E0A4", segundaX, 0)}
      <rect x={HASTE_X} y={0} width={25} height={HASTE_TOPO} />
      <rect x={segundaX + HASTE_X} y={0} width={25} height={HASTE_TOPO} />
      {unir ? (
        <rect
          x={HASTE_X}
          y={HASTE_TOPO - 125}
          width={segundaX}
          height={125}
        />
      ) : (
        <>
          {caminho("E240", 280, HASTE_TOPO)}
          {caminho("E240", segundaX + 280, HASTE_TOPO)}
        </>
      )}
    </Tela>
  );
}

/** Direção da haste: nota com haste para cima ou para baixo. */
export function GlifoHaste({
  cima,
  tamanho = 34,
}: {
  cima: boolean;
  tamanho?: number;
}) {
  return cima ? (
    <Tela caixa={[-40, -190, 360, 920]} tamanho={tamanho}>
      {caminho("E0A4", 0, 0)}
      <rect x={HASTE_X} y={0} width={25} height={HASTE_TOPO} />
    </Tela>
  ) : (
    <Tela caixa={[-40, -920, 360, 190]} tamanho={tamanho}>
      {caminho("E0A4", 0, 0)}
      <rect x={0} y={-HASTE_TOPO} width={25} height={HASTE_TOPO} />
    </Tela>
  );
}

/** Acidente de cortesia: sustenido entre parênteses, glifos da folha. */
export function GlifoCortesia({ tamanho = 32 }: { tamanho?: number }) {
  return (
    <Tela caixa={[-40, -400, 560, 420]} tamanho={tamanho}>
      {caminho("E26A", 0, 0)}
      {caminho("E262", 162, 0)}
      {caminho("E26B", 358, 0)}
    </Tela>
  );
}

/** Arpejo: linha ondulada vertical; reverso com seta para baixo. */
export function GlifoArpejo({
  reverso = false,
  tamanho = 32,
}: {
  reverso?: boolean;
  tamanho?: number;
}) {
  return (
    <Tela caixa={[-140, -560, 200, 560]} tamanho={tamanho}>
      <path
        d="M 0 520 q 130 -65 0 -130 q -130 -65 0 -130 q 130 -65 0 -130 q -130 -65 0 -130 q 130 -65 0 -130 q -130 -65 0 -130 q 130 -65 0 -130 q -130 -65 0 -130"
        fill="none"
        stroke="currentColor"
        strokeWidth={36}
      />
      {reverso && (
        <path d="M -95 -400 L 95 -400 L 0 -560 Z" />
      )}
    </Tela>
  );
}

/** Dinâmica: o glifo pré-composto da fonte (ppp…fz), como na folha. */
const CODIGO_DINAMICA: Record<string, string> = {
  ppp: "E52A",
  pp: "E52B",
  p: "E520",
  mp: "E52C",
  mf: "E52D",
  f: "E522",
  ff: "E52F",
  fff: "E530",
  sfz: "E539",
  fp: "E534",
  sf: "E536",
  sfp: "E537",
  rfz: "E53D",
  fz: "E535",
};

export function GlifoDinamica({
  valor,
  tamanho = 28,
}: {
  valor: string;
  tamanho?: number;
}) {
  const codigo = CODIGO_DINAMICA[valor];
  if (!codigo) return <>{valor}</>;
  return <Glifo codigo={codigo} tamanho={tamanho} />;
}
