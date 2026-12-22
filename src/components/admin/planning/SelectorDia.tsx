"use client";

import { useState } from "react";
import { addDaysToDate } from "@/lib/utils";
import { CAMPO } from "./CambiarReserva";
import { Ventana } from "./piezas";
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO } from "./ui";

/** Saltar a cualquier día sin ir de uno en uno. */
export function SelectorDia({ fecha, hoy, onElegir, onCerrar }: { fecha: string; hoy: string; onElegir: (f: string) => void; onCerrar: () => void }) {
  const [dia, setDia] = useState(fecha);
  return (
    <Ventana titulo="Ver otro día" onCerrar={onCerrar} ancho="sm:max-w-sm">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className={`${BOTON_PRINCIPAL} min-h-14 text-xl`} onClick={() => onElegir(hoy)}>Hoy</button>
        <button type="button" className={`${BOTON_SECUNDARIO} min-h-14 text-xl`} onClick={() => onElegir(addDaysToDate(hoy, 1))}>Mañana</button>
      </div>
      <input type="date" value={dia} onChange={(e) => setDia(e.target.value)} aria-label="Día" className={`${CAMPO} mt-4 h-16 w-full !text-2xl`} />
      <button type="button" disabled={!dia} className={`${BOTON_PRINCIPAL} mt-3 min-h-14 w-full text-xl`} onClick={() => onElegir(dia)}>
        Ver ese día
      </button>
    </Ventana>
  );
}
