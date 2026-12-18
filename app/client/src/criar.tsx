import { useState } from "react";
import { FilePlus2, Loader2 } from "lucide-react";
import { nomeTonalidade, type ConfigPartituraNova, type PautaNova } from "./musicxml";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";

const FIELDS = actionFields<typeof Actions>();

// Criar partitura nova do zero: pautas/claves, armadura, fórmula,
// andamento e compassos. A folha nasce com pausas tempo a tempo e
// abre direto na Edição, com o toolbox completo (inserir nota/pausa/
// acorde, ligaduras, arcos, arcadas, sinais, Delete).

const CONJUNTOS: Record<string, { rotulo: string; pautas: PautaNova[] }> = {
  violino: {
    rotulo: "1 pauta — violino (clave de sol)",
    pautas: [{ nome: "Violino", clave: "sol" }],
  },
  viola: {
    rotulo: "1 pauta — viola (clave de dó)",
    pautas: [{ nome: "Viola", clave: "do" }],
  },
  violoncelo: {
    rotulo: "1 pauta — violoncelo (clave de fá)",
    pautas: [{ nome: "Violoncelo", clave: "fa" }],
  },
  piano: {
    rotulo: "2 pautas — piano (sol + fá)",
    pautas: [
      { nome: "Piano — mão direita", clave: "sol" },
      { nome: "Piano — mão esquerda", clave: "fa" },
    ],
  },
  cordas: {
    rotulo: "4 pautas — cordas (violinos, viola, violoncelo)",
    pautas: [
      { nome: "Violino 1 (Soprano)", clave: "sol" },
      { nome: "Violino 2 (Contralto)", clave: "sol" },
      { nome: "Viola (Tenor)", clave: "do" },
      { nome: "Violoncelo (Baixo)", clave: "fa" },
    ],
  },
  vozes: {
    rotulo: "4 pautas — vozes (soprano, contralto, tenor, baixo)",
    pautas: [
      { nome: "Soprano", clave: "sol" },
      { nome: "Contralto", clave: "sol" },
      { nome: "Tenor", clave: "sol" },
      { nome: "Baixo", clave: "fa" },
    ],
  },
};

const FORMULAS = [
  "4/4", "3/4", "2/4", "6/8", "9/8", "12/8", "2/2", "6/4", "3/2", "5/4",
];

const campo =
  "mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2";

export function CriarPartitura({
  onCriar,
  criando,
}: {
  onCriar: (config: ConfigPartituraNova) => void;
  criando: boolean;
}) {
  const [titulo, setTitulo] = useState("");
  const [conjunto, setConjunto] = useState("violino");
  const [fifths, setFifths] = useState(0);
  const [formula, setFormula] = useState("4/4");
  const [bpm, setBpm] = useState(84);
  const [compassos, setCompassos] = useState(8);
  const [erroTitulo, setErroTitulo] = useState<string | null>(null);

  function criar() {
    if (!titulo.trim()) {
      setErroTitulo("Dê um título para a partitura nova.");
      return;
    }
    setErroTitulo(null);
    const [numerador = 4, denominador = 4] = formula.split("/").map(Number);
    onCriar({
      titulo: titulo.trim(),
      pautas: CONJUNTOS[conjunto]?.pautas ?? CONJUNTOS.violino!.pautas,
      fifths,
      formula: { numerador, denominador },
      bpm: Math.min(240, Math.max(30, bpm || 84)),
      compassos: Math.min(200, Math.max(1, compassos || 8)),
    });
  }

  return (
    <div className="rounded-[var(--radius)] bg-[var(--surface)] p-4 shadow-sm ring-1 ring-[var(--border)] sm:p-5">
      <h2 className="flex items-center gap-2 font-serif text-xl">
        <FilePlus2 size={20} aria-hidden className="text-[var(--accent)]" />
        Nova partitura
      </h2>
      <div className="mt-3 grid gap-3">
        <div>
          <label htmlFor="nova-titulo" className="text-sm font-medium">
            Título
          </label>
          <input
            id="nova-titulo"
            {...FIELDS.criarPartitura.titulo}
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            placeholder="Ex.: Estudo em sol maior"
            className={campo}
          />
          {erroTitulo && (
            <p role="alert" className="mt-1 text-sm text-[var(--erro)]">
              {erroTitulo}
            </p>
          )}
        </div>
        <div>
          <label htmlFor="nova-pautas" className="text-sm font-medium">
            Pautas e vozes
          </label>
          <select
            id="nova-pautas"
            value={conjunto}
            onChange={(e) => setConjunto(e.target.value)}
            className={campo}
          >
            {Object.entries(CONJUNTOS).map(([valor, c]) => (
              <option key={valor} value={valor}>
                {c.rotulo}
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="nova-armadura" className="text-sm font-medium">
              Armadura
            </label>
            <select
              id="nova-armadura"
              value={fifths}
              onChange={(e) => setFifths(Number(e.target.value))}
              className={campo}
            >
              {[-7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map(
                (f) => (
                  <option key={f} value={f}>
                    {nomeTonalidade(f)}
                  </option>
                ),
              )}
            </select>
          </div>
          <div>
            <label htmlFor="nova-formula" className="text-sm font-medium">
              Fórmula de compasso
            </label>
            <select
              id="nova-formula"
              value={formula}
              onChange={(e) => setFormula(e.target.value)}
              className={campo}
            >
              {FORMULAS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="nova-bpm" className="text-sm font-medium">
              Andamento (♩ = bpm)
            </label>
            <input
              id="nova-bpm"
              type="number"
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              className={campo}
            />
          </div>
          <div>
            <label htmlFor="nova-compassos" className="text-sm font-medium">
              Compassos
            </label>
            <input
              id="nova-compassos"
              type="number"
              value={compassos}
              onChange={(e) => setCompassos(Number(e.target.value))}
              className={campo}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={criar}
          disabled={criando}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 font-semibold text-[var(--on-accent)] shadow-sm disabled:opacity-40"
        >
          {criando ? (
            <Loader2 size={16} className="animate-spin" aria-hidden />
          ) : (
            <FilePlus2 size={16} aria-hidden />
          )}
          Criar e abrir no modo Editar
        </button>
      </div>
    </div>
  );
}
