"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { duracionPorHora, hhmm, numerosMesas } from "@/lib/motor";
import { mesasLibresAhora } from "@/lib/sala";
import { etiquetaMesa } from "./comun";
import { Ventana } from "./piezas";
import { BOTON_OK, BOTON_PRINCIPAL, BOTON_SECUNDARIO } from "./ui";

/** Al tocar «Ha llegado»: «Mesa 2 ✓» con un toque, o elegir otra de las libres. */
export function Llegada({
  r,
  data,
  ahoraMin,
  onLlegado,
  onCerrar,
  evitar,
}: {
  r: PlanningReserva;
  data: PlanningData;
  ahoraMin: number;
  /** `mesas`: donde se sientan, siempre la que se ve en el botón (undefined: sin mesa todavía) */
  onLlegado: (mesas?: string[]) => void;
  onCerrar: () => void;
  /** Mesas en las que el servidor dice que sigue otra gente: se va directo a elegir otra */
  evitar?: string[];
}) {
  const grupo = !r.opcion ? r.sugerencia : null;
  const prevista = evitar ? null : (r.opcion ?? grupo);
  const [otra, setOtra] = useState(!prevista);
  const [juntas, setJuntas] = useState<string[]>([]);
  const duracion = duracionPorHora(hhmm(ahoraMin), data.duraciones);
  const todasLibres = mesasLibresAhora(data.opciones, data.reservas, ahoraMin, { id: r.id, personas: r.personas, duracion }).filter(
    (o) => (evitar ? !o.mesas.some((m) => evitar.includes(m)) : o.id !== r.opcion?.id),
  );
  // Hasta 4, si hay alguna mesa sola no se ofrecen las juntas: bloquearían varias mesas
  const solas = todasLibres.filter((o) => o.mesas.length === 1);
  const libres = r.personas <= 4 && solas.length ? solas : todasLibres;
  const sueltas = data.mesas.filter(
    (m) => !evitar?.includes(m) && !data.reservas.some((x) => x.id !== r.id && !x.terminada && x.opcion?.mesas.includes(m) && x.inicio <= ahoraMin && ahoraMin < x.inicio + x.duracion),
  );
  const ocupadaAhora = prevista
    ? data.reservas.find((x) => x.id !== r.id && x.estado === "llegado" && !x.terminada && x.opcion?.mesas.some((m) => prevista.mesas.includes(m)) && x.inicio <= ahoraMin && ahoraMin < x.inicio + x.duracion)
    : undefined;

  return (
    <Ventana titulo={<>{r.nombre} · {r.personas} p ha llegado</>} onCerrar={onCerrar} ancho="sm:max-w-lg">
      {ocupadaAhora && (
        <p className="mb-3 rounded-xl border-2 border-llega-borde bg-llega-fondo px-4 py-2 text-base font-bold text-llega-texto">
          Ojo: en {prevista!.nombre} aún está {ocupadaAhora.nombre}.
        </p>
      )}
      {prevista && (
        <button type="button" onClick={() => onLlegado(prevista.mesas)} className={`${BOTON_OK} min-h-20 w-full text-2xl`}>
          {prevista.nombre} <Check className="h-7 w-7" aria-hidden="true" />
        </button>
      )}
      {!otra ? (
        <button type="button" onClick={() => setOtra(true)} className={`${BOTON_SECUNDARIO} mt-3 min-h-14 w-full text-lg`}>
          Otra mesa
        </button>
      ) : (
        <div className="mt-4">
          <p className="mb-2 text-lg font-bold text-cdm-tinta">{libres.length ? "Libres ahora:" : `No hay ninguna mesa libre sola para ${r.personas}.`}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {libres.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => onLlegado(o.mesas)}
                className={`min-h-14 rounded-xl border-2 px-2 py-1 text-lg font-bold ${o.llega ? "border-llega-borde bg-llega-fondo text-llega-texto" : "border-libre-borde bg-libre-fondo text-libre-texto"}`}
              >
                {o.nombre}
                {o.llega && <span className="block text-sm">reservada a las {o.llega}</span>}
              </button>
            ))}
          </div>
          {(libres.length === 0 || r.personas > 6) && (
            <div className="mt-4">
              <p className="mb-2 text-base font-bold text-cdm-tinta">Juntar mesas:</p>
              <div className="flex flex-wrap gap-2">
                {sueltas.map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={juntas.includes(m)}
                    onClick={() => setJuntas((v) => (v.includes(m) ? v.filter((x) => x !== m) : [...v, m]))}
                    className={`min-h-11 rounded-xl border-2 px-3 text-base font-bold ${juntas.includes(m) ? "border-cdm-verde bg-cdm-verde text-cdm-crema" : "border-libre-borde bg-libre-fondo text-libre-texto"}`}
                  >
                    {etiquetaMesa(m)}
                  </button>
                ))}
              </div>
              <button type="button" disabled={!juntas.length} onClick={() => onLlegado(juntas)} className={`${BOTON_PRINCIPAL} mt-2`}>
                Sentar en {juntas.length ? numerosMesas(juntas) : "…"}
              </button>
            </div>
          )}
          {!prevista && (
            <button type="button" onClick={() => onLlegado()} className={`${BOTON_SECUNDARIO} mt-4 w-full`}>
              Ha llegado, sin mesa todavía
            </button>
          )}
        </div>
      )}
    </Ventana>
  );
}
