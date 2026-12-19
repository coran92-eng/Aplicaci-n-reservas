"use client";

import { useState } from "react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { hhmm, minutos } from "@/lib/motor";
import { avisosDe, minutosTarde, sinAvisosSistema } from "@/lib/sala";
import { SentarRapido } from "./SentarRapido";

/**
 * Esquema de la sala. Posiciones en % de cada planta: se pueden ajustar al plano real.
 * Planta baja: mesas 1–6 en fila (se juntan seguidas) y la mesa larga 7 con sus extremos A y B.
 * Planta de arriba: 8 y 9 (hasta 6) y la fila 10–13.
 */
const PLANTAS: { titulo: string; alto: number; fondo: string; mesas: { m: string; x: number; y: number; w: number; h: number }[] }[] = [
  {
    titulo: "Planta baja",
    alto: 52,
    fondo: "bg-stone-50 border-stone-200",
    mesas: [
      ...["1", "2", "3", "4", "5", "6"].map((m, i) => ({ m, x: 3 + i * 16, y: 8, w: 14, h: 34 })),
      { m: "7A", x: 10, y: 60, w: 39, h: 30 },
      { m: "7B", x: 51, y: 60, w: 39, h: 30 },
    ],
  },
  {
    titulo: "Planta de arriba",
    alto: 52,
    fondo: "bg-indigo-50 border-indigo-200",
    mesas: [
      { m: "8", x: 6, y: 8, w: 40, h: 36 },
      { m: "9", x: 54, y: 8, w: 40, h: 36 },
      ...["10", "11", "12", "13"].map((m, i) => ({ m, x: 6 + i * 22.4, y: 58, w: 20, h: 32 })),
    ],
  },
];

type Estado = "libre" | "pronto" | "llegando" | "tarde" | "ocupada";

const COLOR: Record<Estado, string> = {
  libre: "bg-white border-emerald-400 text-emerald-900",
  pronto: "bg-amber-50 border-amber-400 text-amber-900",
  llegando: "bg-amber-100 border-amber-500 text-amber-950",
  tarde: "bg-red-50 border-red-500 text-red-900",
  ocupada: "bg-slate-200 border-slate-500 text-slate-900",
};

export function VistaPlano({
  data,
  ahoraMin,
  grande,
  pending,
  onAbrir,
  onSentar,
}: {
  data: PlanningData;
  ahoraMin: number | null;
  grande: boolean;
  pending: boolean;
  onAbrir: (r: PlanningReserva) => void;
  onSentar: (mesas: string[], personas: number) => void;
}) {
  const [hora, setHora] = useState<string>(ahoraMin !== null ? "" : "20:30");
  const [sentarEn, setSentarEn] = useState<{ mesa: string; hasta: number | null } | null>(null);
  const t = hora ? minutos(hora) : (ahoraMin ?? minutos("20:30"));
  const esAhora = hora === "" && ahoraMin !== null;

  function estadoMesa(mesa: string): { estado: Estado; r: PlanningReserva | null; hasta: number | null } {
    const deLaMesa = data.reservas.filter((r) => r.opcion?.mesas.includes(mesa)).sort((a, b) => a.inicio - b.inicio);
    const ahora = deLaMesa.find((r) => r.inicio <= t && t < r.inicio + r.duracion);
    if (ahora) {
      if (ahora.estado === "llegado") return { estado: "ocupada", r: ahora, hasta: null };
      const tarde = esAhora ? minutosTarde(ahora.estado, ahora.inicio, t) : 0;
      return { estado: tarde ? "tarde" : "llegando", r: ahora, hasta: null };
    }
    const prox = deLaMesa.find((r) => r.inicio > t);
    if (prox && prox.inicio - t <= 60) return { estado: "pronto", r: prox, hasta: prox.inicio };
    return { estado: "libre", r: prox ?? null, hasta: prox ? prox.inicio : null };
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <label className="text-sm text-gray-600" htmlFor="hora-plano">Ver la sala a las</label>
        <select id="hora-plano" value={hora} onChange={(e) => setHora(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-2 text-sm">
          {ahoraMin !== null && <option value="">Ahora ({hhmm(ahoraMin)})</option>}
          {data.slots.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <span className="ml-auto flex flex-wrap gap-3 text-xs text-gray-600">
          <span><span className="mr-1 inline-block h-3 w-3 rounded border border-emerald-400 bg-white align-middle" />Libre</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded border border-amber-400 bg-amber-50 align-middle" />Llega en menos de 1 h</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded border border-amber-500 bg-amber-100 align-middle" />Reservada, aún no ha llegado</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded border border-red-500 bg-red-50 align-middle" />Va tarde</span>
          <span><span className="mr-1 inline-block h-3 w-3 rounded border border-slate-500 bg-slate-200 align-middle" />Sentados</span>
        </span>
      </div>

      {PLANTAS.map((p) => (
        <section key={p.titulo}>
          <h2 className="mb-2 font-semibold">{p.titulo}</h2>
          <div className={`relative w-full rounded-2xl border ${p.fondo}`} style={{ paddingTop: `${p.alto}%` }}>
            {p.mesas.map(({ m, x, y, w, h }) => {
              const { estado, r, hasta } = estadoMesa(m);
              const alergia = r ? avisosDe([r.notas, sinAvisosSistema(r.notasInternas), r.menu]).alergia : null;
              const libreDeVerdad = estado === "libre" || estado === "pronto";
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    if (r && !libreDeVerdad) onAbrir(r);
                    else if (esAhora) setSentarEn({ mesa: m, hasta });
                    else if (r) onAbrir(r);
                  }}
                  className={`absolute flex flex-col items-center justify-center overflow-hidden rounded-xl border-2 p-1 text-center shadow-sm ${COLOR[estado]}`}
                  style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
                  aria-label={`Mesa ${m}`}
                >
                  <span className={`font-bold leading-none ${grande ? "text-2xl" : "text-xl"}`}>{m === "7A" ? "7 A" : m === "7B" ? "7 B" : m}</span>
                  {r && !libreDeVerdad && (
                    <span className={`mt-1 line-clamp-2 leading-tight ${grande ? "text-sm" : "text-xs"}`}>
                      {r.nombre} · {r.personas} p
                      <br />
                      {estado === "ocupada" ? `hasta ${hhmm(r.inicio + r.duracion)}` : estado === "tarde" ? `tarde · ${r.hora}` : `llega ${r.hora}`}
                    </span>
                  )}
                  {libreDeVerdad && (
                    <span className={`mt-1 leading-tight ${grande ? "text-sm" : "text-xs"}`}>
                      {estado === "pronto" && r ? `llega ${r.hora} · ${r.personas} p` : hasta !== null ? `libre hasta ${hhmm(hasta)}` : "libre"}
                    </span>
                  )}
                  {alergia && !libreDeVerdad && <span className="absolute right-1 top-1 rounded bg-red-600 px-1 text-[10px] font-bold text-white">⚠️</span>}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p className="text-xs text-gray-500 print:hidden">
        Es un esquema de la sala. Toca una mesa ocupada para ver la reserva; una libre, para sentar sin reserva.
      </p>

      {sentarEn && ahoraMin !== null && (
        <SentarRapido
          mesa={sentarEn.mesa}
          data={data}
          ahoraMin={ahoraMin}
          hasta={sentarEn.hasta}
          pending={pending}
          onCerrar={() => setSentarEn(null)}
          onSentar={(personas) => {
            onSentar([sentarEn.mesa], personas);
            setSentarEn(null);
          }}
        />
      )}
    </div>
  );
}
