"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import type { PlanningData } from "@/components/admin/PlanningBoard";
import { duracionPorHora, hhmm } from "@/lib/motor";
import { duracionTexto } from "@/lib/sala";
import { capacidadMesa, etiquetaMesa } from "./comun";

/** Sentar sin reserva en una mesa concreta: un toque para la mesa y otro para cuántos son. */
export function SentarRapido({
  mesa,
  data,
  ahoraMin,
  hasta,
  pending,
  onSentar,
  onCerrar,
}: {
  mesa: string;
  data: PlanningData;
  ahoraMin: number;
  /** Minuto en que llega la siguiente reserva a esta mesa (null = libre el resto del día) */
  hasta: number | null;
  pending: boolean;
  onSentar: (personas: number) => void;
  onCerrar: () => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCerrar]);

  const max = capacidadMesa(mesa, data);
  const duracion = duracionPorHora(hhmm(ahoraMin), data.duraciones);
  const tiempo = hasta === null ? null : hasta - ahoraMin;
  const justo = tiempo !== null && tiempo < duracion;

  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-cdm-tinta/50" onClick={onCerrar}>
      <div role="dialog" className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between rounded-t-3xl border-b-2 border-libre-borde bg-libre-fondo px-5 py-4">
          <div>
            <p className="text-2xl font-bold text-libre-texto">{etiquetaMesa(mesa)}</p>
            <p className="text-base text-cdm-tinta">Sin reserva · <span className="font-bold">¿cuántos son?</span></p>
          </div>
          <button onClick={onCerrar} className="flex h-11 w-11 items-center justify-center rounded-full bg-white/80 text-cdm-tinta hover:bg-white" aria-label="Cerrar">
            <X className="h-6 w-6" />
          </button>
        </div>
        <div className="p-5">
        {justo && tiempo !== null && (
          <p className="mb-1 rounded-xl border-2 border-llega-borde bg-llega-fondo px-4 py-3 text-base font-bold text-llega-texto">
            Ojo: a las {hhmm(hasta!)} llega otra reserva a esta mesa. Tienen {duracionTexto(Math.max(0, tiempo))}.
          </p>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              disabled={pending}
              onClick={() => onSentar(n)}
              className="h-16 rounded-2xl border-2 border-cdm-linea bg-white text-3xl font-bold text-cdm-tinta hover:border-libre-fuerte active:bg-libre-fondo disabled:opacity-50"
            >
              {n}
            </button>
          ))}
        </div>
        <p className="mt-4 text-base text-cdm-gris">
          Para más de {max}, juntando mesas: «¿Dónde siento a…?» en la vista Ahora.
        </p>
        </div>
      </div>
    </div>
  );
}
