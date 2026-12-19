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
    <div className="relative w-full sm:w-64">
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-cdm-gris" aria-hidden="true" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && resultados[0]) abrir(resultados[0]);
          if (e.key === "Escape") setQ("");
        }}
        placeholder="Nombre o teléfono"
        aria-label="Buscar una reserva de este día"
        className="h-12 w-full rounded-xl border-2 border-cdm-linea bg-white pl-11 pr-11 text-base text-cdm-tinta placeholder:text-cdm-gris/80 focus:border-cdm-verde focus:outline-none"
      />
      {q && (
        <button type="button" onClick={() => setQ("")} className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-cdm-gris" aria-label="Borrar búsqueda">
          <X className="h-5 w-5" />
        </button>
      )}
      {texto.length >= 2 && (
        <ul className="absolute left-0 right-0 top-14 z-30 max-h-96 overflow-y-auto rounded-2xl border-2 border-cdm-linea bg-white shadow-xl">
          {resultados.length === 0 ? (
            <li className="px-4 py-4 text-base text-cdm-gris">Nadie con ese nombre este día.</li>
          ) : (
            resultados.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => abrir(r)} className="flex min-h-14 w-full items-center justify-between gap-2 border-b border-cdm-linea/60 px-4 py-2.5 text-left hover:bg-cdm-crema">
                  <span className="min-w-0">
                    <span className="text-base font-bold text-cdm-tinta">{r.hora}</span> <span className="truncate text-base font-bold text-cdm-tinta">{r.nombre}</span>
                    <span className="block text-sm text-cdm-gris">
                      {r.personas} p · {r.opcion ? r.opcion.nombre : "sin mesa"}
                      {r.estado === "llegado" ? " · ya ha llegado" : ""}
                    </span>
                  </span>
                  <span className="shrink-0 rounded-lg border-2 border-cdm-linea px-2 py-1 text-sm font-bold text-cdm-tinta">Abrir</span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
