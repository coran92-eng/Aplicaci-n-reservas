"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { eur, paisDe, senalADescontar } from "@/lib/sala";
import { FUENTE, avisosReserva, notasDe } from "./comun";

const TURNOS = {
  todo: { label: "Todo el día", desde: 0, hasta: 24 * 60 * 2 },
  mediodia: { label: "Mediodía", desde: 0, hasta: 16 * 60 + 30 },
  noche: { label: "Tarde y noche", desde: 16 * 60 + 30, hasta: 24 * 60 * 2 },
} as const;
type Turno = keyof typeof TURNOS;

/** Hoja para la reunión antes del servicio y para cocina. Se imprime tal cual. */
export function HojaServicio({ data, fechaTexto }: { data: PlanningData; fechaTexto: string }) {
  const [turno, setTurno] = useState<Turno>(() => {
    const noche = [...data.reservas, ...data.grandes].some((r) => r.inicio >= 16 * 60 + 30);
    return noche ? "noche" : "todo";
  });
  const { desde, hasta } = TURNOS[turno];
  const lista = [...data.reservas, ...data.grandes]
    .filter((r) => r.fuente !== "walkin" && r.inicio >= desde && r.inicio < hasta)
    .sort((a, b) => a.inicio - b.inicio || a.nombre.localeCompare(b.nombre));

  const personas = lista.reduce((s, r) => s + r.personas, 0);
  const conAvisos = lista.map((r) => ({ r, av: avisosReserva(r) }));

  // Menús para cocina: personas por menú (las que no lo dicen, aparte)
  const menus = new Map<string, number>();
  for (const r of lista) {
    const k = r.menu?.trim() || "Sin indicar (carta o por decidir)";
    menus.set(k, (menus.get(k) ?? 0) + r.personas);
  }
  const alergias = conAvisos.filter((x) => x.av.alergia);
  const vegetarianos = conAvisos.filter((x) => x.av.vegetariano);
  const celebraciones = conAvisos.filter((x) => x.av.celebracion);
  const pendientes = lista.filter((r) => r.pago === "pendiente");
  const descontar = lista.filter((r) => senalADescontar(r.pago, r.senal) !== null);
  const totalDescontar = descontar.reduce((s, r) => s + (r.senal ?? 0), 0);

  const quien = (r: PlanningReserva) => `${r.hora} · ${r.opcion ? r.opcion.nombre : "sin mesa"} · ${r.nombre} (${r.personas} p)`;

  return (
    <div className="space-y-4 print:space-y-3 print:text-[11px]">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {(Object.keys(TURNOS) as Turno[]).map((k) => (
          <button
            key={k}
            onClick={() => setTurno(k)}
            className={`rounded-full border px-3 py-1.5 text-sm ${turno === k ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white"}`}
          >
            {TURNOS[k].label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => window.print()}
          className="ml-auto inline-flex h-10 items-center gap-2 rounded-lg bg-gray-900 px-4 text-sm font-medium text-white"
        >
          <Printer className="h-4 w-4" /> Imprimir
        </button>
      </div>

      <header className="hidden print:block">
        <p className="text-base font-bold">Corte de Manga · Hoja de servicio · {fechaTexto} · {TURNOS[turno].label}</p>
      </header>

      {/* Resumen para la reunión y para cocina */}
      <section className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-3">
          <p className="font-semibold">{lista.length} reservas · {personas} personas</p>
          <p className="mt-2 text-sm font-medium">Para cocina</p>
          <ul className="text-sm text-gray-800">
            {[...menus.entries()].sort((a, b) => b[1] - a[1]).map(([m, p]) => (
              <li key={m}>{m}: <span className="font-semibold">{p} p</span></li>
            ))}
          </ul>
          {vegetarianos.length > 0 && (
            <p className="mt-2 text-sm">🌱 <span className="font-medium">Vegetarianos/veganos en {vegetarianos.length} mesas:</span> {vegetarianos.map((x) => quien(x.r)).join(" · ")}</p>
          )}
          {celebraciones.length > 0 && (
            <p className="mt-2 text-sm">🎂 <span className="font-medium">Celebraciones:</span> {celebraciones.map((x) => quien(x.r)).join(" · ")}</p>
          )}
        </div>
        <div className="space-y-3">
          <div className={`rounded-xl border p-3 ${alergias.length ? "border-red-300 bg-red-50" : "border-gray-200 bg-white"}`}>
            <p className="font-semibold text-red-800">⚠️ Alergias e intolerancias ({alergias.length})</p>
            {alergias.length === 0 ? (
              <p className="text-sm text-gray-600">Ninguna apuntada.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-sm">
                {alergias.map(({ r }) => (
                  <li key={r.id}>
                    <span className="font-medium">{quien(r)}:</span> {notasDe(r) || r.menu}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-3 text-sm">
            <p className="font-semibold">💶 Señales</p>
            {descontar.length > 0 && (
              <p className="mt-1">
                <span className="font-medium">Pagadas, a descontar al cobrar ({eur(totalDescontar)} €):</span>{" "}
                {descontar.map((r) => `${r.opcion ? r.opcion.nombre : r.hora} ${r.nombre}: ${eur(r.senal ?? 0)} €`).join(" · ")}
              </p>
            )}
            {pendientes.length > 0 && (
              <p className="mt-1 text-red-800">
                <span className="font-medium">Sin pagar ({pendientes.length}):</span>{" "}
                {pendientes.map((r) => `${r.hora} ${r.nombre}${r.senal != null ? ` (${eur(r.senal)} €)` : ""}`).join(" · ")}
              </p>
            )}
            {descontar.length === 0 && pendientes.length === 0 && <p className="text-gray-600">Ninguna señal en este turno.</p>}
          </div>
        </div>
      </section>

      {/* Todas las reservas por hora */}
      <section className="overflow-x-auto rounded-xl border border-gray-200 bg-white print:overflow-visible">
        <table className="w-full text-left text-sm print:text-[11px]">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500">
            <tr>
              <th className="px-2 py-2">Hora</th>
              <th className="px-2 py-2">Mesa</th>
              <th className="px-2 py-2">Nombre</th>
              <th className="px-2 py-2">P.</th>
              <th className="px-2 py-2">Menú</th>
              <th className="px-2 py-2">Avisos y notas</th>
              <th className="px-2 py-2">Señal</th>
              <th className="px-2 py-2">Canal</th>
            </tr>
          </thead>
          <tbody>
            {conAvisos.map(({ r, av }) => {
              const pais = paisDe(r.telefono, r.idioma);
              const notas = notasDe(r);
              const desc = senalADescontar(r.pago, r.senal);
              return (
                <tr key={r.id} className={`border-t border-gray-100 align-top ${av.alergia ? "bg-red-50" : ""}`}>
                  <td className="px-2 py-1.5 font-semibold">{r.hora}</td>
                  <td className="px-2 py-1.5">{r.opcion ? r.opcion.mesas.join("+") : <span className="font-semibold text-red-700">sin mesa</span>}</td>
                  <td className="px-2 py-1.5">
                    {r.nombre}
                    {pais && <span className="ml-1 rounded bg-gray-100 px-1 text-xs text-gray-700">{pais}</span>}
                    {r.estado === "llegado" && <span className="ml-1 text-xs text-gray-500">(ha llegado)</span>}
                  </td>
                  <td className="px-2 py-1.5">{r.personas}</td>
                  <td className="px-2 py-1.5">{r.menu ?? "—"}</td>
                  <td className="px-2 py-1.5">
                    {av.alergia && <span className="mr-1 font-semibold text-red-700">⚠️</span>}
                    {av.vegetariano && <span className="mr-1">🌱</span>}
                    {av.celebracion && <span className="mr-1">🎂</span>}
                    {notas || (av.alergia || av.vegetariano || av.celebracion ? "" : "—")}
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap">
                    {desc !== null ? <span className="text-emerald-800">✓ descontar {eur(desc)} €</span> : r.pago === "pendiente" ? <span className="text-red-700">sin pagar{r.senal != null ? ` ${eur(r.senal)} €` : ""}</span> : "—"}
                  </td>
                  <td className="px-2 py-1.5">{FUENTE[r.fuente]}</td>
                </tr>
              );
            })}
            {lista.length === 0 && (
              <tr>
                <td colSpan={8} className="px-2 py-6 text-center text-gray-500">No hay reservas en este turno.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
