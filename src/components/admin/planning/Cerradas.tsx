"use client";

import { Undo2 } from "lucide-react";
import type { PlanningCerrada } from "@/components/admin/PlanningBoard";
import { FUENTE } from "./comun";
import { BOTON_SECUNDARIO } from "./ui";
import type { Acciones } from "./useAcciones";

/** «No vinieron y canceladas», plegada: por si alguien tocó sin querer o el cliente vuelve a llamar. */
export function Cerradas({ cerradas, acciones }: { cerradas: PlanningCerrada[]; acciones: Acciones }) {
  if (!cerradas.length) return null;
  return (
    <details className="rounded-2xl border-2 border-cdm-linea bg-white px-4 print:hidden">
      <summary className="min-h-11 cursor-pointer py-2.5 text-base font-bold text-cdm-gris">No vinieron y canceladas ({cerradas.length})</summary>
      <ul className="pb-3">
        {cerradas.map((c) => (
          <li key={c.id} className="flex items-center gap-3 border-t border-cdm-linea py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-bold text-cdm-tinta">{c.hora} · {c.nombre} ({c.personas} p)</span>
              <span className="block text-sm text-cdm-gris">{c.estado === "no_show" ? "No vino" : "Cancelada"} · {FUENTE[c.fuente]}{c.telefono ? ` · ${c.telefono}` : ""}</span>
            </span>
            <button type="button" className={BOTON_SECUNDARIO} disabled={acciones.ocupado} onClick={() => void acciones.recuperar(c)}>
              <Undo2 className="h-5 w-5" aria-hidden="true" /> Recuperar
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
