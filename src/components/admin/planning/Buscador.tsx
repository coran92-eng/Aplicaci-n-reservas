"use client";

import { useState } from "react";
import { Search, X } from "lucide-react";
import type { PlanningReserva } from "@/components/admin/PlanningBoard";
import { sinAcentos } from "@/lib/sala";

/** «Venimos a nombre de Kim»: tres letras y sale su reserva para abrirla y marcarla. */
export function Buscador({ reservas, onAbrir }: { reservas: PlanningReserva[]; onAbrir: (r: PlanningReserva) => void }) {
  const [q, setQ] = useState("");
  const texto = sinAcentos(q.trim());
  const digitos = q.replace(/\D/g, "");
  const resultados =
    texto.length < 2
      ? []
      : reservas
          .filter((r) => {
            if (sinAcentos(r.nombre).includes(texto)) return true;
            return digitos.length >= 3 && (r.telefono ?? "").replace(/\D/g, "").includes(digitos);
          })
          .sort((a, b) => a.inicio - b.inicio)
          .slice(0, 8);

  function abrir(r: PlanningReserva) {
    setQ("");
    onAbrir(r);
  }

  return (
    <div className="relative w-full sm:w-72">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && resultados[0]) abrir(resultados[0]);
          if (e.key === "Escape") setQ("");
        }}
        placeholder="Buscar nombre o teléfono"
        aria-label="Buscar una reserva de este día"
        className="h-10 w-full rounded-lg border border-gray-200 bg-white pl-9 pr-9 text-sm"
      />
      {q && (
        <button type="button" onClick={() => setQ("")} className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-gray-400" aria-label="Borrar búsqueda">
          <X className="h-4 w-4" />
        </button>
      )}
      {texto.length >= 2 && (
        <ul className="absolute left-0 right-0 top-11 z-30 max-h-80 overflow-y-auto rounded-xl border border-gray-200 bg-white shadow-lg">
          {resultados.length === 0 ? (
            <li className="px-3 py-3 text-sm text-gray-500">Nadie con ese nombre hoy.</li>
          ) : (
            resultados.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => abrir(r)} className="flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-gray-50">
                  <span className="min-w-0">
                    <span className="font-semibold">{r.hora}</span> <span className="truncate">{r.nombre}</span>
                    <span className="block text-xs text-gray-500">
                      {r.personas} p · {r.opcion ? r.opcion.nombre : "sin mesa"}
                      {r.estado === "llegado" ? " · ya ha llegado" : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-gray-500">Abrir</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
