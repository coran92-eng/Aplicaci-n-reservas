"use client";

import { Check } from "lucide-react";
import type { PlanningData } from "@/components/admin/PlanningBoard";
import { resumenDia, sinMarcar } from "@/lib/sala";
import { FUENTE } from "./comun";
import { Pendiente, Ventana } from "./piezas";
import { Cerradas } from "./Cerradas";
import { BOTON_OK, BOTON_PELIGRO } from "./ui";
import type { Acciones } from "./useAcciones";

/** Antes de irse: el resumen del día y las reservas que nadie marcó, con «Vino» / «No vino». */
export function CerrarServicio({ data, ahoraMin, acciones, onCerrar }: { data: PlanningData; ahoraMin: number | null; acciones: Acciones; onCerrar: () => void }) {
  const todas = [...data.reservas, ...data.grandes];
  // En un día pasado, todas las horas han pasado ya
  const faltan = sinMarcar(todas, data.fecha < data.hoy ? Infinity : ahoraMin).filter((r) => r.pendiente !== "no_show");
  const noVinoPendiente = todas.filter((r) => r.pendiente === "no_show");
  const s = resumenDia(
    todas.filter((r) => r.pendiente !== "no_show"),
    [...data.cerradas, ...noVinoPendiente.map(() => ({ estado: "no_show" }))],
  );
  const cifra = (n: number, texto: string) => (
    <div className="rounded-xl bg-cdm-crema px-3 py-2 text-center">
      <p className="text-2xl font-bold text-cdm-tinta">{n}</p>
      <p className="text-sm text-cdm-gris">{texto}</p>
    </div>
  );

  return (
    <Ventana titulo="Cerrar servicio" onCerrar={onCerrar} ancho="sm:max-w-2xl">
      <div className="grid grid-cols-5 gap-2" data-resumen>
        {cifra(s.reservas, "reservas")}
        {cifra(s.personas, "personas")}
        {cifra(s.personasSinReserva, "sentados sin reserva")}
        {cifra(s.noVinieron, "no vinieron")}
        {cifra(s.canceladas, "canceladas")}
      </div>
      <p className="mb-2 mt-4 text-lg font-bold text-cdm-tinta">
        {faltan.length ? `Sin marcar: ${faltan.length}. ¿Vinieron?` : "Todo marcado. Ya está."}
      </p>
      <ul className="space-y-2">
        {faltan.map((r) => (
          <li key={r.id} className="flex items-center gap-3 rounded-xl border-2 border-cdm-linea px-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-lg font-bold text-cdm-tinta">{r.hora} · {r.nombre}</span>
              <span className="block text-base text-cdm-gris">{r.personas} p · {r.opcion ? r.opcion.nombre : "sin mesa"} · {FUENTE[r.fuente]}</span>
              <Pendiente r={r} />
            </span>
            <button type="button" className={`${BOTON_PELIGRO} min-h-12`} onClick={() => acciones.noVino(r)}>No vino</button>
            <button type="button" className={`${BOTON_OK} min-h-12 px-6`} onClick={() => acciones.vino(r, ahoraMin === null || r.finPrevisto <= ahoraMin)}>
              <Check className="h-5 w-5" aria-hidden="true" /> Vino
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4">
        <Cerradas cerradas={data.cerradas} acciones={acciones} />
      </div>
    </Ventana>
  );
}
