"use client";

import { useState } from "react";
import { Armchair, Check, DoorOpen, Phone, Sparkles } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { hhmm } from "@/lib/motor";
import { duracionTexto, menuCorto, minutosTarde } from "@/lib/sala";
import { BotonConfirmar, ChipsAvisos, FUENTE, etiquetaMesa, notasDe } from "./comun";
import { SentarRapido } from "./SentarRapido";
import { BOTON_OK, BOTON_PELIGRO, BOTON_SECUNDARIO, CUENTA, PROCEDENCIA, TARJETA, TITULO_BLOQUE } from "./ui";

const VENTANA = 90; // minutos: quién llega de aquí a hora y media

/**
 * Lo que necesita un camarero en el momento: quién llega (y quién va tarde), quién está sentado
 * y qué mesas están libres para sentar sin reserva. Cada bloque tiene su color (ámbar llega, rojo
 * va tarde, azul sentados, verde libre), el mismo que en el plano y en el planning.
 * En pantalla ancha (iPad en horizontal) va en dos columnas para verlo todo sin bajar.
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
  extra,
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
  /** Lo que va al final de la columna de la derecha (el «¿Dónde siento a…?») */
  extra?: React.ReactNode;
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

  const t = grande
    ? { nombre: "text-2xl", linea: "text-lg", hora: "text-3xl" }
    : { nombre: "text-xl", linea: "text-base", hora: "text-2xl" };
  const anillo = (r: PlanningReserva) => (nuevas[r.id] && Date.now() - nuevas[r.id] < 10 * 60 * 1000 ? "ring-4 ring-fuchsia-500/70" : "");
  const vacio = "rounded-2xl border-2 border-dashed border-cdm-linea bg-white/60 px-4 py-6 text-center text-base text-cdm-gris";

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        {/* Llegan */}
        <section aria-labelledby="ahora-llegan">
          <h2 id="ahora-llegan" className={`${TITULO_BLOQUE} mb-3`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-llega-fondo text-llega-texto" aria-hidden="true">
              <DoorOpen className="h-5 w-5" />
            </span>
            Llegan
            <span className={`${CUENTA} bg-llega-fuerte text-white`}>{llegan.length}</span>
            <span className="text-base font-normal text-cdm-gris">en la próxima hora y media</span>
          </h2>
          {llegan.length === 0 ? (
            <p className={vacio}>Nadie más en la próxima hora y media.</p>
          ) : (
            <ul className="space-y-3">
              {llegan.map((r) => {
                const tarde = minutosTarde(r.estado, r.inicio, ahoraMin);
                const notas = notasDe(r);
                return (
                  <li key={r.id} className={`relative overflow-hidden ${TARJETA} ${tarde ? "border-2 !border-tarde-fuerte" : ""} ${anillo(r)}`}>
                    <span className={`absolute inset-y-0 left-0 w-2 ${tarde ? "bg-tarde-fuerte" : "bg-llega-borde"}`} aria-hidden="true" />
                    <div className="py-3 pl-5 pr-3">
                      <button type="button" onClick={() => onAbrir(r)} className="flex w-full items-start gap-3 text-left">
                        <span
                          className={`shrink-0 rounded-xl px-3 py-1.5 text-center font-bold tabular-nums ${t.hora} ${tarde ? "bg-tarde-fuerte text-white" : "border-2 border-llega-borde bg-llega-fondo text-llega-texto"}`}
                        >
                          {r.hora}
                          {tarde > 0 && <span className="block text-sm">tarde {duracionTexto(tarde)}</span>}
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
                          <span className="mt-1 block"><ChipsAvisos r={r} grande={grande} /></span>
                          {notas && <span className={`mt-1 block truncate text-cdm-gris ${t.linea}`}>📝 {notas}</span>}
                        </span>
                      </button>
                      <div className="mt-2 flex flex-wrap justify-end gap-2">
                        {r.telefono && (
                          <a href={`tel:${r.telefono.replace(/[^\d+]/g, "")}`} className={BOTON_SECUNDARIO}>
                            <Phone className="h-5 w-5" aria-hidden="true" /> Llamar
                          </a>
                        )}
                        <BotonConfirmar onConfirm={() => onEstado(r, "no_show")} disabled={pending} className={BOTON_PELIGRO}>
                          No vino
                        </BotonConfirmar>
                        <button type="button" disabled={pending} onClick={() => onEstado(r, "llegado")} className={`${BOTON_OK} px-6`}>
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
            <p className="mt-3 rounded-xl bg-white/70 px-4 py-2 text-base text-cdm-gris">
              Más tarde: <span className="font-bold text-cdm-tinta">{masTarde.length} {masTarde.length === 1 ? "reserva" : "reservas"}</span> (
              {masTarde.reduce((s, r) => s + r.personas, 0)} personas), a partir de las {hhmm(Math.min(...masTarde.map((r) => r.inicio)))}. Las ves en Planning.
            </p>
          )}
        </section>

        {/* En mesa */}
        <section aria-labelledby="ahora-en-mesa">
          <h2 id="ahora-en-mesa" className={`${TITULO_BLOQUE} mb-3`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sentado-fondo text-sentado-texto" aria-hidden="true">
              <Armchair className="h-5 w-5" />
            </span>
            En mesa
            <span className={`${CUENTA} bg-sentado-fuerte text-white`}>{enMesa.length}</span>
          </h2>
          {enMesa.length === 0 ? (
            <p className={vacio}>Nadie sentado ahora mismo.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {enMesa.map((r) => {
                const fin = r.inicio + r.duracion;
                const lleva = Math.max(0, ahoraMin - r.inicio);
                return (
                  <li key={r.id} className={`relative overflow-hidden ${TARJETA} ${anillo(r)}`}>
                    <span className="absolute inset-y-0 left-0 w-2 bg-sentado-fuerte" aria-hidden="true" />
                    <div className="py-3 pl-5 pr-3">
                      <button type="button" onClick={() => onAbrir(r)} className="block w-full text-left">
                        <span className="mb-1 inline-block rounded-lg bg-sentado-fuerte px-2 py-0.5 text-base font-bold text-white">
                          {r.opcion ? r.opcion.nombre : "Sin mesa"}
                        </span>
                        <span className={`block truncate font-bold text-cdm-tinta ${t.nombre}`}>
                          {r.fuente === "walkin" ? r.nombre.replace(/ · mesa .*$/, "") : r.nombre}
                        </span>
                        <span className={`block text-cdm-tinta ${t.linea}`}>
                          <span className="font-bold">{r.personas} p</span> · lleva {duracionTexto(lleva)} · mesa hasta las{" "}
                          <span className="font-bold">{hhmm(fin)}</span>
                        </span>
                        <span className="mt-1 block"><ChipsAvisos r={r} grande={grande} /></span>
                      </button>
                      <BotonConfirmar
                        onConfirm={() => onTerminar(r)}
                        disabled={pending}
                        confirmar="¿Seguro que se han ido? Toca otra vez"
                        className={`${BOTON_SECUNDARIO} mt-3 w-full`}
                      >
                        Se han ido · liberar mesa
                      </BotonConfirmar>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <div className="space-y-6 lg:col-span-5">
        {/* Mesas libres */}
        <section aria-labelledby="ahora-libres">
          <h2 id="ahora-libres" className={`${TITULO_BLOQUE} mb-1`}>
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-libre-fondo text-libre-texto" aria-hidden="true">
              <Sparkles className="h-5 w-5" />
            </span>
            Mesas libres
            <span className={`${CUENTA} bg-libre-fuerte text-white`}>{libres.length}</span>
          </h2>
          <p className="mb-3 text-base text-cdm-gris">Toca una para sentar a gente sin reserva.</p>
          {libres.length === 0 ? (
            <p className={vacio}>No queda ninguna mesa libre.</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-2">
              {libres.map(({ mesa, hasta }) => {
                const poco = hasta !== null && hasta - ahoraMin < 60;
                return (
                  <button
                    key={mesa}
                    type="button"
                    onClick={() => setSentarEn({ mesa, hasta })}
                    className="min-h-20 rounded-2xl border-2 border-libre-borde bg-libre-fondo p-3 text-left hover:border-libre-fuerte"
                  >
                    <span className={`block font-bold text-libre-texto ${grande ? "text-2xl" : "text-xl"}`}>{etiquetaMesa(mesa)}</span>
                    {poco ? (
                      <span className="mt-1 inline-block rounded-lg bg-llega-fondo px-2 py-0.5 text-sm font-bold text-llega-texto ring-1 ring-llega-borde">
                        solo {duracionTexto(hasta! - ahoraMin)} · llega {hhmm(hasta!)}
                      </span>
                    ) : (
                      <span className={`block text-libre-texto ${t.linea}`}>
                        {hasta === null ? "libre toda la noche" : `libre hasta las ${hhmm(hasta)}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {extra}
      </div>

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
