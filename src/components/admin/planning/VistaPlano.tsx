"use client";

import { useState } from "react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { hhmm, minutos, numeroMesa } from "@/lib/motor";
import { avisosDe, duracionTexto, horaSalida, minutosTarde, sinAvisosSistema } from "@/lib/sala";
import { SentarRapido } from "./SentarRapido";
import { BotonesMesa, Pendiente } from "./piezas";
import type { Acciones } from "./useAcciones";

/**
 * Esquema de la sala. Posiciones en % de cada planta: se pueden ajustar al plano real.
 * Planta baja: mesas 1–6 en fila (se juntan seguidas) y la mesa larga 7 con sus extremos A y B.
 * Planta de arriba: 27 y 26 (hasta 6; ids 8 y 9) y la fila 25–22 (ids 10–13).
 */
const PLANTAS: { titulo: string; alto: number; fondo: string; mesas: { m: string; x: number; y: number; w: number; h: number }[] }[] = [
  {
    titulo: "Planta baja",
    alto: 52,
    fondo: "bg-cdm-crema border-cdm-linea",
    mesas: [
      ...["1", "2", "3", "4", "5", "6"].map((m, i) => ({ m, x: 3 + i * 16, y: 8, w: 14, h: 34 })),
      { m: "7A", x: 10, y: 60, w: 39, h: 30 },
      { m: "7B", x: 51, y: 60, w: 39, h: 30 },
    ],
  },
  {
    titulo: "Planta de arriba",
    alto: 52,
    fondo: "bg-cdm-arriba border-cdm-arribaFuerte",
    mesas: [
      { m: "8", x: 6, y: 8, w: 40, h: 36 },
      { m: "9", x: 54, y: 8, w: 40, h: 36 },
      ...["10", "11", "12", "13"].map((m, i) => ({ m, x: 6 + i * 22.4, y: 58, w: 20, h: 32 })),
    ],
  },
];

type Estado = "libre" | "pronto" | "llegando" | "tarde" | "ocupada";

// El color dice el estado, igual que en Ahora y en el planning.
const COLOR: Record<Estado, string> = {
  libre: "bg-libre-fondo border-libre-borde text-libre-texto",
  pronto: "bg-libre-fondo border-dashed border-llega-fuerte text-libre-texto",
  llegando: "bg-llega-fondo border-llega-borde text-llega-texto",
  tarde: "bg-tarde-fuerte border-tarde-fuerte text-white",
  ocupada: "bg-sentado-fondo border-sentado-fuerte text-sentado-texto",
};

type Ficha = {
  mesas: string[];
  x: number;
  y: number;
  w: number;
  h: number;
  estado: Estado;
  r: PlanningReserva | null;
  hasta: number | null;
};

const nombreMesa = (m: string) => (m === "7A" ? "7 A" : m === "7B" ? "7 B" : numeroMesa(m));
const nombreFicha = (mesas: string[]) =>
  mesas.length === 2 && mesas.includes("7A") && mesas.includes("7B") ? "7 entera" : mesas.map(nombreMesa).sort((a, b) => a.localeCompare(b, "es", { numeric: true })).join(" + ");

