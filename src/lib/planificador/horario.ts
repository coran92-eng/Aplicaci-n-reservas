// Horario del bar por día de la semana y reglas de la última reserva online.
// Confirmado por el dueño (dic 2026): primera franja reservable 08:30;
// cierre L–X 23:00, J 00:00, V–S 01:30, D 00:00; se puede reservar online
// hasta 1 hora antes del cierre. A quien reserve con poco margen antes del
// cierre se le avisa de a qué hora cierra el bar.

import { duracionPorDefecto, horaLocal, minutosAbsolutos } from "./motor";
import type { ServicioCfg } from "./tipos";

/** Cierre por día de la semana del día de servicio (0 = domingo … 6 = sábado). */
export const CIERRES_POR_DEFECTO: Record<number, string> = {
  0: "00:00",
  1: "23:00",
  2: "23:00",
  3: "23:00",
  4: "00:00",
  5: "01:30",
  6: "01:30",
};

export const PRIMERA_FRANJA = "08:30";
export const MARGEN_ULTIMA_RESERVA_MIN = 60;

export interface Horario {
  cierres: Record<number, string>;
  primeraFranja: string;
  margenUltimaReservaMin: number;
}

export const HORARIO_POR_DEFECTO: Horario = {
  cierres: CIERRES_POR_DEFECTO,
  primeraFranja: PRIMERA_FRANJA,
  margenUltimaReservaMin: MARGEN_ULTIMA_RESERVA_MIN,
};

function diaSemana(fecha: string): number {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Minuto absoluto del cierre de un día de servicio (00:00 y 01:30 caen ya en el día siguiente). */
export function cierreDe(fecha: string, horario: Horario = HORARIO_POR_DEFECTO): number {
  return minutosAbsolutos(fecha, horario.cierres[diaSemana(fecha)]);
}

/** Franjas de 15 min que se pueden reservar online ese día, de la primera a la última. */
export function franjasReservables(fecha: string, horario: Horario = HORARIO_POR_DEFECTO): string[] {
  const desde = minutosAbsolutos(fecha, horario.primeraFranja);
  const hasta = cierreDe(fecha, horario) - horario.margenUltimaReservaMin;
  const out: string[] = [];
  for (let t = desde; t <= hasta; t += 15) out.push(horaLocal(t));
  return out;
}

export interface AvisoCierre {
  /** "HH:MM" en que cierra el bar. */
  cierra: string;
  /** Minutos que tendrá el grupo desde su hora hasta el cierre. */
  minutosHastaCierre: number;
}

/**
 * Si a un grupo no le da tiempo a la duración normal del servicio antes del
 * cierre, devuelve el aviso a mostrar («Hoy cerramos a las 23:00»); si no, null.
 */
export function avisoCierre(
  fecha: string,
  hora: string,
  opciones: { horario?: Horario; servicios?: ServicioCfg[] } = {},
): AvisoCierre | null {
  const horario = opciones.horario ?? HORARIO_POR_DEFECTO;
  const inicio = minutosAbsolutos(fecha, hora);
  const cierre = cierreDe(fecha, horario);
  const dur = duracionPorDefecto(hora.slice(0, 5), opciones.servicios);
  if (inicio + dur <= cierre) return null;
  return { cierra: horaLocal(cierre), minutosHastaCierre: Math.max(0, cierre - inicio) };
}
