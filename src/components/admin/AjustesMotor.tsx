"use client";

import { useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { guardarAjusteMotor } from "@/actions/motor";

type ClaveDuracion =
  | "duracion_desayuno_min"
  | "duracion_comida_min"
  | "duracion_tarde_min"
  | "duracion_cena_min"
  | "duracion_noche_min";

const CAMPOS: { clave: ClaveDuracion; label: string; desc: string }[] = [
  { clave: "duracion_desayuno_min", label: "Desayuno", desc: "Reservas de 08:30 a 11:59" },
  { clave: "duracion_comida_min", label: "Comida", desc: "De 12:00 a 16:29" },
  { clave: "duracion_tarde_min", label: "Tarde", desc: "De 16:30 a 18:59" },
  { clave: "duracion_cena_min", label: "Cena", desc: "De 19:00 a 23:45" },
  { clave: "duracion_noche_min", label: "Madrugada", desc: "De 00:00 a 00:45" },
];

export function AjustesMotor({
  bloqueoActivo,
  duraciones,
  mesa7Desde,
}: {
  bloqueoActivo: boolean;
  mesa7Desde: number;
  duraciones: Record<ClaveDuracion, number>;
}) {
  const [activo, setActivo] = useState(bloqueoActivo);
  const [vals, setVals] = useState(duraciones);
  const [mesa7, setMesa7] = useState(mesa7Desde);
  const [guardado, setGuardado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function guardar(clave: string, valor: number | boolean) {
    setError(null);
    const r = await guardarAjusteMotor(clave, valor);
    if (!r.ok) {
      const fueraDeRango = clave === "mesa7_desde" ? "Pon un número de personas entre 2 y 18." : "Pon un número entre 15 y 600 minutos.";
      setError(r.error === "valor" ? fueraDeRango : "No se pudo guardar. Vuelve a probar en un momento.");
      return false;
    }
    setGuardado(clave);
    setTimeout(() => setGuardado((g) => (g === clave ? null : g)), 2000);
    return true;
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-gray-900">La web solo ofrece horas con mesa</p>
          <p className="text-sm text-gray-500">
            El motor coloca cada reserva (también las de TheFork) y la web solo enseña las horas en las que cabe el grupo.
            Apágalo solo si algo fallara: la web volvería a aceptar todo.
          </p>
        </div>
        <button
          role="switch"
          aria-checked={activo}
          onClick={async () => {
            const nuevo = !activo;
            if (await guardar("motor_bloqueo_activo", nuevo)) setActivo(nuevo);
          }}
          className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${activo ? "bg-emerald-600" : "bg-gray-300"}`}
        >
          <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${activo ? "left-[22px]" : "left-0.5"}`} />
        </button>
      </div>

      <div>
        <p className="font-medium text-gray-900 mb-1">Cuánto ocupa la mesa cada reserva</p>
        <p className="text-sm text-gray-500 mb-2">En minutos. Se aplica a las reservas nuevas y a las que ya hay.</p>
        <div className="space-y-2">
          {CAMPOS.map((c) => (
            <div key={c.clave} className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-gray-900">{c.label}</p>
                <p className="text-xs text-gray-500">{c.desc}</p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={15}
                  max={600}
                  step={15}
                  value={vals[c.clave]}
                  onChange={(e) => setVals((v) => ({ ...v, [c.clave]: Number(e.target.value) }))}
                  className="w-20 rounded-lg border border-gray-200 px-2 py-1.5 text-sm text-right"
                />
                <button
                  type="button"
                  className="inline-flex items-center justify-center h-10 min-w-[84px] px-3 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-900 hover:bg-gray-50"
                  onClick={() => {
                    const v = vals[c.clave];
                    if (!Number.isInteger(v) || v < 15 || v > 600) { setError("Pon un número entre 15 y 600 minutos."); return; }
                    guardar(c.clave, v);
                  }}
                >
                  {guardado === c.clave ? <Check className="h-4 w-4" /> : "Guardar"}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <div>
          <label htmlFor="mesa7" className="font-medium text-gray-900">Mesa 7 entera desde N personas</label>
          <p className="text-sm text-gray-500">
            A partir de este número, el grupo va primero a la mesa 7 entera. Los más pequeños van antes a las otras mesas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            id="mesa7"
            type="number"
            min={2}
            max={18}
            value={mesa7}
            onChange={(e) => setMesa7(Number(e.target.value))}
            className="w-20 rounded-lg border border-gray-200 px-2 py-1.5 text-sm text-right"
          />
          <button
            type="button"
            className="inline-flex items-center justify-center h-10 min-w-[84px] px-3 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-900 hover:bg-gray-50"
            onClick={() => {
              if (!Number.isInteger(mesa7) || mesa7 < 2 || mesa7 > 18) { setError("Pon un número de personas entre 2 y 18."); return; }
              guardar("mesa7_desde", mesa7);
            }}
          >
            {guardado === "mesa7_desde" ? <Check className="h-4 w-4" /> : "Guardar"}
          </button>
        </div>
      </div>

      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      <Link href="/admin/planning" className="inline-block text-sm underline">Ver el planning de hoy</Link>
    </div>
  );
}