export function VistaPlano({
  data,
  ahoraMin,
  horaInicial = "20:30",
  grande,
  acciones,
  onAbrir,
  onSentar,
}: {
  data: PlanningData;
  ahoraMin: number | null;
  /** Hora con la que se abre otro día que no es hoy (13:30 si el día es sobre todo de mediodía) */
  horaInicial?: string;
  grande: boolean;
  acciones: Acciones;
  onAbrir: (r: PlanningReserva) => void;
  onSentar: (mesas: string[], personas: number) => Promise<boolean>;
}) {
  const [hora, setHora] = useState<string>(ahoraMin !== null ? "" : horaInicial);
  const [sentarEn, setSentarEn] = useState<{ mesa: string; hasta: number | null } | null>(null);
  const t = hora ? minutos(hora) : (ahoraMin ?? minutos(horaInicial));
  const esAhora = hora === "" && ahoraMin !== null;

  function estadoMesa(mesa: string): { estado: Estado; r: PlanningReserva | null; hasta: number | null } {
    // Mirando «ahora», los que ya se han ido no ocupan; en otra hora se ve lo que hubo
    const deLaMesa = data.reservas.filter((r) => !(esAhora && r.terminada) && r.opcion?.mesas.includes(mesa)).sort((a, b) => a.inicio - b.inicio);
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

  /**
   * Una reserva sentada (o que llega) en varias mesas seguidas sale como una sola mesa: se juntan
   * las fichas de al lado (misma fila del esquema) que tienen la misma reserva y el mismo estado.
   * Las libres no se juntan: cada una se puede ocupar por separado.
   */
  function fichas(mesas: (typeof PLANTAS)[number]["mesas"]): Ficha[] {
    const out: Ficha[] = [];
    for (const { m, x, y, w, h } of mesas) {
      const e = estadoMesa(m);
      const prev = out[out.length - 1];
      const ocupada = e.estado === "ocupada" || e.estado === "llegando" || e.estado === "tarde";
      if (prev && ocupada && e.r && prev.r?.id === e.r.id && prev.estado === e.estado && prev.y === y) {
        prev.mesas.push(m);
        prev.w = Math.max(prev.x + prev.w, x + w) - prev.x;
        prev.h = Math.max(prev.h, h);
        continue;
      }
      out.push({ mesas: [m], x, y, w, h, ...e });
    }
    return out;
  }

  const pasados = esAhora ? [...data.reservas, ...data.grandes].filter((r) => r.estado === "llegado" && r.sobre > 0 && r.inicio + r.duracion > t) : [];

  const muestra = (clase: string) => <span className={`inline-block h-5 w-7 rounded-md border-2 align-middle ${clase}`} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 print:hidden">
        <label className="text-base font-bold text-cdm-tinta" htmlFor="hora-plano">Ver la sala a las</label>
        <select
          id="hora-plano"
          value={hora}
          onChange={(e) => setHora(e.target.value)}
          className="min-h-11 rounded-xl border-2 border-cdm-linea bg-white px-3 py-2 text-base font-bold text-cdm-tinta focus:border-cdm-verde focus:outline-none"
        >
          {ahoraMin !== null && <option value="">Ahora ({hhmm(ahoraMin)})</option>}
          {data.slots.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-base text-cdm-tinta print:hidden">
        <span className="inline-flex items-center gap-2">{muestra(COLOR.libre)}Libre</span>
        <span className="inline-flex items-center gap-2">{muestra(COLOR.pronto)}Libre, pero llega alguien en menos de 1 h</span>
        <span className="inline-flex items-center gap-2">{muestra(COLOR.llegando)}Reservada, aún no ha llegado</span>
        <span className="inline-flex items-center gap-2">{muestra(COLOR.tarde)}Va tarde</span>
        <span className="inline-flex items-center gap-2">{muestra(COLOR.ocupada)}Sentados</span>
      </div>

      {pasados.length > 0 && (
        <ul className="grid gap-2 md:grid-cols-2" aria-label="Se pasan de su hora">
          {pasados.map((r) => (
            <li key={r.id} className="rounded-xl border-2 border-tarde-fuerte bg-tarde-fondo p-2">
              <button type="button" onClick={() => onAbrir(r)} className="block min-h-11 w-full text-left text-base text-tarde-texto">
                <span className="font-bold">{r.opcion?.nombre ?? "Sin mesa"} · {r.nombre} ({r.personas})</span> · se pasan {duracionTexto(r.sobre)} <Pendiente r={r} />
              </button>
              <BotonesMesa r={r} acciones={acciones} />
            </li>
          ))}
        </ul>
      )}

      {PLANTAS.map((p) => (
        <section key={p.titulo}>
          <h2 className="mb-2 text-xl font-bold text-cdm-tinta">{p.titulo}</h2>
          <div className={`relative w-full rounded-3xl border-2 ${p.fondo}`} style={{ paddingTop: `${p.alto}%` }}>
            {fichas(p.mesas).map((f) => {
              const { estado, r, hasta } = f;
              const alergia = r ? avisosDe([r.notas, sinAvisosSistema(r.notasInternas), r.menu]).alergia : null;
              const libreDeVerdad = estado === "libre" || estado === "pronto";
              const varias = f.mesas.length > 1;
              return (
                <button
                  key={f.mesas.join("+")}
                  type="button"
                  onClick={() => {
                    if (r && !libreDeVerdad) onAbrir(r);
                    else if (esAhora) setSentarEn({ mesa: f.mesas[0], hasta });
                    else if (r) onAbrir(r);
                  }}
                  className={`absolute flex flex-col items-center justify-center overflow-hidden rounded-2xl border-[3px] p-1 text-center shadow-sm ${COLOR[estado]}`}
                  style={{ left: `${f.x}%`, top: `${f.y}%`, width: `${f.w}%`, height: `${f.h}%` }}
                  aria-label={`${varias ? "Mesas" : "Mesa"} ${nombreFicha(f.mesas)}${r && !libreDeVerdad ? `: ${r.nombre}` : libreDeVerdad ? ", libre" : ""}`}
                >
                  <span className={`font-bold leading-none ${grande ? "text-3xl" : "text-2xl"}`}>{nombreFicha(f.mesas)}</span>
                  {r && !libreDeVerdad && (
                    <span className={`mt-1 w-full font-bold leading-tight ${grande ? "text-base" : "text-sm"}`}>
                      <span className="line-clamp-2">
                        {r.nombre} · {r.personas} p
                      </span>
                      <span className="block font-normal">
                        {estado === "ocupada" ? (
                          r.sobre > 0 && esAhora ? (
                            <span className="rounded bg-tarde-fuerte px-1 font-bold text-white">se pasan {duracionTexto(r.sobre)}</span>
                          ) : (
                            `hasta ${hhmm(horaSalida(r))}`
                          )
                        ) : estado === "tarde" ? (
                          `tarde · ${r.hora}`
                        ) : (
                          `llega ${r.hora}`
                        )}
                      </span>
                    </span>
                  )}
                  {libreDeVerdad && (
                    <span className={`mt-1 leading-tight ${grande ? "text-base" : "text-sm"}`}>
                      {estado === "pronto" && r ? (
                        <span className="rounded-md bg-llega-fondo px-1.5 font-bold text-llega-texto">llega {r.hora} · {r.personas} p</span>
                      ) : hasta !== null ? (
                        `libre hasta ${hhmm(hasta)}`
                      ) : (
                        "libre"
                      )}
                    </span>
                  )}
                  {alergia && !libreDeVerdad && (
                    <span className="absolute right-1 top-1 rounded-md bg-white px-1 text-xs font-bold text-tarde-fuerte ring-1 ring-tarde-fuerte">⚠️</span>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <p className="text-base text-cdm-gris print:hidden">
        Es un esquema de la sala. Toca una mesa ocupada para ver la reserva; una libre, para sentar sin reserva.
      </p>

      {sentarEn && ahoraMin !== null && (
        <SentarRapido
          mesa={sentarEn.mesa}
          data={data}
          ahoraMin={ahoraMin}
          hasta={sentarEn.hasta}
          pending={acciones.ocupado}
          onCerrar={() => setSentarEn(null)}
          onSentar={async (personas) => {
            if (await onSentar([sentarEn.mesa], personas)) setSentarEn(null);
          }}
        />
      )}
    </div>
  );
}
