// Player da transcrição: toca todas as vozes juntas (WebAudio) e avisa,
// a cada instante, quais notas estão soando — a tela pinta o marcador
// nessas notas na folha. Andamento ajustável (slider e bpm digitável),
// busca na linha do tempo, tocar a partir da nota selecionada, timbre
// por voz (cordas sintetizadas, piano ou simples) e silenciar vozes.
import {
forwardRef,
useEffect,
useImperativeHandle,
useMemo,
useRef,
useState,
} from "react";
import {
Gauge,
LocateFixed,
Pause,
Play,
SkipBack,
Square,
Volume2,
VolumeX,
} from "lucide-react";
import type { EventoReproducao } from "./musicxml";
import { BPM_MAX, BPM_MIN, CampoNumerico, limitarBpm } from "./campo-numerico";
import { chaveRef } from "./verovio";

export interface ControlePlayer {
  alternar: () => void;
  parar: () => void;
  tocarDe: (tempos: number, bpm?: number) => void;
  definirBpm: (bpm: number) => void;
}

export interface ConfigEstudoPlayer {
  loopAtivo: boolean;
  loopInicio: number;
  loopFim: number;
  metronomo: boolean;
  contagemEntrada: boolean;
  temposPorCompasso: number;
  progressivo: boolean;
  bpmAlvo: number;
  incremento: number;
  /** voz em destaque (solo suave); null = todas iguais */
  destaqueParte: number | null;
  onRepeticao?: (repeticoes: number, bpm: number) => void;
}

interface Props {
  eventos: EventoReproducao[];
  totalTempos: number;
  /**
   * posição de cada tempo escrito na linha do tempo da reprodução
   * (com as esperas das fermatas), para o metrônomo esperar junto
   */
  batidas?: number[];
  /** acento de cada batida (tempo 1 de cada compasso tocado) */
  batidasAcento?: boolean[];
  /** compassos na ordem tocada, para a contagem acompanhar o ritornelo */
  compassosTocados?: { compasso: number; inicio: number; fim: number }[];
  /** a partitura tem ritornelo ou casa de vez */
  temRepeticoes?: boolean;
  respeitarRepeticoes: boolean;
  onRespeitarRepeticoes: (valor: boolean) => void;
  bpmInicial: number;
  nomesVozes: string[];
  /** início (em tempos) da nota selecionada na folha, se houver */
  inicioSelecionada: number | null;
  rolagemAutomatica: boolean;
  onRolagemAutomatica: (valor: boolean) => void;
  /** notas soando agora (chaves parte:compasso:índice) e posição em tempos */
  onMarcador: (refs: Set<string>, tempos: number) => void;
  estudo?: ConfigEstudoPlayer;
  /** mostra o interruptor do metrônomo no player (modo Tocar) */
  metronomo?: boolean;
  onMetronomo?: (valor: boolean) => void;
}

type Timbre = "cordas" | "piano" | "simples";
type Instrumento = "violino1" | "violino2" | "viola" | "violoncelo";

const ROTULO_INSTRUMENTO: Record<Instrumento, string> = {
  violino1: "Violino 1",
  violino2: "Violino 2",
  viola: "Viola",
  violoncelo: "Violoncelo",
};

/**
 * Instrumento de cordas de cada voz: pelo nome da parte quando ele diz
 * (Violino 1/2, Viola, Violoncelo, ou soprano/contralto/tenor/baixo) e,
 * senão, pela posição — 1 voz é violino; 4 vozes são violino 1,
 * violino 2, viola e violoncelo, nessa ordem.
 */
