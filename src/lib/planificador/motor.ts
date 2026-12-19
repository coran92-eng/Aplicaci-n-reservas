// Motor del planificador de mesas: funciones puras, sin base de datos ni React,
// para poder probarlas a fondo. La app solo le pasa la sala, las ocupaciones
// del día y la pregunta ("¿qué mesa le doy a este grupo?", "¿qué cabe a las 21:30?").

import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import type {
  Hueco,
  Ocupacion,
  Opcion,
  Sala,
  ServicioCfg,
  Sugerencia,
} from "./tipos";

export const ZONA_HORARIA = "Europe/Madrid";

export const SERVICIOS_POR_DEFECTO: ServicioCfg[] = [
  { id: "desayuno", desde: "08:30", duracionMin: 60 },
  { id: "comida", desde: "12:00", duracionMin: 90 },
  { id: "cena", desde: "19:00", duracionMin: 135 },
];

// ── Tiempo ────────────────────────────────────────────────────────────────

function aMinutosDelDia(hora: string): number {
  const [h, m] = hora.split(":").map((x) => parseInt(x, 10));
  return h * 60 + (m || 0);
}

/**
 * Hasta esta hora, una reserva pertenece a la noche del día anterior.
 * Es la misma regla que usan los emails: "00:30 del viernes" = madrugada del
 * viernes al sábado, guardada con fecha del viernes (día de servicio).
 */
export const CORTE_MADRUGADA = "06:00";

function sumarDias(fecha: string, dias: number): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + dias));
  return t.toISOString().slice(0, 10);
}

/**
 * Minutos absolutos de una reserva: fecha = día de servicio, hora en Barcelona.
 * Las horas de madrugada (antes de CORTE_MADRUGADA) caen en el día siguiente.
 */
export function minutosAbsolutos(fecha: string, hora: string): number {
  const hhmm = hora.slice(0, 5);
  const dia = aMinutosDelDia(hhmm) < aMinutosDelDia(CORTE_MADRUGADA) ? sumarDias(fecha, 1) : fecha;
  return Math.round(fromZonedTime(`${dia}T${hhmm}:00`, ZONA_HORARIA).getTime() / 60000);
}

/** "HH:MM" en Barcelona de un minuto absoluto. */
export function horaLocal(minAbs: number): string {
  return formatInTimeZone(new Date(minAbs * 60000), ZONA_HORARIA, "HH:mm");
}

/**
 * Servicio al que pertenece una hora. Las horas de madrugada (antes del primer
 * servicio, p. ej. 00:30) cuentan como cena.
 */
export function servicioDeHora(hora: string, servicios: ServicioCfg[] = SERVICIOS_POR_DEFECTO): ServicioCfg {
  const orden = [...servicios].sort((a, b) => aMinutosDelDia(a.desde) - aMinutosDelDia(b.desde));
  const m = aMinutosDelDia(hora);
  if (m < aMinutosDelDia(orden[0].desde)) return orden[orden.length - 1];
  let actual = orden[0];
  for (const s of orden) if (aMinutosDelDia(s.desde) <= m) actual = s;
  return actual;
}

export function duracionPorDefecto(hora: string, servicios: ServicioCfg[] = SERVICIOS_POR_DEFECTO): number {
  return servicioDeHora(hora, servicios).duracionMin;
}

/**
 * Intervalo que ocupa una reserva. Si se ha marcado que el grupo ya se fue,
 * la mesa queda libre desde ese momento.
 */
export function intervaloReserva(args: {
  fecha: string;
  hora: string;
  duracionMin?: number | null;
  finReal?: number | null;
  servicios?: ServicioCfg[];
}): { inicio: number; fin: number } {
  const inicio = minutosAbsolutos(args.fecha, args.hora);
  const dur = args.duracionMin ?? duracionPorDefecto(args.hora.slice(0, 5), args.servicios);
  let fin = inicio + dur;
  if (args.finReal != null && args.finReal < fin) fin = Math.max(inicio, args.finReal);
  return { inicio, fin };
}

// ── Sala ─────────────────────────────────────────────────────────────────

