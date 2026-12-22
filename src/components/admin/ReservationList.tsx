"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ChevronRight,
  Users,
  AlertCircle,
  CheckCheck,
} from "lucide-react";
import { cn, formatTime, fechaServicioBarcelona, minutosServicioAhora } from "@/lib/utils";
import { CANAL_LABEL, apunteApp, conRetraso, ordenarPorHora, totalesDia, turnoDe, visiblesEnElDia, type Apunte } from "@/lib/canales";
import { ReservationModal } from "./ReservationModal";
import type { Reserva } from "@/lib/supabase/types";
import { updateEstadoReserva } from "@/actions/reservas";

// ─── Status configuration ────────────────────────────────────────────────────

interface StatusConfig {
  label: string;
  border: string;
  badge: string;
}

const STATUS_CONFIG: Record<string, StatusConfig> = {
  confirmada: {
    label: "Confirmada",
    border: "border-l-4 border-l-green-500",
    badge: "bg-green-50 text-green-700 border border-green-200",
  },
  llegado: {
    label: "Ha llegado",
    border: "border-l-4 border-l-blue-500",
    badge: "bg-blue-50 text-blue-700 border border-blue-200",
  },
  pendiente_aprobacion: {
    label: "Pendiente",
    border: "border-l-4 border-l-amber-400",
    badge: "bg-amber-50 text-amber-700 border border-amber-200",
  },
  cancelada: {
    label: "Cancelada",
    border: "border-l-4 border-l-gray-200",
    badge: "bg-gray-100 text-gray-400",
  },
  no_show: {
    label: "No show",
    border: "border-l-4 border-l-red-500",
    badge: "bg-red-50 text-red-600 border border-red-200",
  },
  rechazada: {
    label: "Rechazada",
    border: "border-l-4 border-l-gray-200",
    badge: "bg-gray-100 text-gray-400",
  },
};

function EtiquetaCanal({ texto }: { texto: string }) {
  return <span className="inline-block mt-1 rounded-full border border-gray-300 bg-gray-50 px-2 py-0.5 text-xs font-semibold text-gray-700">{texto}</span>;
}

// ─── Section header ───────────────────────────────────────────────────────────

