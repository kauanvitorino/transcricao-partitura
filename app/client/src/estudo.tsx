// Página de Estudo (violino): loop com metrônomo/contagem, andamento
// progressivo, drone e afinador, destaque de voz, marcações,
// transposição, gravação para comparar e diário de estudo.
import { useEffect, useRef, useState } from "react";
import {
BookOpenCheck,
Circle,
Gauge,
Guitar,
Mic,
PenLine,
Play,
Repeat,
Square,
Timer,
Trash2,
TriangleAlert,
Volume2,
} from "lucide-react";
import { nomeNota, nomeTonalidade, tonicaDaArmadura, type MarcacaoInfo, type TipoMarcacao } from "./musicxml";
import { BPM_MAX, BPM_MIN, CampoNumerico } from "./campo-numerico";

export interface SessaoEstudo {
  id: number; partituraId: number | null; titulo: string; trecho: string;
  minutos: number; bpmAlcancado: number | null; nota: string | null; createdAt: string;
}
export interface TrechoDificil {
  id: number; partituraId: number | null; titulo: string;
  compassoInicio: number; compassoFim: number; nota: string | null; createdAt: string;
}

interface Props {
  titulo: string;
  fifths: number;
  totalCompassos: number;
  nomesVozes: string[];
  notaSelecionadaRotulo: string | null;
  compassoSelecionado: number | null;
  marcacoes: MarcacaoInfo[];
  onMarcacao: (tipo: TipoMarcacao, valor: string) => void;
  onRemoverMarcacao: (m: MarcacaoInfo) => void;
  onTranspor: (semitons: number) => void;
  transposicaoTotal: number;
  onVoltarOriginal: () => void;
  loopInicio: number; loopFim: number;
  onLoop: (inicio: number, fim: number) => void;
  loopAtivo: boolean; onLoopAtivo: (v: boolean) => void;
  metronomo: boolean; onMetronomo: (v: boolean) => void;
  contagem: boolean; onContagem: (v: boolean) => void;
  progressivo: boolean; onProgressivo: (v: boolean) => void;
  bpmInicial: number; onBpmInicial: (v: number) => void;
  bpmAlvo: number; onBpmAlvo: (v: number) => void;
  incremento: number; onIncremento: (v: number) => void;
  repeticoes: number; bpmAtual: number | null;
  onIniciarLoop: () => void;
  onPararPlayer: () => void;
  destaqueParte: number | null; onDestaque: (v: number | null) => void;
  sessoes: SessaoEstudo[]; trechos: TrechoDificil[];
  onRegistrarSessao: (minutos: number, bpm: number | null, nota: string) => void;
  onExcluirSessao: (id: number) => void;
  onMarcarTrecho: (nota: string) => void;
  onExcluirTrecho: (id: number) => void;
  onUsarTrecho: (inicio: number, fim: number) => void;
  salvandoDiario: boolean;
}

const CORDAS = [
  { nome: "Sol (4ª corda)", midi: 55, rotulo: "Sol 3 · 196 Hz" },
  { nome: "Ré (3ª corda)", midi: 62, rotulo: "Ré 4 · 294 Hz" },
  { nome: "Lá (2ª corda)", midi: 69, rotulo: "Lá 4 · 440 Hz" },
  { nome: "Mi (1ª corda)", midi: 76, rotulo: "Mi 5 · 659 Hz" },
];

function freq(midi: number) { return 440 * Math.pow(2, (midi - 69) / 12); }

const rotuloMarcacao: Record<MarcacaoInfo["tipo"], string> = {
  dedilhado: "Dedilhado", "arcada-baixo": "Arcada para baixo ⊓",
  "arcada-cima": "Arcada para cima ∨", respiracao: "Respiração", texto: "Anotação",
};

