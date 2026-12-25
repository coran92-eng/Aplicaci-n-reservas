"use client";

import { useEffect, useState } from "react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { numeroMesa } from "@/lib/motor";
import { avisosDe, eur, paisDe, senalADescontar, sinAvisosSistema } from "@/lib/sala";

export const FUENTE: Record<PlanningReserva["fuente"], string> = {
  app: "Web",
  thefork: "TheFork",
  walkin: "Sin reserva",
  telefono: "Teléfono",
  whatsapp: "WhatsApp",
  otra: "En el bar", // las apuntadas desde «¿Dónde siento a…?»
};

export function etiquetaMesa(m: string) {
  if (m === "7A") return "7 · A";
  if (m === "7B") return "7 · B";
  return `Mesa ${numeroMesa(m)}`;
}

/** Cuántos caben en una mesa sola (para sentar sin reserva desde la vista Ahora o el plano). */
export function capacidadMesa(mesa: string, data: PlanningData): number {
  const o = data.opciones.find((x) => x.mesas.length === 1 && x.mesas[0] === mesa);
  return o ? o.max : 2;
}

export function avisosReserva(r: PlanningReserva) {
  return avisosDe([r.notas, sinAvisosSistema(r.notasInternas), r.menu]);
}

export function notasDe(r: PlanningReserva): string {
  return [r.notas, sinAvisosSistema(r.notasInternas)].filter(Boolean).join(" / ");
}

/** Avisos de una reserva en pastillas: alergia, vegetariano, celebración, país y señal. */
export function ChipsAvisos({ r, grande = false, sinPago = false }: { r: PlanningReserva; grande?: boolean; sinPago?: boolean }) {
  const av = avisosReserva(r);
  const pais = paisDe(r.telefono, r.idioma);
  const descontar = senalADescontar(r.pago, r.senal);
  const base = `rounded-lg px-2 py-0.5 font-bold ${grande ? "text-base" : "text-sm"}`;
  const hayAlgo = av.alergia || av.vegetariano || av.celebracion || pais || (!sinPago && (r.pago === "pendiente" || descontar));
  if (!hayAlgo) return null;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {av.alergia && <span className={`${base} bg-tarde-fuerte text-white`}>⚠️ Alergia</span>}
      {av.vegetariano && <span className={`${base} bg-libre-fondo text-libre-texto ring-1 ring-libre-borde`}>🌱 Vegetariano</span>}
      {av.celebracion && <span className={`${base} bg-pink-100 text-pink-900 ring-1 ring-pink-300`}>🎂 Celebración</span>}
      {pais && <span className={`${base} bg-cdm-crema text-cdm-tinta ring-1 ring-cdm-linea`}>{pais}</span>}
      {!sinPago && r.pago === "pendiente" && (
        <span className={`${base} bg-tarde-fondo text-tarde-texto ring-1 ring-tarde-borde`}>💶 {r.senal != null ? `${eur(r.senal)} € ` : ""}sin pagar</span>
      )}
      {!sinPago && descontar && <span className={`${base} bg-libre-fondo text-libre-texto ring-1 ring-libre-borde`}>✓ Descontar {eur(descontar)} €</span>}
    </span>
  );
}

/** Botón de dos toques para lo que no se deshace fácil (No vino, Se han ido). */
export function BotonConfirmar({
  onConfirm,
  children,
  confirmar = "¿Seguro? Toca otra vez",
  className = "",
  disabled = false,
}: {
  onConfirm: () => void;
  children: React.ReactNode;
  confirmar?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [armado, setArmado] = useState(false);
  useEffect(() => {
    if (!armado) return;
    const t = setTimeout(() => setArmado(false), 4000);
    return () => clearTimeout(t);
  }, [armado]);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        if (armado) {
          setArmado(false);
          onConfirm();
        } else setArmado(true);
      }}
      className={`${className} ${armado ? "!border-tarde-fuerte !bg-tarde-fuerte !text-white" : ""}`}
    >
      {armado ? confirmar : children}
    </button>
  );
}
