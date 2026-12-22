"use client";

// Piezas que salen en varias pantallas del planning.
import { useEffect } from "react";
import { X } from "lucide-react";
import type { PlanningReserva } from "@/components/admin/PlanningBoard";
import { textoFicha, type AccionCola, type AvisoTurno } from "@/lib/sala";
import { useConexion } from "./conexion";
import { useCola } from "./cola";
import { BotonConfirmar, etiquetaMesa } from "./comun";
import { BOTON_SECUNDARIO } from "./ui";
import type { Acciones } from "./useAcciones";

const PENDIENTE: Record<AccionCola, string> = { llegado: "Ha llegado", no_show: "No vino", se_han_ido: "Se han ido" };

/** «pendiente de guardar»: solo cuando de verdad no se ha podido enviar todavía. */
export function Pendiente({ r }: { r: PlanningReserva }) {
  const { online } = useConexion();
  const { atascada } = useCola();
  if (!r.pendiente || (online && !atascada)) return null;
  return (
    <span className="inline-block rounded-lg border-2 border-dashed border-cdm-tinta bg-white px-2 py-0.5 text-sm font-bold text-cdm-tinta">
      {PENDIENTE[r.pendiente]} · pendiente de guardar
    </span>
  );
}

/** Lo que sabemos del cliente, en una línea. */
export function LineaFicha({ r, entera = false }: { r: PlanningReserva; entera?: boolean }) {
  const texto = textoFicha(r.ficha);
  if (!texto && !r.sinEmail) return null;
  return (
    <span className="block">
      {texto && <span className={`block text-base font-bold text-violet-800 ${entera ? "" : "truncate"}`}>★ {texto}</span>}
      {r.sinEmail && (
        <span className="inline-block rounded-lg bg-llega-fondo px-2 py-0.5 text-sm font-bold text-llega-texto ring-1 ring-llega-borde">
          {entera ? "No le llegó el email de confirmación" : "sin email"}
        </span>
      )}
    </span>
  );
}

export function TextoTurno({ aviso }: { aviso: AvisoTurno | null }) {
  if (!aviso) return null;
  return (
    <p className="mt-2 rounded-lg border-2 border-llega-borde bg-llega-fondo px-2 py-1 text-base font-bold text-llega-texto">
      {etiquetaMesa(aviso.mesa)}: {aviso.nombre} ({aviso.personas}) llega a las {aviso.hora}
    </p>
  );
}

/** «Se han ido», y «+15» / «+30» cuando se pasan de su hora. */
export function BotonesMesa({ r, acciones, sobre = r.sobre, alTerminar }: { r: PlanningReserva; acciones: Acciones; sobre?: number; alTerminar?: () => void }) {
  return (
    <div className="flex gap-2">
      <BotonConfirmar
        onConfirm={() => {
          acciones.seHanIdo(r);
          alTerminar?.();
        }}
        disabled={r.pendiente === "se_han_ido"}
        confirmar="¿Seguro? Toca otra vez"
        className={`${BOTON_SECUNDARIO} flex-1`}
      >
        Se han ido
      </BotonConfirmar>
      {sobre > 0 &&
        [15, 30].map((m) => (
          <button key={m} type="button" disabled={acciones.ocupado} onClick={() => void acciones.alargar(r, m)} className={`${BOTON_SECUNDARIO} !px-3`} aria-label={`Siguen ${m} minutos más`}>
            +{m}
          </button>
        ))}
    </div>
  );
}

/** Ventana encima de la pantalla. Con `fija`, tocar fuera no la cierra (para no perder lo escrito). */
export function Ventana({
  titulo,
  onCerrar,
  children,
  ancho = "sm:max-w-xl",
  fija = false,
  oculta = false,
}: {
  titulo: React.ReactNode;
  onCerrar: () => void;
  children: React.ReactNode;
  ancho?: string;
  fija?: boolean;
  oculta?: boolean;
}) {
  useEffect(() => {
    if (oculta) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onCerrar, oculta]);
  return (
    <div className={`fixed inset-0 z-[60] items-end justify-center bg-cdm-tinta/50 sm:items-center print:hidden ${oculta ? "hidden" : "flex"}`} onClick={fija ? undefined : onCerrar}>
      <div className={`max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl ${ancho}`} onClick={(e) => e.stopPropagation()} role="dialog">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b-2 border-cdm-linea bg-white px-5 py-3">
          <div className="min-w-0 text-xl font-bold text-cdm-tinta">{titulo}</div>
          <button type="button" onClick={onCerrar} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-cdm-crema text-cdm-tinta" aria-label="Cerrar">
            <X className="h-6 w-6" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}
