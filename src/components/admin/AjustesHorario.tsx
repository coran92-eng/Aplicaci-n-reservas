"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import { guardarCierres } from "@/actions/motor";
import { franjasReservables, type Cierres } from "@/lib/horario";
import { generateTimeSlots } from "@/lib/utils";

// De lunes a domingo (0 = domingo). La fecha es cualquiera de ese día de la semana, para calcular la última hora.
const DIAS = [
  { d: 1, nombre: "Lunes", fecha: "2024-01-01" },
  { d: 2, nombre: "Martes", fecha: "2024-01-02" },
  { d: 3, nombre: "Miércoles", fecha: "2024-01-03" },
  { d: 4, nombre: "Jueves", fecha: "2024-01-04" },
  { d: 5, nombre: "Viernes", fecha: "2024-01-05" },
  { d: 6, nombre: "Sábado", fecha: "2024-01-06" },
  { d: 0, nombre: "Domingo", fecha: "2024-01-07" },
];

// Se elige de una lista (de las 12:00 a las 05:45 de la madrugada): así no se cuela un «11:00» por un «23:00»
const HORAS = Array.from({ length: 72 }, (_, i) => {
  const min = 12 * 60 + i * 15;
  return `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
});

const SLOTS = generateTimeSlots();

export function AjustesHorario({ cierres }: { cierres: Cierres }) {
  const [vals, setVals] = useState<Cierres>(cierres);
  const [guardados, setGuardados] = useState<Cierres>(cierres);
  const [estado, setEstado] = useState<"" | "guardando" | "guardado" | "error">("");
  const cambiado = DIAS.some(({ d }) => vals[d] !== guardados[d]);

  async function guardar() {
    setEstado("guardando");
    const enviado = { ...vals };
    const r = await guardarCierres(Object.fromEntries(DIAS.map(({ d }) => [String(d), enviado[d]]))).catch(() => ({ ok: false }));
    if (!r.ok) { setEstado("error"); return; }
    setGuardados(enviado);
    setEstado("guardado");
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
      <p className="text-sm text-gray-500">
        A qué hora cierra el bar cada día. La web deja reservar hasta una hora antes. Las horas de 00:00 a 05:45 son
        la madrugada del día siguiente.
      </p>
      <ul className="divide-y divide-gray-100">
        {DIAS.map(({ d, nombre, fecha }) => {
          const ultima = franjasReservables(fecha, SLOTS, vals).at(-1);
          return (
            <li key={d} className="flex items-center justify-between gap-3 py-2">
              <div>
                <label htmlFor={`cierre-${d}`} className="text-sm font-medium text-gray-900">{nombre}</label>
                <p className="text-xs text-gray-500">
                  {ultima ? `Última reserva online: ${ultima}` : "Ese día no se puede reservar online"}
                </p>
              </div>
              <select
                id={`cierre-${d}`}
                value={vals[d]}
                onChange={(e) => { setVals((v) => ({ ...v, [d]: e.target.value })); setEstado(""); }}
                className="h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm text-gray-900"
              >
                {(HORAS.includes(vals[d]) ? HORAS : [vals[d], ...HORAS]).map((h) => (
                  <option key={h} value={h}>{h}</option>
                ))}
              </select>
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={guardar}
        disabled={!cambiado || estado === "guardando"}
        className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-gray-900 text-sm font-medium text-white disabled:opacity-40"
      >
        {estado === "guardado" && !cambiado ? (<><Check className="h-4 w-4" /> Guardado</>) : estado === "guardando" ? "Guardando…" : "Guardar horario"}
      </button>
      {estado === "error" && <p className="text-sm text-red-700" role="alert">No se pudo guardar. Vuelve a probar en un momento.</p>}
    </div>
  );
}
