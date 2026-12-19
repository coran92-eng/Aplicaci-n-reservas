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
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/30" onClick={onCerrar}>
      <div className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-lg font-semibold">{etiquetaMesa(mesa)} · sin reserva</p>
            <p className="text-sm text-gray-600">¿Cuántos son?</p>
          </div>
          <button onClick={onCerrar} className="p-1 rounded hover:bg-gray-100" aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>
        {justo && tiempo !== null && (
          <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Ojo: a las {hhmm(hasta!)} llega otra reserva a esta mesa. Tienen {duracionTexto(Math.max(0, tiempo))}.
          </p>
        )}
        <div className="mt-4 grid grid-cols-3 gap-2">
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              disabled={pending}
              onClick={() => onSentar(n)}
              className="h-14 rounded-xl border border-gray-200 bg-white text-xl font-semibold active:bg-gray-100 disabled:opacity-50"
            >
              {n}
            </button>
          ))}
        </div>
        <p className="mt-3 text-xs text-gray-500">
          Para más de {max}, juntando mesas: «¿Dónde siento a…?» en la vista Ahora.
        </p>
      </div>
    </div>
  );
}