function SectionHeader({
  label,
  count,
  personas,
}: {
  label: string;
  count: number;
  personas: number;
}) {
  return (
    <div className="px-4 pt-5 pb-2 flex items-center gap-3">
      <span className="text-[11px] font-bold tracking-[0.15em] uppercase text-gray-400 whitespace-nowrap">
        {label} · {count} {count === 1 ? "reserva" : "reservas"} · {personas}{" "}
        {personas === 1 ? "persona" : "personas"}
      </span>
      <div className="flex-1 h-px bg-gray-100" />
    </div>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────

interface Props {
  reservas: Reserva[];
  /** TheFork, WhatsApp, teléfono y las apuntadas en el bar: se editan en el planning */
  externas: Apunte[];
  currentDate: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function ReservationList({
  reservas: initialReservas,
  externas,
  currentDate,
}: Props) {
  const [reservas, setReservas] = useState(initialReservas);
  const [selected, setSelected] = useState<Reserva | null>(null);
  const [reloj, setReloj] = useState(() => ({ hoy: fechaServicioBarcelona(), ahora: minutosServicioAhora() }));
  const [markingArrived, setMarkingArrived] = useState<string | null>(null);
  const [errorLlegada, setErrorLlegada] = useState(false);

  // Reconciliar con el servidor cuando la página se refresca (router.refresh):
  // sin esto el estado local quedaría congelado con las reservas del montaje.
  useEffect(() => {
    setReservas(initialReservas);
  }, [initialReservas]);

  // Hora al día para los avisos de retraso
  useEffect(() => {
    const id = setInterval(() => setReloj({ hoy: fechaServicioBarcelona(), ahora: minutosServicioAhora() }), 30_000);
    return () => clearInterval(id);
  }, []);

  function handleUpdate(id: string, updates: Partial<Reserva>) {
    setReservas((prev) =>
      prev.map((r) => (r.id === id ? { ...r, ...updates } : r))
    );
    if (selected?.id === id) {
      setSelected((prev) => (prev ? { ...prev, ...updates } : null));
    }
  }

  const markArrived = useCallback(
    async (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      setMarkingArrived(id);
      setErrorLlegada(false);
      // Capture current state before optimistic update for rollback
      let prevEstado: Reserva["estado"] = "confirmada";
      setReservas((prev) => {
        const found = prev.find((r) => r.id === id);
        if (found) prevEstado = found.estado;
        return prev.map((r) =>
          r.id === id ? { ...r, estado: "llegado" } : r
        );
      });
      const res = await updateEstadoReserva(id, "llegado").catch(() => ({ ok: false }));
      if (!res.ok) {
        setReservas((prev) =>
          prev.map((r) => (r.id === id ? { ...r, estado: prevEstado } : r))
        );
        setErrorLlegada(true);
      }
      setMarkingArrived(null);
    },
    []
  );

  const isToday = currentDate === reloj.hoy;

  // Todos los canales juntos, en orden de servicio (las 00:xx, al final)
  const porId = new Map(reservas.map((r) => [r.id, r]));
  const lista = ordenarPorHora(visiblesEnElDia([...reservas.map(apunteApp), ...externas]));
  const turnos = [
    { clave: "almuerzo", label: "Almuerzo" },
    { clave: "cena", label: "Cena" },
    { clave: "madrugada", label: "Madrugada" },
  ].map((t) => {
    const filas = lista.filter((r) => turnoDe(r.hora) === t.clave);
    return { ...t, filas, ...totalesDia(filas) };
  });

  // ── Empty state ──────────────────────────────────────────────────────────
  if (lista.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-32 px-8 text-center">
        <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center mb-4">
          <Users className="h-8 w-8 text-gray-300" />
        </div>
        <p className="text-gray-900 font-semibold text-lg">Sin reservas</p>
        <p className="text-gray-400 text-sm mt-1">
          No hay reservas para este día
        </p>
      </div>
    );
  }

  // ── Render a single reservation card ────────────────────────────────────
  function ReservationCard({ reserva }: { reserva: Reserva }) {
    const status = STATUS_CONFIG[reserva.estado] ?? STATUS_CONFIG.confirmada;
    const isCancelled =
      reserva.estado === "cancelada" || reserva.estado === "rechazada";
    const late = conRetraso(reserva, isToday, reloj.ahora);
    const sinReserva = apunteApp(reserva).canal === "sin_reserva";
    const isConfirmada = reserva.estado === "confirmada";

    return (
      <div className="mx-3 mb-2">
        <div
          className={cn(
            "bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden",
            status.border,
            late && "ring-2 ring-red-500"
          )}
        >
          {/* Main button — opens modal */}
          <button
            type="button"
            onClick={() => setSelected(reserva)}
            className="w-full flex items-center gap-4 px-4 py-4 text-left"
          >
            {/* Time */}
            <span
              className={cn(
                "text-[22px] font-bold tabular-nums w-16 shrink-0",
                isCancelled ? "line-through text-gray-400" : "text-gray-900"
              )}
            >
              {formatTime(reserva.hora)}
            </span>

            {/* Name + phone + notes */}
            <div className="flex-1 min-w-0">
              <p
                className={cn(
                  "text-[15px] font-semibold truncate",
                  isCancelled ? "line-through text-gray-400" : "text-gray-900"
                )}
              >
                {reserva.nombre} {reserva.apellido}
              </p>
              {sinReserva && <EtiquetaCanal texto={CANAL_LABEL.sin_reserva} />}
              {!isCancelled && reserva.telefono && (
                <p className="text-sm text-gray-400 mt-0.5 truncate">
                  {reserva.telefono}
                </p>
              )}
              {!isCancelled && reserva.notas_cliente && (
                <p className="text-xs text-amber-700 bg-amber-50 rounded px-1.5 py-0.5 mt-1 line-clamp-2 leading-snug">
                  {reserva.notas_cliente}
                </p>
              )}
            </div>

            {/* Right column: guests + badge + reconfirmed */}
            <div className="flex flex-col items-end gap-1.5 shrink-0">
              {/* Guests */}
              <span className="flex items-center gap-1 text-sm text-gray-500">
                <Users className="h-4 w-4" />
                {reserva.personas}p
              </span>

              {/* Late badge or status badge */}
              {late ? (
                <span className="flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-full px-2 py-0.5">
                  <AlertCircle className="h-3 w-3" />
                  Retraso
                </span>
              ) : (
                <span
                  className={cn(
                    "text-xs font-medium px-2 py-0.5 rounded-full",
                    status.badge
                  )}
                >
                  {status.label}
                </span>
              )}

              {/* Reconfirmed badge — only for confirmada */}
              {reserva.reconfirmado && reserva.estado === "confirmada" && (
                <span className="text-xs font-semibold text-green-600 bg-green-50 border border-green-200 rounded-full px-2 py-0.5 leading-none">
                  ✓ Conf.
                </span>
              )}
            </div>

            <ChevronRight className="h-5 w-5 text-gray-300 shrink-0" />
          </button>

          {/* "Ha llegado" button — only for confirmada */}
          {isConfirmada && (
            <div className="border-t border-gray-50 px-4 py-2.5">
              <button
                type="button"
                onClick={(e) => markArrived(reserva.id, e)}
                disabled={markingArrived === reserva.id}
                className="w-full flex items-center justify-center gap-2 h-11 rounded-xl bg-gray-900 text-white text-sm font-medium hover:bg-gray-800 active:bg-gray-700 transition-colors disabled:opacity-50"
              >
                <CheckCheck className="h-4 w-4" />
                Ha llegado
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── Reserva de TheFork, WhatsApp, teléfono o del bar: se abre en el planning ──
  function TarjetaExterna({ r }: { r: Apunte }) {
    const status = STATUS_CONFIG[r.estado] ?? STATUS_CONFIG.confirmada;
    const cancelada = r.estado === "cancelada";
    const late = conRetraso(r, isToday, reloj.ahora);

    return (
      <div className="mx-3 mb-2">
        <Link
          href={`/admin/planning/${currentDate}?reserva=${r.id}`}
          className={cn(
            "flex items-center gap-4 px-4 py-4 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden",
            status.border,
            late && "ring-2 ring-red-500"
          )}
        >
          <span className={cn("text-[22px] font-bold tabular-nums w-16 shrink-0", cancelada ? "line-through text-gray-400" : "text-gray-900")}>
            {r.hora}
          </span>
          <span className="flex-1 min-w-0">
            <span className={cn("block text-[15px] font-semibold truncate", cancelada ? "line-through text-gray-400" : "text-gray-900")}>
              {r.nombre}
            </span>
            <EtiquetaCanal texto={CANAL_LABEL[r.canal]} />
            {!cancelada && r.telefono && <span className="block text-sm text-gray-400 mt-0.5 truncate">{r.telefono}</span>}
            {!cancelada && r.notas && (
              <span className="block text-xs text-amber-700 bg-amber-50 rounded px-1.5 py-0.5 mt-1 line-clamp-2 leading-snug">{r.notas}</span>
            )}
            <span className="block text-xs text-gray-500 underline mt-1">Abrir en el planning</span>
          </span>
          <span className="flex flex-col items-end gap-1.5 shrink-0">
            <span className="flex items-center gap-1 text-sm text-gray-500">
              <Users className="h-4 w-4" />
              {r.personas}p
            </span>
            {late ? (
              <span className="flex items-center gap-1 text-xs font-semibold text-red-600 bg-red-50 border border-red-200 rounded-full px-2 py-0.5">
                <AlertCircle className="h-3 w-3" />
                Retraso
              </span>
            ) : (
              <span className={cn("text-xs font-medium px-2 py-0.5 rounded-full", status.badge)}>{status.label}</span>
            )}
          </span>
          <ChevronRight className="h-5 w-5 text-gray-300 shrink-0" />
        </Link>
      </div>
    );
  }

  return (
    <>
      {errorLlegada && (
        <p role="alert" className="mx-4 mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          No se ha podido marcar la llegada. Actualiza la página y vuelve a probar.
        </p>
      )}

      {turnos.map(
        (t) =>
          t.filas.length > 0 && (
            <section key={t.clave}>
              <SectionHeader label={t.label} count={t.reservas} personas={t.personas} />
              {t.filas.map((f) =>
                f.tipo === "app" ? (
                  <ReservationCard key={f.id} reserva={porId.get(f.id)!} />
                ) : (
                  <TarjetaExterna key={f.id} r={f} />
                )
              )}
            </section>
          )
      )}

      {/* ── Modal ────────────────────────────────────────────────────────── */}
      {selected && (
        <ReservationModal
          reserva={selected}
          onClose={() => setSelected(null)}
          onUpdate={handleUpdate}
        />
      )}
    </>
  );
}
