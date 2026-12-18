// Campo numérico digitável com aplicação imediata: assim que o valor
// digitado entra na faixa válida, ele vale (sem botão de confirmar).
// Enquanto a pessoa ainda está digitando um valor incompleto ou fora
// da faixa (ex.: apagou para digitar 72 e está no "7"), o campo não
// força nada; ao sair do campo, o valor é preso aos limites.
import { useEffect, useRef, useState } from "react";

/** limites sensatos do andamento em todo o app (player e estudo) */
export const BPM_MIN = 30;
export const BPM_MAX = 220;

export function limitarBpm(valor: number): number {
  if (!Number.isFinite(valor)) return 84;
  return Math.min(BPM_MAX, Math.max(BPM_MIN, Math.round(valor)));
}

interface Props {
  valor: number;
  onValor: (valor: number) => void;
  min: number;
  max: number;
  /** nome acessível do campo */
  rotulo: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}

export function CampoNumerico({
  valor,
  onValor,
  min,
  max,
  rotulo,
  id,
  disabled,
  className,
}: Props) {
  const [texto, setTexto] = useState(String(valor));
  const focadoRef = useRef(false);

  // mudança vinda de fora (slider, botões +/−, andamento progressivo)
  // reflete no campo, sem atropelar o que está sendo digitado
  useEffect(() => {
    if (!focadoRef.current) setTexto(String(valor));
  }, [valor]);

  function aoDigitar(bruto: string) {
    setTexto(bruto);
    if (!/^\d+$/.test(bruto)) return;
    const numero = Number(bruto);
    if (numero >= min && numero <= max) onValor(numero);
  }

  function aoSair() {
    focadoRef.current = false;
    if (!/^\d+$/.test(texto)) {
      setTexto(String(valor));
      return;
    }
    const preso = Math.min(max, Math.max(min, Number(texto)));
    setTexto(String(preso));
    if (preso !== valor) onValor(preso);
  }

  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      step={1}
      value={texto}
      disabled={disabled}
      aria-label={rotulo}
      title={`${rotulo} (de ${min} a ${max})`}
      className={className}
      onFocus={(e) => {
        focadoRef.current = true;
        e.currentTarget.select();
      }}
      onChange={(e) => aoDigitar(e.target.value)}
      onBlur={aoSair}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}
