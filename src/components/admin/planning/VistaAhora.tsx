"use client";

import { useState } from "react";
import { Armchair, Check, DoorOpen, Phone, Sparkles } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { hhmm } from "@/lib/motor";
import { duracionTexto, horaSalida, menuCorto, minutosTarde, type AvisoTurno } from "@/lib/sala";
import { BotonConfirmar, ChipsAvisos, FUENTE, etiquetaMesa, notasDe } from "./comun";
import { SentarRapido } from "./SentarRapido";
import { BotonesMesa, LineaFicha, Pendiente, TextoTurno } from "./piezas";
import { Cerradas } from "./Cerradas";
import type { Acciones } from "./useAcciones";
import { BOTON_OK, BOTON_PELIGRO, BOTON_SECUNDARIO, CUENTA, PROCEDENCIA, TARJETA, TITULO_BLOQUE } from "./ui";

const VENTANA = 90; // minutos: quién llega de aquí a hora y media

/**
 * Lo que necesita un camarero en el momento: quién llega (y quién va tarde), quién está sentado
 * y qué mesas están libres para sentar sin reserva. Cada bloque tiene su color (ámbar llega, rojo
 * va tarde, azul sentados, verde libre), el mismo que en el plano y en el planning.
 * Dos columnas: llegadas a la izquierda; a la derecha «En mesa» (lo primero) y las mesas libres.
 */