export function PainelEstudo(props: Props) {
  const [drone, setDrone] = useState<{ rotulo: string; stop: () => void } | null>(null);
  const [quinta, setQuinta] = useState(false);
  const [textoMarcacao, setTextoMarcacao] = useState("");
  const [gravando, setGravando] = useState(false);
  const [gravacoes, setGravacoes] = useState<{ id: number; url: string; quando: string }[]>([]);
  const [erroMic, setErroMic] = useState<string | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const [cronometro, setCronometro] = useState(0);
  const [cronometroRodando, setCronometroRodando] = useState(false);
  const [minutosManual, setMinutosManual] = useState("");
  const [notaSessao, setNotaSessao] = useState("");
  const [notaTrecho, setNotaTrecho] = useState("");

  useEffect(() => {
    if (!cronometroRodando) return;
    const t = setInterval(() => setCronometro((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [cronometroRodando]);

  useEffect(() => () => { drone?.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function tocarDrone(midi: number, rotulo: string) {
    if (drone?.rotulo === rotulo) { drone.stop(); setDrone(null); return; }
    drone?.stop();
    try {
      const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const ganho = ctx.createGain(); ganho.gain.value = 0.12;
      ganho.connect(ctx.destination);
      const oscs = [0, 12].map((oitava, i) => {
        const o = ctx.createOscillator();
        o.type = i === 0 ? "triangle" : "sine";
        o.frequency.value = freq(midi + oitava);
        const g = ctx.createGain(); g.gain.value = i === 0 ? 1 : 0.25;
        o.connect(g).connect(ganho); o.start();
        return o;
      });
      setDrone({ rotulo, stop: () => { oscs.forEach((o) => { try { o.stop(); } catch { /* fim */ } }); void ctx.close().catch(() => undefined); } });
    } catch { setErroMic("Áudio não disponível neste aparelho."); }
  }

  async function alternarGravacao() {
    if (gravando) { recorderRef.current?.stop(); return; }
    setErroMic(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        setGravando(false);
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        setGravacoes((g) => [{ id: Date.now(), url: URL.createObjectURL(blob), quando: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) }, ...g]);
      };
      recorderRef.current = rec;
      rec.start();
      setGravando(true);
    } catch {
      setErroMic("Não consegui acessar o microfone. Autorize o microfone para este app nas permissões do aparelho/navegador e tente de novo. A gravação fica só nesta tela, não é enviada nem salva.");
    }
  }

  const tonica = tonicaDaArmadura(props.fifths);
  const minutosCronometro = Math.max(1, Math.round(cronometro / 60));
  const totalMinutos = props.sessoes.reduce((a, s) => a + s.minutos, 0);

  const cartao = "rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)]";
  const botao = "rounded-lg border border-[var(--border)] px-3 py-2 text-sm font-medium";
  const botaoAtivo = "rounded-lg bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-[var(--on-accent)]";
  const campo = "w-20 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-2 text-center";

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {/* Loop + progressivo */}
      <section className={cartao} aria-label="Loop de trecho e andamento progressivo">
        <h3 className="flex items-center gap-2 font-serif text-lg"><Repeat size={19} aria-hidden className="text-[var(--accent)]" /> Loop de trecho</h3>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">Compasso inicial
            <input type="number" min={1} max={props.totalCompassos} value={props.loopInicio} className={`${campo} mt-1 block`}
              onChange={(e) => props.onLoop(Math.max(1, Number(e.target.value) || 1), props.loopFim)} />
          </label>
          <label className="text-sm">Compasso final
            <input type="number" min={1} max={props.totalCompassos} value={props.loopFim} className={`${campo} mt-1 block`}
              onChange={(e) => props.onLoop(props.loopInicio, Math.max(1, Number(e.target.value) || 1))} />
          </label>
          {props.compassoSelecionado !== null && (
            <button type="button" className={botao} onClick={() => props.onLoop(props.compassoSelecionado ?? 1, props.compassoSelecionado ?? 1)}>
              Usar compasso da nota selecionada ({props.compassoSelecionado})
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm">
          {([
            ["Repetir em loop", props.loopAtivo, props.onLoopAtivo],
            ["Metrônomo", props.metronomo, props.onMetronomo],
            ["Contagem de entrada (1 compasso)", props.contagem, props.onContagem],
            ["Andamento progressivo", props.progressivo, props.onProgressivo],
          ] as [string, boolean, (v: boolean) => void][]).map(([rotulo, valor, setter]) => (
            <label key={rotulo} className="flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={valor} className="h-4 w-4 accent-[var(--accent)]"
                onChange={(e) => { setter(e.target.checked); e.target.blur(); }} />
              {rotulo}
            </label>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">BPM inicial
            <CampoNumerico valor={props.bpmInicial} onValor={props.onBpmInicial} min={BPM_MIN} max={BPM_MAX}
              rotulo="BPM inicial do loop" className={`${campo} mt-1 block`} />
          </label>
          <label className="text-sm">BPM alvo
            <CampoNumerico valor={props.bpmAlvo} onValor={props.onBpmAlvo} min={BPM_MIN} max={BPM_MAX}
              rotulo="BPM alvo do andamento progressivo" className={`${campo} mt-1 block`} disabled={!props.progressivo} />
          </label>
          <label className="text-sm">Sobe por repetição
            <CampoNumerico valor={props.incremento} onValor={props.onIncremento} min={1} max={30}
              rotulo="Quanto o andamento sobe por repetição, em bpm" className={`${campo} mt-1 block`} disabled={!props.progressivo} />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" className={botaoAtivo} onClick={props.onIniciarLoop}>
            <Play size={16} aria-hidden className="mr-1 inline" /> Tocar o trecho{props.loopAtivo ? " em loop" : ""}
          </button>
          <button type="button" className={botao} onClick={props.onPararPlayer}>
            <Square size={15} aria-hidden className="mr-1 inline" /> Parar
          </button>
          <span role="status" className="text-sm text-[var(--dim)]">
            Repetições: {props.repeticoes}{props.bpmAtual ? ` · andamento atual ${props.bpmAtual} bpm` : ""}
          </span>
        </div>
        <p className="mt-2 text-xs text-[var(--dim)]">Com o progressivo ligado, cada volta do loop sobe o andamento até o alvo. O marcador na folha acompanha as notas. Ritornelo dentro do trecho é respeitado (com “Respeitar repetições” ligado no player): o trecho repete por dentro, com as casas certas. Se um ritornelo apontar para fora do trecho escolhido, o loop não sai dele — repete só a parte de dentro. Com “Respeitar repetições” desligado, toca reto, como escrito, casas em sequência.</p>
      </section>

      {/* Voz em destaque */}
      {props.nomesVozes.length > 1 && (
        <section className={cartao} aria-label="Estudo por voz">
          <h3 className="flex items-center gap-2 font-serif text-lg"><Volume2 size={19} aria-hidden className="text-[var(--accent)]" /> Estudo por voz</h3>
          <p className="mt-1 text-sm text-[var(--dim)]">Destaque: a voz escolhida soa cheia e as demais bem baixinhas, para pegar a sua linha no conjunto. Silenciar voz continua nos chips do player.</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" aria-pressed={props.destaqueParte === null} className={props.destaqueParte === null ? botaoAtivo : botao} onClick={() => props.onDestaque(null)}>Todas iguais</button>
            {props.nomesVozes.map((nome, i) => (
              <button key={i} type="button" aria-pressed={props.destaqueParte === i} className={props.destaqueParte === i ? botaoAtivo : botao} onClick={() => props.onDestaque(i)}>
                Destacar {nome}
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Drone + afinador */}
      <section className={cartao} aria-label="Drone de afinação e afinador de cordas soltas">
        <h3 className="flex items-center gap-2 font-serif text-lg"><Guitar size={19} aria-hidden className="text-[var(--accent)]" /> Drone e afinador</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">Tonalidade: {nomeTonalidade(props.fifths)}. Drone contínuo da tônica ({tonica.nome}) para afinar de ouvido junto com o player.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={drone?.rotulo === "tonica"} className={drone?.rotulo === "tonica" ? botaoAtivo : botao}
            onClick={() => tocarDrone(tonica.midi + (quinta ? 7 : 0), "tonica")}>
            {drone?.rotulo === "tonica" ? "Parar drone" : `Drone ${quinta ? "da quinta" : "da tônica"} (${nomeNota(tonica.passo, tonica.alteracao, 3).replace(/ 3$/, "")}${quinta ? " + quinta" : ""})`}
          </button>
          <label className="flex cursor-pointer items-center gap-1.5 text-sm">
            <input type="checkbox" checked={quinta} className="h-4 w-4 accent-[var(--accent)]"
              onChange={(e) => { setQuinta(e.target.checked); e.target.blur(); }} />
            Quinta em vez da tônica
          </label>
        </div>
        <p className="mt-3 text-sm font-medium">Cordas soltas do violino (tom de referência contínuo)</p>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {CORDAS.map((corda) => (
            <button key={corda.midi} type="button" aria-pressed={drone?.rotulo === corda.nome}
              className={drone?.rotulo === corda.nome ? botaoAtivo : botao}
              onClick={() => tocarDrone(corda.midi, corda.nome)}>
              {corda.nome}<span className="block text-xs opacity-80">{corda.rotulo}</span>
            </button>
          ))}
        </div>
      </section>

      {/* Marcações */}
      <section className={cartao} aria-label="Marcações de estudo">
        <h3 className="flex items-center gap-2 font-serif text-lg"><PenLine size={19} aria-hidden className="text-[var(--accent)]" /> Marcações de estudo</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {props.notaSelecionadaRotulo
            ? <>Aplicam na nota selecionada: <strong className="text-[var(--text)]">{props.notaSelecionadaRotulo}</strong>. Salvam junto com a transcrição e vão no MusicXML.</>
            : "Toque numa nota da folha para selecionar e marcar."}
        </p>
        <p className="mt-3 text-sm font-medium">Dedilhado</p>
        <div className="mt-1 flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4].map((d) => (
            <button key={d} type="button" disabled={!props.notaSelecionadaRotulo} className={`${botao} disabled:opacity-40`}
              aria-label={`Dedilhado ${d}${d === 0 ? " (corda solta)" : ""}`}
              onClick={() => props.onMarcacao("dedilhado", String(d))}>{d}{d === 0 ? " solta" : ""}</button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" disabled={!props.notaSelecionadaRotulo} className={`${botao} disabled:opacity-40`} onClick={() => props.onMarcacao("arcada-baixo", "⊓")}>⊓ Arcada para baixo</button>
          <button type="button" disabled={!props.notaSelecionadaRotulo} className={`${botao} disabled:opacity-40`} onClick={() => props.onMarcacao("arcada-cima", "∨")}>∨ Arcada para cima</button>
          <button type="button" disabled={!props.notaSelecionadaRotulo} className={`${botao} disabled:opacity-40`} onClick={() => props.onMarcacao("respiracao", "respiração")}>Respiração</button>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="anotacao-estudo">Anotação livre</label>
          <input id="anotacao-estudo" value={textoMarcacao} maxLength={120} placeholder="Anotação livre (ex.: 3ª posição)"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
            onChange={(e) => setTextoMarcacao(e.target.value)} />
          <button type="button" disabled={!props.notaSelecionadaRotulo || !textoMarcacao.trim()} className={`${botao} disabled:opacity-40`}
            onClick={() => { props.onMarcacao("texto", textoMarcacao.trim()); setTextoMarcacao(""); }}>
            Anotar na nota
          </button>
        </div>
        {props.marcacoes.length > 0 && (
          <ul className="mt-3 max-h-48 divide-y divide-[var(--border)] overflow-y-auto">
            {props.marcacoes.map((m, i) => (
              <li key={i} className="flex items-center gap-2 py-1.5 text-sm">
                <span className="flex-1">Compasso {m.ref.compasso + 1} · {rotuloMarcacao[m.tipo]}{m.tipo === "dedilhado" || m.tipo === "texto" ? `: ${m.valor}` : ""}</span>
                <button type="button" aria-label={`Remover marcação do compasso ${m.ref.compasso + 1}`} className="rounded-lg border border-[var(--border)] px-2 py-1.5" onClick={() => props.onRemoverMarcacao(m)}>
                  <Trash2 size={15} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Transposição */}
      <section className={cartao} aria-label="Transposição">
        <h3 className="flex items-center gap-2 font-serif text-lg"><Gauge size={19} aria-hidden className="text-[var(--accent)]" /> Transposição</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          Sobe/baixa a peça inteira, com a armadura atualizada.
          {props.transposicaoTotal !== 0 && <> Transposta <strong className="text-[var(--text)]">{props.transposicaoTotal > 0 ? "+" : ""}{props.transposicaoTotal} semitons</strong> do original.</>}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          {([[-12, "− oitava"], [-7, "− quinta"], [-5, "− quarta"], [-2, "− tom"], [-1, "− semitom"], [1, "+ semitom"], [2, "+ tom"], [5, "+ quarta"], [7, "+ quinta"], [12, "+ oitava"]] as [number, string][]).map(([semi, rotulo]) => (
            <button key={semi} type="button" className={botao} onClick={() => props.onTranspor(semi)}>{rotulo}</button>
          ))}
          {props.transposicaoTotal !== 0 && (
            <button type="button" className={botaoAtivo} onClick={props.onVoltarOriginal}>Voltar ao original</button>
          )}
        </div>
        <p className="mt-2 text-xs text-[var(--dim)]">A transposição edita a partitura salva (desfazer com Ctrl+Z no modo Editar também vale). “Voltar ao original” restaura a versão de antes da primeira transposição desta abertura.</p>
      </section>

      {/* Gravar e comparar */}
      <section className={cartao} aria-label="Gravar e comparar">
        <h3 className="flex items-center gap-2 font-serif text-lg"><Mic size={19} aria-hidden className="text-[var(--accent)]" /> Gravar e comparar</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">Grave você tocando (com o loop junto, se quiser) e ouça a gravação ao lado do player. Sem análise automática de afinação nesta fase; a gravação fica só nesta tela.</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" aria-pressed={gravando} className={gravando ? "rounded-lg bg-[var(--erro)] px-3 py-2 text-sm font-semibold text-white" : botaoAtivo} onClick={() => void alternarGravacao()}>
            {gravando ? <><Square size={15} aria-hidden className="mr-1 inline" /> Parar gravação</> : <><Circle size={15} aria-hidden className="mr-1 inline" /> Gravar do microfone</>}
          </button>
          <button type="button" className={botao} onClick={props.onIniciarLoop}>Tocar trecho no player</button>
        </div>
        {gravando && <p role="status" className="pulsando mt-2 text-sm font-medium text-[var(--erro)]">Gravando… toque agora.</p>}
        {erroMic && <p role="alert" className="mt-2 flex items-start gap-2 text-sm"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-[var(--erro)]" />{erroMic}</p>}
        {gravacoes.length > 0 && (
          <ul className="mt-3 flex flex-col gap-3">
            {gravacoes.map((g) => (
              <li key={g.id}>
                <p className="text-sm font-medium">Gravação das {g.quando}</p>
                <audio controls src={g.url} className="mt-1 w-full" aria-label={`Ouvir gravação das ${g.quando}`} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Diário */}
      <section className={cartao} aria-label="Diário de estudo">
        <h3 className="flex items-center gap-2 font-serif text-lg"><BookOpenCheck size={19} aria-hidden className="text-[var(--accent)]" /> Diário de estudo</h3>
        <p className="mt-1 text-sm text-[var(--dim)]">
          {props.sessoes.length === 0 ? "Nenhuma sessão registrada ainda." : `${props.sessoes.length} sessões · ${totalMinutos} minutos no total.`}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--surface-2)] px-3 py-2 font-mono text-sm">
            <Timer size={16} aria-hidden />
            {String(Math.floor(cronometro / 60)).padStart(2, "0")}:{String(cronometro % 60).padStart(2, "0")}
          </span>
          <button type="button" className={botao} onClick={() => setCronometroRodando((r) => !r)}>
            {cronometroRodando ? "Pausar cronômetro" : cronometro > 0 ? "Continuar cronômetro" : "Iniciar cronômetro"}
          </button>
          {cronometro > 0 && <button type="button" className={botao} onClick={() => { setCronometro(0); setCronometroRodando(false); }}>Zerar</button>}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm">Minutos
            <input type="number" min={1} max={1440} placeholder={String(minutosCronometro)} value={minutosManual} className={`${campo} mt-1 block`}
              onChange={(e) => setMinutosManual(e.target.value)} />
          </label>
          <label className="min-w-0 flex-1 text-sm">Nota da sessão (opcional)
            <input value={notaSessao} maxLength={500} placeholder="Ex.: arcada do compasso 5 melhorou" className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              onChange={(e) => setNotaSessao(e.target.value)} />
          </label>
          <button type="button" disabled={props.salvandoDiario} className={`${botaoAtivo} disabled:opacity-40`}
            onClick={() => {
              const minutos = Number(minutosManual) > 0 ? Number(minutosManual) : minutosCronometro;
              props.onRegistrarSessao(minutos, props.bpmAtual ?? props.bpmInicial, notaSessao.trim());
              setNotaSessao(""); setMinutosManual(""); setCronometro(0); setCronometroRodando(false);
            }}>
            Registrar sessão (compassos {props.loopInicio}–{props.loopFim})
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">Trecho difícil (compassos {props.loopInicio}–{props.loopFim})
            <input value={notaTrecho} maxLength={500} placeholder="Por que é difícil? (opcional)" className="mt-1 block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
              onChange={(e) => setNotaTrecho(e.target.value)} />
          </label>
          <button type="button" disabled={props.salvandoDiario} className={`${botao} disabled:opacity-40`}
            onClick={() => { props.onMarcarTrecho(notaTrecho.trim()); setNotaTrecho(""); }}>
            Marcar para revisão
          </button>
        </div>
        {props.trechos.length > 0 && (
          <>
            <p className="mt-3 text-sm font-medium">Trechos para revisar</p>
            <ul className="mt-1 divide-y divide-[var(--border)]">
              {props.trechos.map((t) => (
                <li key={t.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1"><strong>{t.titulo}</strong> · compassos {t.compassoInicio}–{t.compassoFim}{t.nota ? ` · ${t.nota}` : ""}</span>
                  <button type="button" className={botao} onClick={() => props.onUsarTrecho(t.compassoInicio, t.compassoFim)}>Estudar</button>
                  <button type="button" aria-label={`Remover trecho difícil ${t.compassoInicio} a ${t.compassoFim}`} className="rounded-lg border border-[var(--border)] px-2 py-2" onClick={() => props.onExcluirTrecho(t.id)}>
                    <Trash2 size={15} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        {props.sessoes.length > 0 && (
          <>
            <p className="mt-3 text-sm font-medium">Histórico</p>
            <ul className="mt-1 max-h-64 divide-y divide-[var(--border)] overflow-y-auto">
              {props.sessoes.map((s) => (
                <li key={s.id} className="flex items-center gap-2 py-2 text-sm">
                  <span className="flex-1">
                    <strong>{s.titulo}</strong> · {s.trecho} · {s.minutos} min{s.bpmAlcancado ? ` · até ${s.bpmAlcancado} bpm` : ""}
                    <span className="block text-xs text-[var(--dim)]">{new Date(s.createdAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}{s.nota ? ` · ${s.nota}` : ""}</span>
                  </span>
                  <button type="button" aria-label="Excluir sessão do diário" className="rounded-lg border border-[var(--border)] px-2 py-2" onClick={() => props.onExcluirSessao(s.id)}>
                    <Trash2 size={15} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
