/**
 * Horario de reservas por día de la semana (Coran, 19/12/2026): el bar cierra a una hora distinta
 * según el día y la última reserva online es una hora antes del cierre.
 * Funciones puras y sin imports: se usan en el servidor y en el navegador, y se prueban con node.
 */

/** Hora de cierre de cada día de la semana (0 = domingo … 6 = sábado), «HH:MM». De 00:00 a 05:59 es la madrugada siguiente. */
export type Cierres = Record<number, string>;

/** Lunes a miércoles 23:00, jueves y domingo 00:00, viernes y sábado 01:30. Se cambian en Ajustes. */
export const CIERRES_POR_DEFECTO: Cierres = { 0: "00:00", 1: "23:00", 2: "23:00", 3: "23:00", 4: "00:00", 5: "01:30", 6: "01:30" };

/** La última reserva online, estos minutos antes del cierre. */
export const MARGEN_ULTIMA_RESERVA_MIN = 60;

const HORA_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Minutos del día de servicio: las 00:xx–05:xx cuentan como 24:xx–29:xx (la madrugada de esa noche). */
function minutosServicio(hora: string): number {
  const [h, m] = hora.slice(0, 5).split(":").map(Number);
  return ((h || 0) < 6 ? (h || 0) + 24 : h || 0) * 60 + (m || 0);
}

/** Día de la semana de una fecha «AAAA-MM-DD» (0 = domingo), sin depender de la zona horaria. */
export function diaSemana(fecha: string): number {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** Los cierres guardados en Ajustes (configuracion.cierres_semana). Si falta algo o está mal, los de siempre. */
export function leerCierres(valor: unknown): Cierres {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return CIERRES_POR_DEFECTO;
  const v = valor as Record<string, unknown>;
  const out: Cierres = { ...CIERRES_POR_DEFECTO };
  for (let d = 0; d <= 6; d++) {
    const h = v[String(d)];
    if (h === undefined) continue;
    if (typeof h !== "string" || !HORA_RE.test(h)) return CIERRES_POR_DEFECTO;
    out[d] = h;
  }
  return out;
}

/** Hora de cierre de ese día, «HH:MM». */
export function horaCierre(fecha: string, cierres: Cierres = CIERRES_POR_DEFECTO): string {
  return cierres[diaSemana(fecha)] ?? CIERRES_POR_DEFECTO[diaSemana(fecha)];
}

/** Minuto del servicio en que se acepta la última reserva online de ese día. */
export function ultimaReserva(fecha: string, cierres: Cierres = CIERRES_POR_DEFECTO): number {
  return minutosServicio(horaCierre(fecha, cierres)) - MARGEN_ULTIMA_RESERVA_MIN;
}

/** ¿Se puede reservar online a esa hora ese día? */
export function horaReservable(fecha: string, hora: string, cierres: Cierres = CIERRES_POR_DEFECTO): boolean {
  return minutosServicio(hora) <= ultimaReserva(fecha, cierres);
}

/** De una lista de horas, las que se pueden reservar online ese día. */
export function franjasReservables(fecha: string, franjas: string[], cierres: Cierres = CIERRES_POR_DEFECTO): string[] {
  const tope = ultimaReserva(fecha, cierres);
  return franjas.filter((h) => minutosServicio(h) <= tope);
}

/**
 * Si la duración normal de la reserva no cabe antes del cierre, la hora de cierre («23:00») para
 * avisar al cliente; si cabe, null.
 */
export function avisoCierre(fecha: string, hora: string, duracionMin: number, cierres: Cierres = CIERRES_POR_DEFECTO): string | null {
  const cierre = horaCierre(fecha, cierres);
  return minutosServicio(hora) + duracionMin > minutosServicio(cierre) ? cierre : null;
}

/** Cuánto ocupa la mesa según Ajustes (configuracion.duracion_*_min). Lo que falta o está mal, como siempre. */
export function duracionesDeConfig<T extends object>(config: Record<string, unknown>, porDefecto: T): T {
  const out = { ...porDefecto } as Record<string, number>;
  for (const k of Object.keys(out)) {
    const v = config[`duracion_${k}_min`];
    if (typeof v === "number" && v >= 15 && v <= 600) out[k] = v;
  }
  return out as T;
}

/** La hora de cierre para escribirla: «23:00», o «1:30» (que en castellano y catalán lleva «la», no «las»). */
export function textoCierre(cierre: string): { hora: string; una: boolean } {
  const una = cierre.startsWith("01:");
  return { hora: una ? cierre.slice(1) : cierre, una };
}
