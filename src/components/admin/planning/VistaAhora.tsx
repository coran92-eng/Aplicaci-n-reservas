"use client";

import { useState } from "react";
import { Phone } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { hhmm } from "@/lib/motor";
import { duracionTexto, menuCorto, minutosTarde } from "@/lib/sala";
import { BotonConfirmar, ChipsAvisos, FUENTE, etiquetaMesa, notasDe } from "./comun";
import { SentarRapido } from "./SentarRapido";

const VENTANA = 90; // minutos: quién llega de aquí a hora y media

/**
 * Lo que necesita un camarero en el momento: quién llega (y quién va tarde), quién está sentado
 * y qué mesas están libres para sentar sin reserva. Todo con botones grandes.
 */
export function VistaAhora({
  data,
  ahoraMin,
  grande,
  nuevas,
  pending,
  onAbrir,
  onEstado,
  onTerminar,
  onSentar,
}: {
  data: PlanningData;
  ahoraMin: number;
  grande: boolean;
  nuevas: Record<string, number>;
  pending: boolean;
  onAbrir: (r: PlanningReserva) => void;
  onEstado: (r: PlanningReserva, estado: "llegado" | "no_show") => void;
  onTerminar: (r: PlanningReserva) => void;
  onSentar: (mesas: string[], personas: number) => void;
}) {
  const [sentarEn, setSentarEn] = useState<{ mesa: string; hasta: number | null } | null>(null);
  const todas = [...data.reservas, ...data.grandes];

  const llegan = todas
    .filter((r) => r.estado !== "llegado" && r.inicio <= ahoraMin + VENTANA && r.inicio + r.duracion > ahoraMin)
    .sort((a, b) => a.inicio - b.inicio);
  const enMesa = data.reservas
    .filter((r) => r.estado === "llegado" && r.inicio <= ahoraMin + 30 && ahoraMin < r.inicio + r.duracion)
    .sort((a, b) => a.inicio + a.duracion - (b.inicio + b.duracion));
  const masTarde = todas.filter((r) => r.estado !== "llegado" && r.inicio > ahoraMin + VENTANA);

  const libres: { mesa: string; hasta: number | null }[] = [];
  for (const mesa of data.mesas) {
    const deLaMesa = data.reservas.filter((r) => r.opcion?.mesas.includes(mesa));
    if (deLaMesa.some((r) => r.inicio <= ahoraMin && ahoraMin < r.inicio + r.duracion)) continue;
    const prox = deLaMesa.filter((r) => r.inicio > ahoraMin).sort((a, b) => a.inicio - b.inicio)[0];
    libres.push({ mesa, hasta: prox ? prox.inicio : null });
  }

  const t = grande ? { nombre: "text-xl", linea: "text-base", btn: "h-14 px-5 text-base" } : { nombre: "text-lg", linea: "text-sm", btn: "h-12 px-4 text-sm" };
  const anillo = (r: PlanningReserva) => (nuevas[r.id] && Date.now() - nuevas[r.id] < 10 * 60 * 1000 ? "ring-2 ring-fuchsia-500" : "");

  return (
    <div className="space-y-5">
      {/* Llegan */}
      <section>
        <h2 className="mb-2 flex items-baseline gap-2 font-semibold">
          Llegan <span className="text-sm font-normal text-gray-500">en la próxima hora y media · {llegan.length}</span>
        </h2>
        {llegan.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-6 text-center text-sm text-gray-500">
            Nadie más en la próxima hora y media.
          </p>
        ) : (
          <ul className="space-y-2">
            {llegan.map((r) => {
              const tarde = minutosTarde(r.estado, r.inicio, ahoraMin);
              const notas = notasDe(r);
              return (
                <li
                  key={r.id}
                  className={`rounded-xl border bg-white p-3 ${tarde ? "border-red-400" : "border-gray-200"} ${anillo(r)}`}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => onAbrir(r)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <span className={`shrink-0 rounded-lg px-2 py-1 text-center font-semibold ${tarde ? "bg-red-600 text-white" : "bg-gray-900 text-white"} ${grande ? "text-xl" : "text-lg"}`}>
                        {r.hora}
                        {tarde > 0 && <span className="block text-xs font-medium">tarde {duracionTexto(tarde)}</span>}
                      </span>
                      <span className="min-w-0">
                        <span className={`block truncate font-semibold ${t.nombre}`}>{r.nombre}</span>
                        <span className={`block text-gray-700 ${t.linea}`}>
                          {r.personas} p · {r.opcion ? r.opcion.nombre : <span className="font-semibold text-red-700">sin mesa</span>}
                          {r.menu ? ` · ${menuCorto(r.menu)}` : ""} · {FUENTE[r.fuente]}
                          {r.estado === "pendiente_aprobacion" ? " · por validar" : ""}
                        </span>
                        <span className="mt-1 block"><ChipsAvisos r={r} grande={grande} /></span>
                        {notas && <span className={`mt-1 block truncate text-gray-600 ${t.linea}`}>📝 {notas}</span>}
                      </span>
                    </button>
                    <div className="flex shrink-0 flex-wrap gap-2">
                      {r.telefono && (
                        <a href={`tel:${r.telefono.replace(/[^\d+]/g, "")}`} className={`inline-flex items-center gap-1 rounded-xl border border-gray-200 bg-white font-medium ${t.btn}`}>
                          <Phone className="h-4 w-4" /> Llamar
                        </a>
                      )}
                      <BotonConfirmar
                        onConfirm={() => onEstado(r, "no_show")}
                        disabled={pending}
                        className={`rounded-xl border border-gray-200 bg-white font-medium ${t.btn}`}
                      >
                        No vino
                      </BotonConfirmar>
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => onEstado(r, "llegado")}
                        className={`rounded-xl bg-emerald-600 font-semibold text-white disabled:opacity-50 ${t.btn}`}
                      >
                        Ha llegado
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {masTarde.length > 0 && (
          <p className="mt-2 text-sm text-gray-500">
            Más tarde: {masTarde.length} {masTarde.length === 1 ? "reserva" : "reservas"} ({masTarde.reduce((s, r) => s + r.personas, 0)} personas), a partir de las {hhmm(Math.min(...masTarde.map((r) => r.inicio)))}. Las ves en Planning.
          </p>
        )}
      </section>

      {/* En mesa */}
      <section>
        <h2 className="mb-2 flex items-baseline gap-2 font-semibold">
          En mesa <span className="text-sm font-normal text-gray-500">{enMesa.length}</span>
        </h2>
        {enMesa.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-4 text-center text-sm text-gray-500">Nadie sentado ahora mismo.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {enMesa.map((r) => {
              const fin = r.inicio + r.duracion;
              const lleva = Math.max(0, ahoraMin - r.inicio);
              return (
                <li key={r.id} className={`rounded-xl border border-gray-200 bg-white p-3 ${anillo(r)}`}>
                  <button type="button" onClick={() => onAbrir(r)} className="block w-full text-left">
                    <span className={`block font-semibold ${t.nombre}`}>
                      {r.opcion ? r.opcion.nombre : "Sin mesa"} · {r.fuente === "walkin" ? "Sin reserva" : r.nombre}
                    </span>
                    <span className={`block text-gray-700 ${t.linea}`}>
                      {r.personas} p · lleva {duracionTexto(lleva)} · mesa hasta las {hhmm(fin)}
                    </span>
                    <span className="mt-1 block"><ChipsAvisos r={r} grande={grande} /></span>
                  </button>
                  <BotonConfirmar
                    onConfirm={() => onTerminar(r)}
                    disabled={pending}
                    confirmar="¿Seguro que se han ido? Toca otra vez"
                    className={`mt-2 w-full rounded-xl border border-gray-300 bg-gray-50 font-medium ${t.btn}`}
                  >
                    Se han ido · liberar mesa
                  </BotonConfirmar>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Mesas libres */}
      <section>
        <h2 className="mb-2 flex items-baseline gap-2 font-semibold">
          Mesas libres ahora <span className="text-sm font-normal text-gray-500">toca una para sentar sin reserva</span>
        </h2>
        {libres.length === 0 ? (
          <p className="rounded-xl border border-dashed border-gray-300 bg-white px-4 py-4 text-center text-sm text-gray-500">No queda ninguna mesa libre.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {libres.map(({ mesa, hasta }) => {
              const poco = hasta !== null && hasta - ahoraMin < 60;
              return (
                <button
                  key={mesa}
                  type="button"
                  onClick={() => setSentarEn({ mesa, hasta })}
                  className={`rounded-xl border p-3 text-left ${poco ? "border-amber-300 bg-amber-50" : "border-emerald-300 bg-emerald-50"}`}
                >
                  <span className={`block font-semibold ${grande ? "text-xl" : "text-lg"}`}>{etiquetaMesa(mesa)}</span>
                  <span className={`block ${t.linea} ${poco ? "text-amber-900" : "text-emerald-900"}`}>
                    {hasta === null ? "libre toda la noche" : `libre hasta las ${hhmm(hasta)} (${duracionTexto(hasta - ahoraMin)})`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {sentarEn && (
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
