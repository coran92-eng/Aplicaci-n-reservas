"use client";

import { AlertTriangle, Users } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { FUENTE } from "./comun";
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO } from "./ui";
import type { Acciones } from "./useAcciones";

const nombreSugerencia = (s: NonNullable<PlanningReserva["sugerencia"]>) =>
  s.mesas.length === 2 && s.mesas.includes("7A") && s.mesas.includes("7B") ? "la 7 entera" : s.nombre;

/**
 * Grupos grandes sin mesas. El confirmado es urgente (rojo, con la mesa propuesta a un toque);
 * lo que está por validar va plegado en una línea.
 */
export function GruposGrandes({ data, acciones, onAbrir }: { data: PlanningData; acciones: Acciones; onAbrir: (r: PlanningReserva) => void }) {
  const pasado = data.fecha < data.hoy;
  const urgentes = pasado ? [] : data.grandes.filter((r) => r.estado === "confirmada" && !r.pendiente);
  const resto = data.grandes.filter((r) => !urgentes.includes(r));
  if (!data.grandes.length) return null;
  return (
    <div className="mb-2 space-y-2 print:hidden">
      {urgentes.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl border-2 border-tarde-fuerte bg-tarde-fondo px-3 py-1.5" role="alert">
          <AlertTriangle className="h-5 w-5 shrink-0 text-tarde-fuerte" aria-hidden="true" />
          <p className="min-w-0 flex-1 basis-60 text-lg font-bold text-tarde-texto">
            {r.nombre} ({r.personas}) a las {r.hora}: sin mesa puesta
          </p>
          {r.sugerencia && (
            <button type="button" className={BOTON_PRINCIPAL} disabled={acciones.ocupado} onClick={() => void acciones.fijar(r, r.sugerencia!.mesas)}>
              Poner en {nombreSugerencia(r.sugerencia)}
            </button>
          )}
          <button type="button" className={BOTON_SECUNDARIO} onClick={() => onAbrir(r)}>Elegir mesas</button>
        </div>
      ))}
      {resto.length > 0 && (
        <details className="rounded-xl border-2 border-cdm-cobre bg-white px-3">
          <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-base font-bold text-cdm-tinta">
            <Users className="h-5 w-5 shrink-0 text-cdm-cobre" aria-hidden="true" />
            <span className="truncate">
              Grupos grandes sin mesa: {resto.length} · {resto.map((r) => `${r.hora} ${r.nombre} (${r.personas})`).join(" · ")}
            </span>
          </summary>
          <p className="text-base text-cdm-gris">Más de {data.limiteGrupo} personas: las mesas se ponen a mano.</p>
          <div className="flex flex-wrap gap-2 py-2">
            {resto.map((r) => (
              <button key={r.id} type="button" onClick={() => onAbrir(r)} className="min-h-11 rounded-xl border-2 border-cdm-cobre/50 bg-cdm-crema px-3 text-base font-bold text-cdm-tinta">
                {r.hora} · {r.nombre} · {r.personas}p · {FUENTE[r.fuente]}
                {r.estado === "pendiente_aprobacion" ? " · por validar" : ""}
              </button>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