function instrumentoDaParte(parte: number, nomesVozes: string[]): Instrumento {
  const nome = (nomesVozes[parte] ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  if (/violoncelo|cello|contrabaixo|baixo|bass/.test(nome)) return "violoncelo";
  if (/viola|tenor/.test(nome)) return "viola";
  if (/violino|violin/.test(nome)) {
    return /2|ii|segundo/.test(nome) || parte === 1 ? "violino2" : "violino1";
  }
  if (/soprano/.test(nome)) return "violino1";
  if (/contralto|alto|mezzo/.test(nome)) return "violino2";
  const porPosicao: Instrumento[][] = [
    ["violino1"],
    ["violino1", "violoncelo"],
    ["violino1", "viola", "violoncelo"],
    ["violino1", "violino2", "viola", "violoncelo"],
  ];
  const mapa = porPosicao[Math.min(nomesVozes.length, 4) - 1] ?? porPosicao[3];
  return mapa?.[Math.min(parte, (mapa?.length ?? 1) - 1)] ?? "violino1";
}

/** caráter de cada instrumento na síntese de cordas */
const CARATER: Record<
  Instrumento,
  {
    ataque: number; // segundos até o arco "pegar" a corda
    vibratoHz: number;
    vibratoCents: number;
    corteMult: number; // teto do filtro passa-baixas, em múltiplos da fundamental
    corteMin: number;
    corteMax: number;
    corpoHz: number; // ressonância do corpo do instrumento
    corpoDb: number;
    desafino: number; // cents, para as vozes não soarem idênticas
    ruido: number; // nível do ruído do arco, relativo ao pico
  }
> = {
  violino1: { ataque: 0.045, vibratoHz: 5.4, vibratoCents: 14, corteMult: 6.5, corteMin: 2600, corteMax: 9500, corpoHz: 2900, corpoDb: 4, desafino: 2, ruido: 0.16 },
  violino2: { ataque: 0.055, vibratoHz: 5.1, vibratoCents: 12, corteMult: 5.5, corteMin: 2300, corteMax: 8200, corpoHz: 2600, corpoDb: 3.5, desafino: -3, ruido: 0.14 },
  viola: { ataque: 0.07, vibratoHz: 4.9, vibratoCents: 11, corteMult: 4.6, corteMin: 1800, corteMax: 6500, corpoHz: 1750, corpoDb: 4, desafino: -2, ruido: 0.12 },
  violoncelo: { ataque: 0.09, vibratoHz: 4.6, vibratoCents: 10, corteMult: 5, corteMin: 1200, corteMax: 4800, corpoHz: 850, corpoDb: 5, desafino: 0, ruido: 0.1 },
};

function formatarTempo(segundos: number): string {
  const total = Math.max(0, Math.round(segundos));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export const Player = forwardRef<ControlePlayer, Props>(function Player(
  {
    eventos,
    totalTempos,
    batidas,
    batidasAcento,
    compassosTocados,
    temRepeticoes,
    respeitarRepeticoes,
    onRespeitarRepeticoes,
    bpmInicial,
    nomesVozes,
    inicioSelecionada,
    rolagemAutomatica,
    onRolagemAutomatica,
    onMarcador,
    estudo,
    metronomo,
    onMetronomo,
  },
  refControle,
) {
  const [tocando, setTocando] = useState(false);
  const [posicao, setPosicao] = useState(0);
  const [bpm, setBpm] = useState(() => limitarBpm(bpmInicial));
  const [vozesMudas, setVozesMudas] = useState<Set<number>>(new Set());
  const [contagem, setContagem] = useState<number | null>(null);
  const [repeticoes, setRepeticoes] = useState(0);
  const [opcoesAbertas, setOpcoesAbertas] = useState(false);
  const [timbre, setTimbre] = useState<Timbre>(() => {
    try {
      const salvo = localStorage.getItem("player-timbre");
      return salvo === "piano" || salvo === "simples" ? salvo : "cordas";
    } catch {
      return "cordas";
    }
  });

  const ctxRef = useRef<AudioContext | null>(null);
  const masterRef = useRef<GainNode | null>(null);
  const fontesRef = useRef<Set<AudioScheduledSourceNode>>(new Set());
  const ruidoRef = useRef<AudioBuffer | null>(null);
  const timbreRef = useRef(timbre);
  timbreRef.current = timbre;
  const ancoraRef = useRef({ ctxTempo: 0, tempos: 0 });
  const bpmRef = useRef(limitarBpm(bpmInicial));
  const posicaoRef = useRef(0);
  const tocandoRef = useRef(false);
  const proximoRef = useRef(0);
  const intervaloRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const mudasRef = useRef<Set<number>>(new Set());
  const marcadorRef = useRef(onMarcador);
  marcadorRef.current = onMarcador;
  const ultimaChaveMarcadorRef = useRef("");
  const estudoRef = useRef(estudo);
  estudoRef.current = estudo;
  const repeticoesRef = useRef(0);
  // índice da próxima batida escrita a clicar (ver `batidas`)
  const proximoCliqueRef = useRef(Number.POSITIVE_INFINITY);
  const batidasRef = useRef<number[]>([]);
  const batidasEfetivas = useMemo(
    () =>
      batidas && batidas.length > 0
        ? batidas
        : Array.from({ length: Math.floor(totalTempos) + 1 }, (_, i) => i),
    [batidas, totalTempos],
  );
  batidasRef.current = batidasEfetivas;
  const batidasAcentoRef = useRef<boolean[]>([]);
  batidasAcentoRef.current = batidasAcento ?? [];
  const contagemTimersRef = useRef<number[]>([]);

  const totalCompassos = useMemo(
    () => eventos.reduce((max, e) => Math.max(max, e.compasso + 1), 0),
    [eventos],
  );
  const compassoAtual = useMemo(() => {
    // na ordem tocada: ao voltar pelo ritornelo, a contagem volta junto
    if (compassosTocados && compassosTocados.length > 0) {
      let atual = (compassosTocados[0]?.compasso ?? 0) + 1;
      for (const c of compassosTocados) {
        if (c.inicio <= posicao + 0.001) atual = c.compasso + 1;
        else break;
      }
      return atual;
    }
    let atual = 1;
    for (const e of eventos) {
      if (e.inicio <= posicao + 0.001) atual = e.compasso + 1;
      else break;
    }
    return atual;
  }, [eventos, posicao, compassosTocados]);

  function posicaoAgora(): number {
    const ctx = ctxRef.current;
    if (!ctx || !tocandoRef.current) return posicaoRef.current;
    if (ctx.currentTime < ancoraRef.current.ctxTempo) {
      return ancoraRef.current.tempos;
    }
    const tempos =
      ancoraRef.current.tempos +
      (ctx.currentTime - ancoraRef.current.ctxTempo) * (bpmRef.current / 60);
    return Math.min(totalTempos, Math.max(0, tempos));
  }

  function avisarMarcador(tempos: number) {
    const ativas = new Set<string>();
    for (const e of eventos) {
      if (e.inicio > tempos + 0.001) break;
      if (tempos < e.inicio + e.duracao - 0.001) ativas.add(chaveRef(e.ref));
    }
    const chave = [...ativas].sort().join("|");
    if (chave !== ultimaChaveMarcadorRef.current) {
      ultimaChaveMarcadorRef.current = chave;
      marcadorRef.current(ativas, tempos);
    }
  }

  function limparMarcador() {
    ultimaChaveMarcadorRef.current = "";
    marcadorRef.current(new Set(), posicaoRef.current);
  }

  function pararFontes() {
    for (const fonte of fontesRef.current) {
      try {
        fonte.stop();
      } catch {
        // já parou
      }
    }
    fontesRef.current.clear();
  }

  function pararRelogios() {
    if (intervaloRef.current !== null) {
      window.clearInterval(intervaloRef.current);
      intervaloRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }

  function garantirContexto(): AudioContext | null {
    try {
      if (!ctxRef.current) {
        const AudioCtx =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        const ctx = new AudioCtx();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -18;
        compressor.ratio.value = 6;
        const master = ctx.createGain();
        master.gain.value = 0.9;
        master.connect(compressor).connect(ctx.destination);
        ctxRef.current = ctx;
        masterRef.current = master;
      }
      void ctxRef.current.resume();
      return ctxRef.current;
    } catch {
      return null;
    }
  }

  function bufferRuido(ctx: AudioContext): AudioBuffer {
    if (!ruidoRef.current) {
      const buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const dados = buffer.getChannelData(0);
      for (let i = 0; i < dados.length; i++) dados[i] = Math.random() * 2 - 1;
      ruidoRef.current = buffer;
    }
    return ruidoRef.current;
  }

  function soar(evento: EventoReproducao, quando: number) {
    const ctx = ctxRef.current;
    const master = masterRef.current;
    if (!ctx || !master || evento.midi === null) return;
    const frequencia = 440 * Math.pow(2, (evento.midi - 69) / 12);
    // O som dura exatamente o tempo da nota no andamento vigente:
    // sem piso mínimo (figura curta não estica), sem cauda depois do fim
    // e sem decair no meio (figura longa sustenta até acabar). Notas
    // ligadas já vêm somadas em duracaoAudio, então soam como uma só, e
    // a fermata já vem segurada nela (valor + 3 tempos), então o som segura
    // junto com o marcador e o relógio. Todos os timbres respeitam isso:
    // cada fonte para exatamente em `fim`.
    const duracaoSeg = evento.duracaoAudio * (60 / bpmRef.current);
    const fim = quando + duracaoSeg;
    const liberacao = Math.min(0.06, duracaoSeg * 0.2);
    const ganho = ctx.createGain();
    const destaque = estudoRef.current?.destaqueParte;
    const fatorDestaque = destaque === null || destaque === undefined || destaque === evento.parte ? 1 : 0.16;
    const timbreAtual = timbreRef.current;
    const pico =
      (timbreAtual === "cordas" ? 0.03 + evento.velocidade * 0.13 : 0.04 + evento.velocidade * 0.16) *
      fatorDestaque;
    ganho.connect(master);

    const fontes: AudioScheduledSourceNode[] = [];
    const registrar = (fonte: AudioScheduledSourceNode) => {
      fontes.push(fonte);
      fontesRef.current.add(fonte);
      fonte.onended = () => fontesRef.current.delete(fonte);
      fonte.start(quando);
      fonte.stop(fim);
    };
    const envelope = (ataque: number, acomodacao: number, sustentacao: number) => {
      ganho.gain.setValueAtTime(0.0001, quando);
      ganho.gain.exponentialRampToValueAtTime(pico, quando + ataque);
      ganho.gain.exponentialRampToValueAtTime(sustentacao, quando + acomodacao);
      ganho.gain.setValueAtTime(sustentacao, fim - liberacao);
      ganho.gain.exponentialRampToValueAtTime(0.0001, fim);
    };

    if (timbreAtual === "cordas") {
      // Síntese de arco por instrumento: dente de serra (harmônicos da
      // corda friccionada) por filtro passa-baixas que abre no ataque,
      // ressonância do corpo, vibrato que entra depois do ataque e um
      // fio de ruído de arco. Cada voz tem seu caráter (ver CARATER).
      const carater = CARATER[instrumentoDaParte(evento.parte, nomesVozes)];
      const ataque = Math.min(carater.ataque, duracaoSeg * 0.25);
      const acomodacao = Math.max(ataque * 1.8, Math.min(0.35, duracaoSeg * 0.45));
      envelope(ataque, acomodacao, pico * 0.92);

      const filtro = ctx.createBiquadFilter();
      filtro.type = "lowpass";
      filtro.Q.value = 0.7;
      const corte = Math.min(
        carater.corteMax,
        Math.max(carater.corteMin, frequencia * carater.corteMult),
      );
      filtro.frequency.setValueAtTime(corte * 0.55, quando);
      filtro.frequency.exponentialRampToValueAtTime(
        corte,
        quando + Math.min(ataque * 1.6, duracaoSeg * 0.4),
      );
      filtro.frequency.linearRampToValueAtTime(corte * 0.85, fim - liberacao);
      const corpo = ctx.createBiquadFilter();
      corpo.type = "peaking";
      corpo.frequency.value = carater.corpoHz;
      corpo.Q.value = 1;
      corpo.gain.value = carater.corpoDb;
      filtro.connect(corpo).connect(ganho);

      // vibrato: entra aos poucos, como a mão esquerda depois do ataque
      const vibrato = ctx.createOscillator();
      vibrato.frequency.value = carater.vibratoHz;
      const ganhoVibrato = ctx.createGain();
      ganhoVibrato.gain.setValueAtTime(0, quando);
      ganhoVibrato.gain.linearRampToValueAtTime(
        carater.vibratoCents,
        quando + Math.min(0.45, duracaoSeg * 0.5),
      );
      vibrato.connect(ganhoVibrato);

      const corda = ctx.createOscillator();
      corda.type = "sawtooth";
      corda.frequency.value = frequencia;
      corda.detune.value = carater.desafino;
      ganhoVibrato.connect(corda.detune);
      corda.connect(filtro);
      registrar(corda);

      // segunda corda levemente desafinada, bem mais baixa: calor
      const corda2 = ctx.createOscillator();
      corda2.type = "sawtooth";
      corda2.frequency.value = frequencia;
      corda2.detune.value = carater.desafino + 5;
      ganhoVibrato.connect(corda2.detune);
      const ganhoCorda2 = ctx.createGain();
      ganhoCorda2.gain.value = 0.28;
      corda2.connect(ganhoCorda2).connect(filtro);
      registrar(corda2);

      // fundamental senoidal: corpo grave, sobretudo viola e violoncelo
      const fundo = ctx.createOscillator();
      fundo.type = "sine";
      fundo.frequency.value = frequencia;
      fundo.detune.value = carater.desafino;
      ganhoVibrato.connect(fundo.detune);
      const ganhoFundo = ctx.createGain();
      ganhoFundo.gain.value = 0.3;
      fundo.connect(ganhoFundo).connect(ganho);
      registrar(fundo);
      registrar(vibrato);

      // ruído do arco: forte no ataque, fio fino na sustentação
      const ruido = ctx.createBufferSource();
      ruido.buffer = bufferRuido(ctx);
      ruido.loop = true;
      const banda = ctx.createBiquadFilter();
      banda.type = "bandpass";
      banda.frequency.value = Math.min(6000, Math.max(1200, frequencia * 4));
      banda.Q.value = 0.8;
      const ganhoRuido = ctx.createGain();
      const picoRuido = pico * carater.ruido;
      ganhoRuido.gain.setValueAtTime(0.0001, quando);
      ganhoRuido.gain.linearRampToValueAtTime(picoRuido, quando + ataque * 0.8);
      ganhoRuido.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, picoRuido * 0.25),
        quando + acomodacao,
      );
      ganhoRuido.gain.setValueAtTime(
        Math.max(0.0001, picoRuido * 0.25),
        fim - liberacao,
      );
      ganhoRuido.gain.linearRampToValueAtTime(0.0001, fim);
      ruido.connect(banda).connect(ganhoRuido).connect(ganho);
      registrar(ruido);
      return;
    }

    if (timbreAtual === "piano") {
      // Piano sintetizado: ataque rápido, harmônicos senoidais e
      // decaimento até um fio de sustentação que só acaba no fim da nota
      const ataque = Math.min(0.006, duracaoSeg * 0.1);
      const acomodacao = Math.min(0.45, duracaoSeg * 0.65);
      envelope(ataque, acomodacao, pico * 0.3);
      [1, 0.5, 0.25, 0.12].forEach((nivel, i) => {
        const harmonico = ctx.createOscillator();
        harmonico.type = "sine";
        harmonico.frequency.value = frequencia * (i + 1);
        const ganhoHarmonico = ctx.createGain();
        ganhoHarmonico.gain.value = nivel;
        harmonico.connect(ganhoHarmonico).connect(ganho);
        registrar(harmonico);
      });
      return;
    }

    // simples: o som original, triângulo + oitava
    const ataque = Math.min(0.025, duracaoSeg * 0.12);
    const acomodacao = Math.min(0.3, duracaoSeg * 0.35);
    envelope(ataque, acomodacao, pico * 0.88);
    const fundamental = ctx.createOscillator();
    fundamental.type = "triangle";
    fundamental.frequency.value = frequencia;
    fundamental.connect(ganho);
    registrar(fundamental);
    const oitava = ctx.createOscillator();
    oitava.type = "sine";
    oitava.frequency.value = frequencia * 2;
    const ganhoOitava = ctx.createGain();
    ganhoOitava.gain.value = 0.18;
    oitava.connect(ganhoOitava).connect(ganho);
    registrar(oitava);
  }

  function clique(quando: number, acento: boolean) {
    const ctx = ctxRef.current; const master = masterRef.current;
    if (!ctx || !master) return;
    const osc = ctx.createOscillator(); const ganho = ctx.createGain();
    osc.type = "sine"; osc.frequency.value = acento ? 1568 : 1047;
    ganho.gain.setValueAtTime(acento ? 0.22 : 0.13, quando);
    ganho.gain.exponentialRampToValueAtTime(0.0001, quando + 0.07);
    osc.connect(ganho).connect(master);
    fontesRef.current.add(osc);
    osc.onended = () => fontesRef.current.delete(osc);
    osc.start(quando); osc.stop(quando + 0.08);
  }

  function agendar() {
    const ctx = ctxRef.current;
    if (!ctx) return;
    const horizonte = posicaoAgora() + 0.18 * (bpmRef.current / 60);
    while (proximoRef.current < eventos.length) {
      const evento = eventos[proximoRef.current];
      if (!evento || evento.inicio > horizonte) break;
      proximoRef.current += 1;
      if (
        evento.pausa ||
        evento.duracaoAudio <= 0 ||
        mudasRef.current.has(evento.parte)
      ) {
        continue;
      }
      const quando =
        ancoraRef.current.ctxTempo +
        (evento.inicio - ancoraRef.current.tempos) * (60 / bpmRef.current);
      soar(evento, Math.max(ctx.currentTime, quando));
    }
    const cfg = estudoRef.current;
    if (cfg?.metronomo && tocandoRef.current) {
      const tpc = Math.max(1, cfg.temposPorCompasso);
      // cliques nos tempos escritos, já mapeados para a reprodução:
      // durante a espera da fermata o metrônomo espera junto e retoma
      // no tempo seguinte, com o acento do compasso no lugar
      const limite =
        cfg.loopAtivo && cfg.loopFim > cfg.loopInicio
          ? cfg.loopFim
          : totalTempos;
      while (proximoCliqueRef.current < batidasRef.current.length) {
        const indiceBatida = proximoCliqueRef.current;
        const tempoClique = batidasRef.current[indiceBatida];
        if (tempoClique === undefined || tempoClique > horizonte) break;
        // batida do fim do loop (ou da peça) não clica: quem clica é o
        // recomeço do loop; sem avançar o índice, desligar o loop no
        // meio não perde o clique
        if (tempoClique >= limite - 0.001) break;
        proximoCliqueRef.current += 1;
        const quando = ancoraRef.current.ctxTempo +
          (tempoClique - ancoraRef.current.tempos) * (60 / bpmRef.current);
        if (quando >= ctx.currentTime - 0.02) {
          const acento = batidasAcentoRef.current[indiceBatida];
          const resto = indiceBatida % tpc;
          clique(
            Math.max(ctx.currentTime, quando),
            acento ?? (resto < 0.001 || tpc - resto < 0.001),
          );
        }
      }
    }
  }

  /** aponta o metrônomo para a primeira batida escrita a partir de `tempos` */
  function definirProximoClique(tempos: number) {
    const indice = batidasRef.current.findIndex((b) => b >= tempos - 0.001);
    proximoCliqueRef.current =
      indice < 0 ? Number.POSITIVE_INFINITY : indice;
  }

  function tique() {
    const tempos = posicaoAgora();
    posicaoRef.current = tempos;
    setPosicao(tempos);
    avisarMarcador(tempos);
    const cfg = estudoRef.current;
    if (cfg?.loopAtivo && cfg.loopFim > cfg.loopInicio && tempos >= cfg.loopFim - 0.001) {
      repeticoesRef.current += 1;
      setRepeticoes(repeticoesRef.current);
      let novoBpm = bpmRef.current;
      if (cfg.progressivo && bpmRef.current < cfg.bpmAlvo) {
        novoBpm = Math.min(cfg.bpmAlvo, bpmRef.current + Math.max(1, cfg.incremento));
      }
      cfg.onRepeticao?.(repeticoesRef.current, novoBpm);
      tocar(cfg.loopInicio, novoBpm, true);
      return;
    }
    if (tempos >= totalTempos - 0.001) {
      encerrarNoFim();
      return;
    }
    rafRef.current = requestAnimationFrame(tique);
  }

  function encerrarNoFim() {
    pararRelogios();
    pararFontes();
    tocandoRef.current = false;
    setTocando(false);
    posicaoRef.current = totalTempos;
    setPosicao(totalTempos);
    limparMarcador();
  }

  function posicionar(tempos: number) {
    const alvo = Math.min(totalTempos, Math.max(0, tempos));
    pararFontes();
    posicaoRef.current = alvo;
    setPosicao(alvo);
    proximoRef.current = eventos.findIndex((e) => e.inicio >= alvo - 0.001);
    if (proximoRef.current < 0) proximoRef.current = eventos.length;
    definirProximoClique(alvo);
    const ctx = ctxRef.current;
    if (tocandoRef.current && ctx) {
      ancoraRef.current = { ctxTempo: ctx.currentTime, tempos: alvo };
    }
    ultimaChaveMarcadorRef.current = "__forcar__";
    avisarMarcador(alvo);
  }

  function tocar(deTempos?: number, bpmNovo?: number, ehLoop = false) {
    const ctx = garantirContexto();
    if (!ctx || totalTempos <= 0) return;
    if (bpmNovo !== undefined) {
      const preso = limitarBpm(bpmNovo);
      bpmRef.current = preso;
      setBpm(preso);
    }
    let inicio = deTempos ?? posicaoRef.current;
    const cfg = estudoRef.current;
    if (!ehLoop && cfg?.loopAtivo && deTempos === undefined) inicio = cfg.loopInicio;
    if (inicio >= totalTempos - 0.01) inicio = 0;
    pararFontes();
    for (const t of contagemTimersRef.current) window.clearTimeout(t);
    contagemTimersRef.current = [];
    setContagem(null);
    // contagem de entrada: 1 compasso de cliques antes de começar
    let atraso = 0.06;
    if (cfg?.contagemEntrada && (cfg.loopAtivo || deTempos !== undefined) && !ehLoop) {
      const tpc = Math.max(1, Math.round(cfg.temposPorCompasso));
      atraso = tpc * (60 / bpmRef.current) + 0.06;
      for (let i = 0; i < tpc; i++) {
        clique(ctx.currentTime + 0.06 + i * (60 / bpmRef.current), i === 0);
        const restante = tpc - i;
        contagemTimersRef.current.push(window.setTimeout(() => setContagem(restante), i * (60 / bpmRef.current) * 1000));
      }
      contagemTimersRef.current.push(window.setTimeout(() => setContagem(null), atraso * 1000));
    }
    posicaoRef.current = inicio;
    setPosicao(inicio);
    proximoRef.current = eventos.findIndex((e) => e.inicio >= inicio - 0.001);
    if (proximoRef.current < 0) proximoRef.current = eventos.length;
    ancoraRef.current = { ctxTempo: ctx.currentTime + atraso, tempos: inicio };
    definirProximoClique(inicio);
    tocandoRef.current = true;
    setTocando(true);
    pararRelogios();
    agendar();
    intervaloRef.current = window.setInterval(agendar, 30);
    rafRef.current = requestAnimationFrame(tique);
  }

  function pausar() {
    const tempos = posicaoAgora();
    posicaoRef.current = tempos;
    setPosicao(tempos);
    pararRelogios();
    pararFontes();
    tocandoRef.current = false;
    setTocando(false);
    // o marcador fica na nota onde pausou
    ultimaChaveMarcadorRef.current = "__forcar__";
    avisarMarcador(tempos);
  }

  function parar() {
    for (const t of contagemTimersRef.current) window.clearTimeout(t);
    contagemTimersRef.current = [];
    setContagem(null);
    repeticoesRef.current = 0;
    setRepeticoes(0);
    pararRelogios();
    pararFontes();
    tocandoRef.current = false;
    setTocando(false);
    posicaoRef.current = 0;
    setPosicao(0);
    proximoRef.current = 0;
    limparMarcador();
  }

  function alternar() {
    if (tocandoRef.current) pausar();
    else tocar();
  }

  useImperativeHandle(refControle, () => ({
    alternar, parar,
    tocarDe: (tempos, bpmNovo) => { repeticoesRef.current = 0; setRepeticoes(0); tocar(tempos, bpmNovo); },
    definirBpm: (novo) => mudarBpm(novo),
  }));

  // partitura editada ou trocada: a linha do tempo mudou, recomeça do zero
  useEffect(() => {
    parar();
    setBpm(limitarBpm(bpmInicial));
    bpmRef.current = limitarBpm(bpmInicial);
    setVozesMudas(new Set());
    mudasRef.current = new Set();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventos]);

  useEffect(
    () => () => {
      pararRelogios();
      pararFontes();
      limparMarcador();
      void ctxRef.current?.close().catch(() => undefined);
      ctxRef.current = null;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  function mudarBpm(novo: number) {
    const valor = limitarBpm(novo);
    if (tocandoRef.current && ctxRef.current) {
      const tempos = posicaoAgora();
      posicaoRef.current = tempos;
      ancoraRef.current = {
        ctxTempo: ctxRef.current.currentTime,
        tempos,
      };
    }
    bpmRef.current = valor;
    setBpm(valor);
  }

  function alternarVoz(parte: number) {
    setVozesMudas((antes) => {
      const novas = new Set(antes);
      if (novas.has(parte)) novas.delete(parte);
      else novas.add(parte);
      mudasRef.current = novas;
      return novas;
    });
  }

  const segundosPosicao = posicao * (60 / bpm);
  const segundosTotal = totalTempos * (60 / bpm);

  return (
    <div
      aria-label="Player da transcrição"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/95 p-3 shadow-2xl backdrop-blur"
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => posicionar(0)}
          aria-label="Voltar ao início"
          title="Voltar ao início"
          className="rounded-full border border-[var(--border)] p-2.5"
        >
          <SkipBack size={18} aria-hidden />
        </button>
        <button
          type="button"
          onClick={alternar}
          aria-label={tocando ? "Pausar a reprodução" : "Tocar a transcrição"}
          title={tocando ? "Pausar (Espaço)" : "Tocar (Espaço)"}
          className="rounded-full bg-[var(--accent)] p-3.5 text-[var(--on-accent)] shadow-lg transition-transform active:scale-95"
        >
          {tocando ? (
            <Pause size={22} aria-hidden />
          ) : (
            <Play size={22} aria-hidden className="translate-x-[1px]" />
          )}
        </button>
        <button
          type="button"
          onClick={parar}
          aria-label="Parar a reprodução"
          title="Parar"
          className="rounded-full border border-[var(--border)] p-2.5"
        >
          <Square size={16} aria-hidden />
        </button>

        <div className="min-w-0 flex-1 px-1">
          <label className="sr-only" htmlFor="posicao-player">
            Posição da reprodução
          </label>
          <input
            id="posicao-player"
            type="range"
            min={0}
            max={Math.max(0.01, totalTempos)}
            step={0.01}
            value={Math.min(posicao, totalTempos)}
            onChange={(e) => posicionar(Number(e.target.value))}
            className="w-full accent-[var(--accent)]"
          />
          <div className="flex items-baseline justify-between text-xs text-[var(--dim)]">
            <span>
              {formatarTempo(segundosPosicao)} / {formatarTempo(segundosTotal)}
            </span>
            <span aria-live="off">
              Compasso {compassoAtual} de {totalCompassos}
              {contagem !== null ? ` · contagem ${contagem}…` : tocando ? " · tocando" : posicao > 0 ? " · pausado" : ""}
              {estudo?.loopAtivo ? ` · loop ×${repeticoes}` : ""}
            </span>
          </div>
        </div>

        <button
          type="button"
          aria-expanded={opcoesAbertas}
          onClick={() => setOpcoesAbertas((v) => !v)}
          className="shrink-0 rounded-full border border-[var(--border)] px-3 py-2 text-sm font-medium sm:hidden"
        >
          Opções
        </button>
        <button
          type="button"
          disabled={inicioSelecionada === null}
          onClick={() =>
            inicioSelecionada !== null && tocar(inicioSelecionada)
          }
          title="Tocar a partir da nota selecionada na folha"
          className="hidden shrink-0 items-center gap-1.5 rounded-full border border-[var(--accent)] px-3 py-2 text-sm font-medium text-[var(--accent-strong)] disabled:opacity-40 sm:inline-flex"
        >
          <LocateFixed size={16} aria-hidden />
          Da nota selecionada
        </button>
      </div>

      <div className={`mt-2 flex-wrap items-center gap-x-4 gap-y-2 sm:flex ${opcoesAbertas ? "flex" : "hidden"}`}>
        <div className="flex items-center gap-2">
          <Gauge size={16} aria-hidden className="text-[var(--dim)]" />
          <label htmlFor="andamento-player" className="text-sm">
            Andamento
          </label>
          <button
            type="button"
            aria-label="Diminuir o andamento"
            onClick={() => mudarBpm(bpm - 4)}
            className="rounded-lg border border-[var(--border)] px-2 py-1 text-sm"
          >
            −
          </button>
          <input
            id="andamento-player"
            type="range"
            min={BPM_MIN}
            max={BPM_MAX}
            step={1}
            value={bpm}
            onChange={(e) => mudarBpm(Number(e.target.value))}
            className="w-16 accent-[var(--accent)] sm:w-32"
          />
          <button
            type="button"
            aria-label="Aumentar o andamento"
            onClick={() => mudarBpm(bpm + 4)}
            className="rounded-lg border border-[var(--border)] px-2 py-1 text-sm"
          >
            +
          </button>
          <CampoNumerico
            valor={bpm}
            onValor={mudarBpm}
            min={BPM_MIN}
            max={BPM_MAX}
            rotulo="Andamento exato em bpm"
            className="w-16 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-center text-sm font-medium"
          />
          <span className="hidden text-sm font-medium sm:inline">bpm</span>
        </div>

        <div className="flex items-center gap-1.5" aria-label="Timbre do player">
          <span className="text-sm">Timbre</span>
          {(
            [
              ["cordas", "Cordas"],
              ["piano", "Piano"],
              ["simples", "Simples"],
            ] as [Timbre, string][]
          ).map(([valor, rotulo]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={timbre === valor}
              title={
                valor === "cordas"
                  ? "Violino 1, violino 2, viola e violoncelo, um timbre por voz"
                  : valor === "piano"
                    ? "Piano sintetizado em todas as vozes"
                    : "Som simples original"
              }
              onClick={() => {
                setTimbre(valor);
                try {
                  localStorage.setItem("player-timbre", valor);
                } catch {
                  // sem armazenamento neste aparelho: vale nesta tela
                }
              }}
              className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                timbre === valor
                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                  : "border border-[var(--border)] text-[var(--dim)]"
              }`}
            >
              {rotulo}
            </button>
          ))}
        </div>

        {nomesVozes.length > 1 && (
          <div
            className="flex flex-wrap items-center gap-1.5"
            aria-label="Vozes do player"
          >
            {nomesVozes.map((nome, parte) => {
              const muda = vozesMudas.has(parte);
              return (
                <button
                  key={parte}
                  type="button"
                  aria-pressed={!muda}
                  title={
                    muda
                      ? `Voltar a ouvir ${nome}`
                      : `Silenciar ${nome} no player (timbre de ${ROTULO_INSTRUMENTO[instrumentoDaParte(parte, nomesVozes)].toLowerCase()} nas cordas)`
                  }
                  onClick={() => alternarVoz(parte)}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                    muda
                      ? "border border-[var(--border)] text-[var(--dim)] line-through"
                      : "bg-[color-mix(in_srgb,var(--accent)_16%,transparent)] text-[var(--accent-strong)]"
                  }`}
                >
                  {muda ? (
                    <VolumeX size={13} aria-hidden />
                  ) : (
                    <Volume2 size={13} aria-hidden />
                  )}
                  {nome}
                </button>
              );
            })}
          </div>
        )}

        {temRepeticoes && (
          <label
            className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--accent-strong)]"
            title="Ligado: ao chegar no ritornelo final :|, volta ao inicial |: (ou ao início da peça), repete o número de vezes definido e pula a casa 1 na última passagem. Desligado: toca reto, como escrito."
          >
            <input
              type="checkbox"
              checked={respeitarRepeticoes}
              onChange={(e) => {
                onRespeitarRepeticoes(e.target.checked);
                e.target.blur();
              }}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Respeitar repetições
          </label>
        )}
        {onMetronomo && (
          <label
            className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--accent-strong)]"
            title="Clique nos tempos do andamento, com acento no tempo 1 de cada compasso; espera junto na fermata"
          >
            <input
              type="checkbox"
              checked={Boolean(metronomo)}
              onChange={(e) => {
                onMetronomo(e.target.checked);
                e.target.blur();
              }}
              className="h-4 w-4 accent-[var(--accent)]"
            />
            Metrônomo
          </label>
        )}
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs text-[var(--dim)]">
          <input
            type="checkbox"
            checked={rolagemAutomatica}
            onChange={(e) => {
              onRolagemAutomatica(e.target.checked);
              e.target.blur();
            }}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          Acompanhar na folha
        </label>
        <button
          type="button"
          disabled={inicioSelecionada === null}
          onClick={() =>
            inicioSelecionada !== null && tocar(inicioSelecionada)
          }
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)] px-3 py-1.5 text-xs font-medium text-[var(--accent-strong)] disabled:opacity-40 sm:hidden"
        >
          <LocateFixed size={14} aria-hidden />
          Da nota selecionada
        </button>
      </div>
    </div>
  );
});
