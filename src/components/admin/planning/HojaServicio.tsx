"use client";

import { useState } from "react";
import { ClipboardCheck, Printer } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { numerosMesas } from "@/lib/motor";
import { eur, paisDe, senalADescontar } from "@/lib/sala";
import { FUENTE, avisosReserva, notasDe } from "./comun";
import { Cerradas } from "./Cerradas";
import { BOTON_SECUNDARIO } from "./ui";
import type { Acciones } from "./useAcciones";

const TURNOS = {
  todo: { label: "Todo el día", desde: 0, hasta: 24 * 60 * 2 },
  mediodia: { label: "Mediodía", desde: 0, hasta: 16 * 60 + 30 },
  noche: { label: "Tarde y noche", desde: 16 * 60 + 30, hasta: 24 * 60 * 2 },
} as const;
export type Turno = keyof typeof TURNOS;

/** Hoja para la reunión antes del servicio y para cocina. Se imprime tal cual. */
export function HojaServicio({
  data,
  fechaTexto,
  turnoInicial = "todo",
  acciones,
  onCerrarServicio,
}: {
  data: PlanningData;
  fechaTexto: string;
  turnoInicial?: Turno;
  acciones: Acciones;
  onCerrarServicio: () => void;
}) {
  const [turno, setTurno] = useState<Turno>(turnoInicial);
  const { desde, hasta } = TURNOS[turno];
  const fueraDelTurno = [...data.reservas, ...data.grandes].filter((r) => r.fuente !== "walkin" && (r.inicio < desde || r.inicio >= hasta));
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
            className={`min-h-11 rounded-full border-2 px-4 text-base font-bold ${turno === k ? "border-cdm-verde bg-cdm-verde text-cdm-crema" : "border-cdm-linea bg-white text-cdm-tinta hover:border-cdm-gris"}`}
          >
            {TURNOS[k].label}
          </button>
        ))}
        <span className="flex-1" />
        {data.fecha <= data.hoy && (
          <button type="button" onClick={onCerrarServicio} className={BOTON_SECUNDARIO}>
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" /> Cerrar servicio
          </button>
        )}
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-cdm-verde px-5 text-base font-bold text-cdm-crema hover:bg-cdm-verdeHover"
        >
          <Printer className="h-5 w-5" aria-hidden="true" /> Imprimir
        </button>
      </div>

      {turno !== "todo" && fueraDelTurno.length > 0 && (
        <p className="flex flex-wrap items-center gap-3 rounded-2xl border-2 border-cdm-cobre bg-white px-4 py-3 text-base text-cdm-tinta print:hidden" role="status">
          <span>
            <span className="font-bold">
              {fueraDelTurno.length} {fueraDelTurno.length === 1 ? "reserva" : "reservas"} {turno === "noche" ? "de mediodía" : "de la tarde y la noche"}
            </span>{" "}
            no {fueraDelTurno.length === 1 ? "sale" : "salen"} en esta hoja.
          </span>
          <button
            type="button"
            onClick={() => setTurno("todo")}
            className="min-h-11 rounded-xl border-2 border-cdm-linea bg-white px-4 text-base font-bold text-cdm-tinta hover:border-cdm-gris"
          >
            Ver todo el día
          </button>
        </p>
      )}

      {data.nota && <p className="hidden text-sm font-bold print:block">Nota del día: {data.nota}</p>}

      <header className="hidden print:block">
        <p className="text-base font-bold">Corte de Manga · Hoja de servicio · {fechaTexto} · {TURNOS[turno].label}</p>
      </header>

      {/* Resumen para la reunión y para cocina */}
      <section className="grid gap-3 sm:grid-cols-2 print:grid-cols-2">
        <div className="rounded-2xl border-2 border-cdm-linea bg-white p-4 print:rounded-none print:border print:p-2">
          <p className="text-xl font-bold text-cdm-tinta print:text-sm">{lista.length} reservas · {personas} personas</p>
          <p className="mt-3 text-base font-bold text-cdm-verde print:mt-1 print:text-xs print:text-black">Para cocina</p>
          <ul className="text-base text-cdm-tinta print:text-xs">
            {[...menus.entries()].sort((a, b) => b[1] - a[1]).map(([m, p]) => (
              <li key={m}>{m}: <span className="font-semibold">{p} p</span></li>
            ))}
          </ul>
          {vegetarianos.length > 0 && (
            <p className="mt-2 text-base print:text-xs">🌱 <span className="font-bold">Vegetarianos/veganos en {vegetarianos.length} mesas:</span> {vegetarianos.map((x) => quien(x.r)).join(" · ")}</p>
          )}
          {celebraciones.length > 0 && (
            <p className="mt-2 text-base print:text-xs">🎂 <span className="font-bold">Celebraciones:</span> {celebraciones.map((x) => quien(x.r)).join(" · ")}</p>
          )}
        </div>
        <div className="space-y-3">
          <div className={`rounded-2xl border-2 p-4 print:rounded-none print:border print:p-2 ${alergias.length ? "border-tarde-borde bg-tarde-fondo" : "border-cdm-linea bg-white"}`}>
            <p className="text-lg font-bold text-tarde-texto print:text-sm print:text-black">⚠️ Alergias e intolerancias ({alergias.length})</p>
            {alergias.length === 0 ? (
              <p className="text-base text-cdm-gris print:text-xs">Ninguna apuntada.</p>
            ) : (
              <ul className="mt-1 space-y-1 text-base text-cdm-tinta print:text-xs">
                {alergias.map(({ r }) => (
                  <li key={r.id}>
                    <span className="font-bold">{quien(r)}:</span> {notasDe(r) || r.menu}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-2xl border-2 border-cdm-linea bg-white p-4 text-base text-cdm-tinta print:rounded-none print:border print:p-2 print:text-xs">
            <p className="text-lg font-bold print:text-sm">💶 Señales</p>
            {descontar.length > 0 && (
              <p className="mt-1">
                <span className="font-bold text-libre-texto print:text-black">Pagadas, a descontar al cobrar ({eur(totalDescontar)} €):</span>{" "}
                {descontar.map((r) => `${r.opcion ? r.opcion.nombre : r.hora} ${r.nombre}: ${eur(r.senal ?? 0)} €`).join(" · ")}
              </p>
            )}
            {pendientes.length > 0 && (
              <p className="mt-1 text-tarde-texto print:text-black">
                <span className="font-bold">Sin pagar ({pendientes.length}):</span>{" "}
                {pendientes.map((r) => `${r.hora} ${r.nombre}${r.senal != null ? ` (${eur(r.senal)} €)` : ""}`).join(" · ")}
              </p>
            )}
            {descontar.length === 0 && pendientes.length === 0 && <p className="text-cdm-gris">Ninguna señal en este turno.</p>}
          </div>
        </div>
      </section>

      {/* Todas las reservas por hora */}
      <section className="overflow-x-auto rounded-2xl border-2 border-cdm-linea bg-white print:overflow-visible print:rounded-none print:border">
        <table className="w-full text-left text-base text-cdm-tinta print:text-[11px]">
          <thead className="bg-cdm-crema text-sm font-bold text-cdm-tinta print:bg-white print:text-[10px]">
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
                <tr key={r.id} className={`border-t border-cdm-linea align-top ${av.alergia ? "bg-tarde-fondo print:bg-white" : ""}`}>
                  <td className="px-2 py-1.5 font-bold tabular-nums">{r.hora}</td>
                  <td className="px-2 py-1.5 font-bold">{r.opcion ? numerosMesas(r.opcion.mesas) : <span className="text-tarde-fuerte">sin mesa</span>}</td>
                  <td className="px-2 py-1.5">
                    {r.nombre}
                    {pais && <span className="ml-1 rounded bg-cdm-crema px-1 text-sm text-cdm-tinta print:text-[10px]">{pais}</span>}
                    {r.estado === "llegado" && <span className="ml-1 text-sm text-sentado-texto print:text-[10px]">(ha llegado)</span>}
                  </td>
                  <td className="px-2 py-1.5">{r.personas}</td>
                  <td className="px-2 py-1.5">{r.menu ?? "—"}</td>
                  <td className="px-2 py-1.5">
                    {av.alergia && <span className="mr-1 font-bold text-tarde-fuerte">⚠️</span>}
                    {av.vegetariano && <span className="mr-1">🌱</span>}
                    {av.celebracion && <span className="mr-1">🎂</span>}
                    {notas || (av.alergia || av.vegetariano || av.celebracion ? "" : "—")}
                  </td>
                  <td className="px-2 py-1.5 whitespace-nowrap">
                    {desc !== null ? <span className="font-bold text-libre-texto print:text-black">✓ descontar {eur(desc)} €</span> : r.pago === "pendiente" ? <span className="font-bold text-tarde-fuerte print:text-black">sin pagar{r.senal != null ? ` ${eur(r.senal)} €` : ""}</span> : "—"}
                  </td>
                  <td className="px-2 py-1.5">{FUENTE[r.fuente]}</td>
                </tr>
              );
            })}
            {lista.length === 0 && (
              <tr>
                <td colSpan={8} className="px-2 py-6 text-center text-cdm-gris">No hay reservas en este turno.</td>
              </tr>
            )}
          </tbody>
        </table>
      </section>

      <Cerradas cerradas={data.cerradas} acciones={acciones} />
    </div>
  );
}