export function VistaAhora({
  data,
  ahoraMin,
  grande,
  nuevas,
  turnos,
  acciones,
  onAbrir,
  onLlegar,
  onSentar,
}: {
  data: PlanningData;
  ahoraMin: number;
  grande: boolean;
  nuevas: Record<string, number>;
  /** Por reserva sentada: quién espera su mesa dentro de poco */
  turnos: Record<string, AvisoTurno | null>;
  acciones: Acciones;
  onAbrir: (r: PlanningReserva) => void;
  onLlegar: (r: PlanningReserva) => void;
  onSentar: (mesas: string[], personas: number) => Promise<boolean>;
}) {
  const [sentarEn, setSentarEn] = useState<{ mesa: string; hasta: number | null } | null>(null);
  const todas = [...data.reservas, ...data.grandes];

  const llegan = todas
    .filter((r) => r.estado !== "llegado" && r.inicio <= ahoraMin + VENTANA && r.inicio + r.duracion > ahoraMin)
    .sort((a, b) => a.inicio - b.inicio);
  const enMesa = todas
    .filter((r) => r.estado === "llegado" && (!r.terminada || r.pendiente) && r.inicio <= ahoraMin + 30 && ahoraMin < r.inicio + r.duracion)
    .sort((a, b) => horaSalida(a) - horaSalida(b));
  const masTarde = todas.filter((r) => r.estado !== "llegado" && r.inicio > ahoraMin + VENTANA);

  const libres: { mesa: string; hasta: number | null }[] = [];
  for (const mesa of data.mesas) {
    const deLaMesa = data.reservas.filter((r) => !r.terminada && r.opcion?.mesas.includes(mesa));
    if (deLaMesa.some((r) => r.inicio <= ahoraMin && ahoraMin < r.inicio + r.duracion)) continue;
    const prox = deLaMesa.filter((r) => r.inicio > ahoraMin).sort((a, b) => a.inicio - b.inicio)[0];
    libres.push({ mesa, hasta: prox ? prox.inicio : null });
  }

  const t = grande
    ? { nombre: "text-2xl", linea: "text-lg", hora: "text-2xl" }
    : { nombre: "text-xl", linea: "text-base", hora: "text-xl" };
  const anillo = (r: PlanningReserva) => (nuevas[r.id] && Date.now() - nuevas[r.id] < 10 * 60 * 1000 ? "ring-4 ring-fuchsia-500/70" : "");
  const vacio = "rounded-2xl border-2 border-dashed border-cdm-linea bg-white/60 px-4 py-4 text-center text-base text-cdm-gris";
  const titulo = `${TITULO_BLOQUE} mb-2`;

  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      {/* Llegadas, a la izquierda */}
      <section aria-labelledby="ahora-llegan">
        <h2 id="ahora-llegan" className={titulo}>
          <DoorOpen className="h-6 w-6 text-llega-texto" aria-hidden="true" />
          Llegan
          <span className={`${CUENTA} bg-llega-fuerte text-white`}>{llegan.length}</span>
          <span className="text-base font-normal text-cdm-gris">en hora y media</span>
        </h2>
        {llegan.length === 0 ? (
          <p className={vacio}>Nadie más en la próxima hora y media.</p>
        ) : (
          <ul className="space-y-2">
            {llegan.map((r) => {
              const tarde = minutosTarde(r.estado, r.inicio, ahoraMin);
              const notas = notasDe(r);
              return (
                <li key={r.id} data-llega className={`relative overflow-hidden ${TARJETA} ${tarde ? "border-2 !border-tarde-fuerte" : ""} ${anillo(r)}`}>
                  <span className={`absolute inset-y-0 left-0 w-2 ${tarde ? "bg-tarde-fuerte" : "bg-llega-borde"}`} aria-hidden="true" />
                  <div className="py-2 pl-4 pr-2">
                    <button type="button" onClick={() => onAbrir(r)} className="flex w-full items-start gap-3 text-left">
                      <span
                        className={`shrink-0 rounded-xl px-2 py-1 text-center font-bold tabular-nums ${t.hora} ${tarde ? "bg-tarde-fuerte text-white" : "border-2 border-llega-borde bg-llega-fondo text-llega-texto"}`}
                      >
                        {r.hora}
                        {tarde > 0 && <span className="block text-sm">+{duracionTexto(tarde)}</span>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate font-bold text-cdm-tinta ${t.nombre}`}>{r.nombre}</span>
                        <span className={`block text-cdm-tinta ${t.linea}`}>
                          <span className="font-bold">{r.personas} p</span> ·{" "}
                          {r.opcion ? <span className="font-bold">{r.opcion.nombre}</span> : <span className="font-bold text-tarde-fuerte">sin mesa</span>}
                          {r.menu ? ` · ${menuCorto(r.menu)}` : ""} ·{" "}
                          <span className={`rounded px-1.5 py-0.5 text-sm font-bold ${PROCEDENCIA[r.fuente].pastilla}`}>{FUENTE[r.fuente]}</span>
                          {r.estado === "pendiente_aprobacion" ? <span className="font-bold text-llega-texto"> · por validar</span> : ""}
                        </span>
                        <ChipsAvisos r={r} grande={grande} />
                        <LineaFicha r={r} />
                        {notas && <span className={`block truncate text-cdm-gris ${t.linea}`}>📝 {notas}</span>}
                        <Pendiente r={r} />
                      </span>
                    </button>
                    <div className="mt-1.5 flex justify-end gap-2">
                      {r.telefono && (
                        <a href={`tel:${r.telefono.replace(/[^\d+]/g, "")}`} className={`${BOTON_SECUNDARIO} mr-auto`}>
                          <Phone className="h-5 w-5" aria-hidden="true" /> <span className="md:sr-only lg:not-sr-only">Llamar</span>
                        </a>
                      )}
                      {r.estado !== "pendiente_aprobacion" && (
                        <BotonConfirmar onConfirm={() => acciones.noVino(r)} disabled={r.pendiente === "no_show"} className={`${BOTON_PELIGRO} whitespace-nowrap`}>
                          No vino
                        </BotonConfirmar>
                      )}
                      <button type="button" disabled={r.pendiente === "no_show"} onClick={() => onLlegar(r)} className={`${BOTON_OK} whitespace-nowrap px-5`}>
                        <Check className="h-5 w-5" aria-hidden="true" /> Ha llegado
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {masTarde.length > 0 && (
          <p className="mt-2 rounded-xl bg-white/70 px-4 py-2 text-base text-cdm-gris">
            Más tarde: <span className="font-bold text-cdm-tinta">{masTarde.length} {masTarde.length === 1 ? "reserva" : "reservas"}</span> (
            {masTarde.reduce((s, r) => s + r.personas, 0)} personas), a partir de las {hhmm(Math.min(...masTarde.map((r) => r.inicio)))}.
          </p>
        )}
      </section>

      <div className="space-y-4">
        {/* En mesa, arriba a la derecha */}
        <section aria-labelledby="ahora-en-mesa">
          <h2 id="ahora-en-mesa" className={titulo}>
            <Armchair className="h-6 w-6 text-sentado-texto" aria-hidden="true" />
            En mesa
            <span className={`${CUENTA} bg-sentado-fuerte text-white`}>{enMesa.length}</span>
          </h2>
          {enMesa.length === 0 ? (
            <p className={vacio}>Nadie sentado ahora mismo.</p>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
              {enMesa.map((r) => {
                const lleva = Math.max(0, ahoraMin - r.inicio);
                return (
                  <li key={r.id} data-mesa className={`relative flex flex-col overflow-hidden ${TARJETA} ${r.sobre > 0 ? "border-2 !border-tarde-fuerte" : ""} ${anillo(r)}`}>
                    <span className={`absolute inset-y-0 left-0 w-2 ${r.sobre > 0 ? "bg-tarde-fuerte" : "bg-sentado-fuerte"}`} aria-hidden="true" />
                    <div className="flex flex-1 flex-col py-2 pl-4 pr-2">
                      <button type="button" onClick={() => onAbrir(r)} className="block min-h-11 w-full text-left">
                        <span className="flex items-center gap-2">
                          <span className="shrink-0 rounded-lg bg-sentado-fuerte px-2 text-base font-bold text-white">{r.opcion ? r.opcion.nombre : "Sin mesa"}</span>
                          <span className={`truncate font-bold text-cdm-tinta ${t.linea}`}>{r.fuente === "walkin" ? r.nombre.replace(/ · mesa .*$/, "") : r.nombre}</span>
                        </span>
                        <span className={`block text-cdm-tinta ${t.linea}`}>
                          <span className="font-bold">{r.personas} p</span> ·{" "}
                          {r.sobre > 0 ? (
                            <span className="font-bold text-tarde-fuerte">se pasan {duracionTexto(r.sobre)}</span>
                          ) : (
                            <>lleva {duracionTexto(lleva)}</>
                          )}{" "}
                          · hasta las <span className="font-bold">{hhmm(horaSalida(r))}</span>
                        </span>
                        <ChipsAvisos r={r} grande={grande} />
                        <Pendiente r={r} />
                      </button>
                      <TextoTurno aviso={turnos[r.id] ?? null} />
                      <div className="mt-auto pt-2">
                        <BotonesMesa r={r} acciones={acciones} />
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Mesas libres */}
        <section aria-labelledby="ahora-libres">
          <h2 id="ahora-libres" className={titulo}>
            <Sparkles className="h-6 w-6 text-libre-texto" aria-hidden="true" />
            Mesas libres
            <span className={`${CUENTA} bg-libre-fuerte text-white`}>{libres.length}</span>
            <span className="text-base font-normal text-cdm-gris">toca para sentar</span>
          </h2>
          {libres.length === 0 ? (
            <p className={vacio}>No queda ninguna mesa libre.</p>
          ) : (
            <div className="grid grid-cols-3 gap-2 lg:grid-cols-4">
              {libres.map(({ mesa, hasta }) => {
                const poco = hasta !== null && hasta - ahoraMin < 60;
                return (
                  <button
                    key={mesa}
                    type="button"
                    onClick={() => setSentarEn({ mesa, hasta })}
                    className={`min-h-14 rounded-xl border-2 px-2 py-1 text-left hover:border-libre-fuerte ${poco ? "border-llega-borde bg-llega-fondo" : "border-libre-borde bg-libre-fondo"}`}
                  >
                    <span className={`block font-bold ${poco ? "text-llega-texto" : "text-libre-texto"} ${grande ? "text-xl" : "text-lg"}`}>{etiquetaMesa(mesa)}</span>
                    <span className={`block text-sm ${poco ? "font-bold text-llega-texto" : "text-libre-texto"}`}>
                      {hasta === null ? "toda la noche" : poco ? `llega ${hhmm(hasta)}` : `hasta ${hhmm(hasta)}`}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <Cerradas cerradas={data.cerradas} acciones={acciones} />
      </div>

      {sentarEn && (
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