/** Todas las formas de sentar a alguien: cada mesa sola y cada combinación. */
export function opciones(sala: Sala, zonasAbiertas?: Iterable<string>): Opcion[] {
  const abiertas = zonasAbiertas ? new Set(zonasAbiertas) : null;
  const ok = (zona: string) => !abiertas || abiertas.has(zona);
  return [
    ...sala.unidades.filter((u) => ok(u.zona)).map((u) => ({
      id: u.id,
      nombre: u.nombre,
      zona: u.zona,
      unidades: [u.id],
      capMin: u.capMin,
      capMax: u.capMax,
      esCombinacion: false,
    })),
    ...sala.combinaciones.filter((c) => ok(c.zona)).map((c) => ({
      id: c.id,
      nombre: c.nombre,
      zona: c.zona,
      unidades: [...c.unidades],
      capMin: c.capMin,
      capMax: c.capMax,
      esCombinacion: true,
    })),
  ];
}

function solapa(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

export function unidadesOcupadas(
  ocupaciones: Ocupacion[],
  inicio: number,
  fin: number,
  excluirReservaId?: string,
): Set<string> {
  const out = new Set<string>();
  for (const o of ocupaciones) {
    if (o.reservaId === excluirReservaId) continue;
    if (solapa(o.inicio, o.fin, inicio, fin)) o.unidades.forEach((u) => out.add(u));
  }
  return out;
}

export function opcionesLibres(
  ops: Opcion[],
  ocupaciones: Ocupacion[],
  inicio: number,
  fin: number,
  excluirReservaId?: string,
): Opcion[] {
  const ocupadas = unidadesOcupadas(ocupaciones, inicio, fin, excluirReservaId);
  return ops.filter((o) => o.unidades.every((u) => !ocupadas.has(u)));
}

function maxCap(ops: Opcion[]): number {
  return ops.reduce((m, o) => Math.max(m, o.capMax), 0);
}

// ── Sugerencias ──────────────────────────────────────────────────────────

const PESO = {
  sitioSobrante: 10,
  /** Por cada mesa física de más que hay que mover para juntar. */
  mesaExtra: 6,
  zona: 6,
  plazaPerdida: 1,
  opcionBloqueada: 0.5,
};

/**
 * Mesas que mejor encajan para un grupo, de mejor a peor. Criterios: que sobre
 * el menor número de sitios, juntar las menos mesas posible, la planta preferida
 * y no romper las combinaciones grandes (p. ej. no partir la fila 1–6 por el medio).
 */
export function sugerir(args: {
  sala: Sala;
  ocupaciones: Ocupacion[];
  personas: number;
  inicio: number;
  fin: number;
  zonasAbiertas?: Iterable<string>;
  excluirReservaId?: string;
  max?: number;
}): Sugerencia[] {
  const { sala, ocupaciones, personas, inicio, fin, excluirReservaId } = args;
  const ops = opciones(sala, args.zonasAbiertas);
  const libres = opcionesLibres(ops, ocupaciones, inicio, fin, excluirReservaId);
  const prioridadZona = new Map(sala.zonas.map((z) => [z.id, z.prioridad]));
  const orden = new Map(sala.unidades.map((u) => [u.id, u.orden]));
  const mesaFisica = new Map(sala.unidades.map((u) => [u.id, u.mesa ?? u.id]));
  const mesasQueJuntar = (o: Opcion) => new Set(o.unidades.map((u) => mesaFisica.get(u) ?? u)).size;

  const candidatas = libres.filter((o) => o.capMin <= personas && personas <= o.capMax);

  const res: Sugerencia[] = candidatas.map((op) => {
    const motivos: string[] = [];
    const sobran = op.capMax - personas;
    const extra = mesasQueJuntar(op) - 1;
    const zona = prioridadZona.get(op.zona) ?? 0;

    const deMismaZona = libres.filter((o) => o.zona === op.zona);
    const tras = deMismaZona.filter((o) => o.unidades.every((u) => !op.unidades.includes(u)));
    const bloqueadas = deMismaZona.length - tras.length - 1;
    const plazasPerdidas = maxCap(deMismaZona) - maxCap(tras);

    if (sobran === 0) motivos.push("Encaja justo");
    else motivos.push(`Sobran ${sobran} sitio${sobran === 1 ? "" : "s"}`);
    if (extra > 0) motivos.push(`Junta ${extra + 1} mesas`);
    if (zona > 0) motivos.push(sala.zonas.find((z) => z.id === op.zona)?.nombre ?? op.zona);
    if (plazasPerdidas > 0) {
      const nombreZona = sala.zonas.find((z) => z.id === op.zona)?.nombre.toLowerCase() ?? op.zona;
      motivos.push(`Deja el grupo máximo de la ${nombreZona} en ${maxCap(tras)}`);
    }

    const puntuacion =
      PESO.sitioSobrante * sobran +
      PESO.mesaExtra * extra +
      PESO.zona * zona +
      PESO.plazaPerdida * plazasPerdidas +
      PESO.opcionBloqueada * Math.max(0, bloqueadas);

    return { opcion: op, puntuacion, motivos };
  });

  const primerOrden = (o: Opcion) => Math.min(...o.unidades.map((u) => orden.get(u) ?? 99));
  res.sort((a, b) => a.puntuacion - b.puntuacion || primerOrden(a.opcion) - primerOrden(b.opcion));
  return res.slice(0, args.max ?? 5);
}

// ── Huecos por franja ────────────────────────────────────────────────────

/**
 * Para cada franja (de 15 en 15 por defecto): el grupo más grande que aún cabe
 * empezando ahí con la duración por defecto de ese servicio, y qué mesas están
 * libres en ese momento. Responde al "¿tenéis para 6 a las 21:30?".
 */
export function huecos(args: {
  sala: Sala;
  ocupaciones: Ocupacion[];
  desde: number;
  hasta: number;
  pasoMin?: number;
  zonasAbiertas?: Iterable<string>;
  servicios?: ServicioCfg[];
}): Hueco[] {
  const paso = args.pasoMin ?? 15;
  const ops = opciones(args.sala, args.zonasAbiertas);
  const unidadesSala = new Set(ops.flatMap((o) => o.unidades));
  const out: Hueco[] = [];
  for (let t = args.desde; t < args.hasta; t += paso) {
    const dur = duracionPorDefecto(horaLocal(t), args.servicios);
    const libres = opcionesLibres(ops, args.ocupaciones, t, t + dur);
    const ahora = unidadesOcupadas(args.ocupaciones, t, t + 1);
    out.push({
      inicio: t,
      maxGrupo: maxCap(libres),
      unidadesLibres: [...unidadesSala].filter((u) => !ahora.has(u)),
    });
  }
  return out;
}

/** ¿Cabe un grupo de N a esta hora? Devuelve la mejor opción o null. */
export function cabe(args: {
  sala: Sala;
  ocupaciones: Ocupacion[];
  personas: number;
  inicio: number;
  duracionMin?: number;
  zonasAbiertas?: Iterable<string>;
  servicios?: ServicioCfg[];
}): Sugerencia | null {
  const dur = args.duracionMin ?? duracionPorDefecto(horaLocal(args.inicio), args.servicios);
  const s = sugerir({ ...args, fin: args.inicio + dur, max: 1 });
  return s[0] ?? null;
}

// ── «¿Dónde los siento?» (camareros: walk-in o llamada) ──────────────────

/**
 * Hasta cuándo están libres unas mesas a partir de un momento.
 * null = alguna está ocupada en ese momento; Infinity = no tiene nada después.
 */
export function libreHasta(
  unidades: string[],
  ocupaciones: Ocupacion[],
  desde: number,
  excluirReservaId?: string,
): number | null {
  let hasta = Number.POSITIVE_INFINITY;
  for (const o of ocupaciones) {
    if (o.reservaId === excluirReservaId) continue;
    if (!o.unidades.some((u) => unidades.includes(u))) continue;
    if (o.inicio <= desde && o.fin > desde) return null;
    if (o.inicio > desde) hasta = Math.min(hasta, o.inicio);
  }
  return hasta;
}

export interface Sitio extends Sugerencia {
  /** Minuto absoluto en que llega la siguiente reserva a esas mesas (Infinity = ninguna). */
  libreHasta: number;
  /** true si caben la duración completa del servicio. */
  completo: boolean;
}

/**
 * Para un grupo que llega (o llama): primero los sitios donde caben la duración
 * completa; después, los que están libres ahora pero tienen una reserva más tarde
 * («libre hasta 21:00, 45 min»), por si el grupo va a estar poco rato.
 */
export function dondeSentar(args: {
  sala: Sala;
  ocupaciones: Ocupacion[];
  personas: number;
  inicio: number;
  duracionMin?: number;
  zonasAbiertas?: Iterable<string>;
  servicios?: ServicioCfg[];
  /** Mínimo de minutos libres para ofrecer un sitio «corto». */
  minutosMinimos?: number;
  max?: number;
}): { completos: Sitio[]; cortos: Sitio[]; siAbres: Sitio | null } {
  const { sala, ocupaciones, personas, inicio } = args;
  const dur = args.duracionMin ?? duracionPorDefecto(horaLocal(inicio), args.servicios);
  const max = args.max ?? 3;
  const minimo = args.minutosMinimos ?? 45;

  const completos: Sitio[] = sugerir({
    sala,
    ocupaciones,
    personas,
    inicio,
    fin: inicio + dur,
    zonasAbiertas: args.zonasAbiertas,
    max,
  }).map((s) => {
    const hasta = libreHasta(s.opcion.unidades, ocupaciones, inicio) ?? inicio + dur;
    const motivos = [...s.motivos];
    if (Number.isFinite(hasta)) motivos.push(`Libre hasta las ${horaLocal(hasta)}`);
    return { ...s, motivos, libreHasta: hasta, completo: true };
  });

  const cortos: Sitio[] = opciones(sala, args.zonasAbiertas)
    .filter((o) => o.capMin <= personas && personas <= o.capMax)
    .map((o) => ({ o, hasta: libreHasta(o.unidades, ocupaciones, inicio) }))
    .filter((x): x is { o: Opcion; hasta: number } =>
      x.hasta !== null && x.hasta < inicio + dur && x.hasta - inicio >= minimo,
    )
    .sort(
      (a, b) =>
        b.hasta - a.hasta ||
        a.o.capMax - personas - (b.o.capMax - personas) ||
        a.o.unidades.length - b.o.unidades.length,
    )
    .slice(0, max)
    .map(({ o, hasta }) => {
      const min = hasta - inicio;
      const h = Math.floor(min / 60);
      const resto = min % 60;
      const tiempo = h > 0 ? `${h} h${resto ? ` ${resto} min` : ""}` : `${min} min`;
      return {
        opcion: o,
        puntuacion: Number.POSITIVE_INFINITY,
        motivos: [`Solo hasta las ${horaLocal(hasta)} (${tiempo}): hay otra reserva`],
        libreHasta: hasta,
        completo: false,
      };
    });

  // «Si abrís arriba…»: la mejor opción en una planta cerrada, solo si no hay
  // sitio completo en lo abierto o si allí encajaría claramente mejor.
  let siAbres: Sitio | null = null;
  if (args.zonasAbiertas) {
    const abiertas = new Set(args.zonasAbiertas);
    const cerradas = sala.zonas.map((z) => z.id).filter((z) => !abiertas.has(z));
    if (cerradas.length > 0) {
      const mejorCerrada = sugerir({
        sala,
        ocupaciones,
        personas,
        inicio,
        fin: inicio + dur,
        zonasAbiertas: cerradas,
        max: 1,
      })[0];
      const mejorAbierta = completos[0];
      if (mejorCerrada && (!mejorAbierta || mejorCerrada.puntuacion < mejorAbierta.puntuacion)) {
        const nombreZona = sala.zonas.find((z) => z.id === mejorCerrada.opcion.zona)?.nombre ?? mejorCerrada.opcion.zona;
        siAbres = {
          ...mejorCerrada,
          motivos: [`Si abrís ${nombreZona.toLowerCase()}: ${mejorCerrada.opcion.nombre}`, ...mejorCerrada.motivos],
          libreHasta: libreHasta(mejorCerrada.opcion.unidades, ocupaciones, inicio) ?? inicio + dur,
          completo: true,
        };
      }
    }
  }

  return { completos, cortos, siAbres };
}

// ── Control de calidad ───────────────────────────────────────────────────

/** Pares de reservas que comparten mesa a la vez (no debería pasar nunca). */
export function conflictos(ocupaciones: Ocupacion[]): Array<{ a: string; b: string; unidad: string }> {
  const out: Array<{ a: string; b: string; unidad: string }> = [];
  for (let i = 0; i < ocupaciones.length; i++) {
    for (let j = i + 1; j < ocupaciones.length; j++) {
      const x = ocupaciones[i];
      const y = ocupaciones[j];
      if (!solapa(x.inicio, x.fin, y.inicio, y.fin)) continue;
      for (const u of x.unidades) if (y.unidades.includes(u)) out.push({ a: x.reservaId, b: y.reservaId, unidad: u });
    }
  }
  return out;
}
