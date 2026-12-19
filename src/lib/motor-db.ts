// Datos del motor de reservas: lee del día las reservas de la app y las de TheFork (reservas_externas)
// y la configuración (duraciones, interruptor del bloqueo, días con la planta de arriba abierta).
// Solo servidor. Si algo falla al leer, devuelve null y quien llama sigue como antes del motor
// (la reserva online nunca se rompe por el motor).
import { createServiceClient } from "@/lib/supabase/server";
import { generateTimeSlots } from "@/lib/utils";
import {
  asignar,
  cabe,
  duracionPorHora,
  horasConMesa,
  minutos,
  opcionesSala,
  DURACIONES_POR_DEFECTO,
  type Duraciones,
  type Opcion,
  type ReservaMotor,
  type Resultado,
} from "@/lib/motor";

/** Estados que ocupan mesa. Las pendientes también: hasta que se rechacen, el sitio es suyo. */
export const ESTADOS_OCUPAN = ["confirmada", "llegado", "pendiente_aprobacion"] as const;

export type FuenteReserva = "app" | "thefork" | "walkin" | "telefono" | "whatsapp" | "otra";

export interface ReservaPlan extends ReservaMotor {
  tipo: "app" | "externa";
  fuente: FuenteReserva;
  nombre: string;
  /** "HH:MM" */
  hora: string;
  estado: string;
  notas: string | null;
  telefono: string | null;
  /** Menú de la reserva (p. ej. «Menú Navidad con bebida») */
  menu: string | null;
  /** Señal: sin_senal | pendiente | pagado */
  pago: Pago | null;
  /** Importe de la señal en € */
  senal: number | null;
  /** Notas del bar (solo reservas de la web; en las externas van en «notas») */
  notasInternas: string | null;
  /** Idioma en que se reservó en la web (es, ca, en); null en las de fuera */
  idioma: string | null;
}

export type Pago = "sin_senal" | "pendiente" | "pagado";
const aPago = (v: unknown): Pago | null => (v === "sin_senal" || v === "pendiente" || v === "pagado" ? v : null);
const aNum = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export interface ConfigMotor {
  duraciones: Duraciones;
  /** Si la reserva online respeta el motor (se puede apagar en Ajustes si algo fallara) */
  bloqueoActivo: boolean;
  /** Días con la planta de arriba abierta (YYYY-MM-DD). Ya no se usa: arriba está siempre abierta */
  arribaFechas: string[];
  /** A partir de aquí (más personas) es grupo grande: pendiente de validar y mesas a mano (Ajustes) */
  limiteGrupo: number;
}

/** Grupo grande: va aparte, lo valida Coran y las mesas se ponen a mano (el motor no lo coloca solo). */
export function esGrupoGrande(personas: number, cfg: ConfigMotor): boolean {
  return personas > cfg.limiteGrupo;
}

export interface DiaMotor {
  fecha: string;
  /** Las que coloca el motor (incluye grupos grandes que ya tienen mesas puestas a mano) */
  reservas: ReservaPlan[];
  /** Grupos grandes sin mesas puestas: van aparte, no los coloca el motor ni ocupan sitio hasta ponerles mesas */
  grandes: ReservaPlan[];
  cfg: ConfigMotor;
  arriba: boolean;
  opciones: Opcion[];
}

type Supa = ReturnType<typeof createServiceClient>;

const num = (v: unknown, def: number) => (typeof v === "number" && v >= 15 && v <= 600 ? v : def);

export async function leerConfigMotor(sc: Supa): Promise<ConfigMotor> {
  const { data } = await sc.from("configuracion").select("clave, valor");
  const c: Record<string, unknown> = {};
  for (const row of (data ?? []) as { clave: string; valor: unknown }[]) c[row.clave] = row.valor;
  const d = DURACIONES_POR_DEFECTO;
  return {
    duraciones: {
      desayuno: num(c.duracion_desayuno_min, d.desayuno),
      comida: num(c.duracion_comida_min, d.comida),
      tarde: num(c.duracion_tarde_min, d.tarde),
      cena: num(c.duracion_cena_min, d.cena),
      noche: num(c.duracion_noche_min, d.noche),
    },
    bloqueoActivo: c.motor_bloqueo_activo === undefined ? true : c.motor_bloqueo_activo !== false,
    limiteGrupo: typeof c.limite_grupo_online === "number" && c.limite_grupo_online > 0 ? c.limite_grupo_online : 11,
    arribaFechas: Array.isArray(c.planta_arriba_fechas)
      ? (c.planta_arriba_fechas as unknown[]).filter((x): x is string => typeof x === "string")
      : [],
  };
}

type FilaReserva = {
  id: string;
  nombre: string;
  apellido: string;
  hora: string;
  personas: number;
  estado: string;
  notas_cliente: string | null;
  telefono: string | null;
  email: string | null;
  notas_internas?: string | null;
  idioma?: string | null;
  duracion_min?: number | null;
  mesas_fijadas?: string[] | null;
  menu?: string | null;
  pago?: string | null;
  senal_eur?: number | string | null;
};

type FilaExterna = {
  id: string;
  fuente: string;
  hora: string;
  personas: number;
  nombre: string;
  estado: string;
  notas: string | null;
  telefono: string | null;
  duracion_min: number | null;
  mesas_fijadas: string[] | null;
  menu?: string | null;
  pago?: string | null;
  senal_eur?: number | string | null;
};

async function leerReservasApp(sc: Supa, fecha: string): Promise<FilaReserva[]> {
  const base = "id, nombre, apellido, hora, personas, estado, notas_cliente, notas_internas, idioma, telefono, email";
  // De más a menos columnas: si una migración aún no está aplicada, se lee sin sus columnas.
  for (const extra of [", duracion_min, mesas_fijadas, menu, pago, senal_eur", ", duracion_min, mesas_fijadas", ""]) {
    const r = await sc.from("reservas").select(base + extra).eq("fecha", fecha).in("estado", [...ESTADOS_OCUPAN]);
    if (!r.error) return (r.data ?? []) as unknown as FilaReserva[];
    if (extra === "") throw new Error(r.error.message);
  }
  return [];
}

async function leerExternas(sc: Supa, fecha: string): Promise<FilaExterna[]> {
  const base = "id, fuente, hora, personas, nombre, estado, notas, telefono, duracion_min, mesas_fijadas";
  for (const extra of [", menu, pago, senal_eur", ""]) {
    const r = await sc.from("reservas_externas").select(base + extra).eq("fecha", fecha).in("estado", ["confirmada", "llegado"]);
    if (!r.error) return (r.data ?? []) as unknown as FilaExterna[];
  }
  return []; // sin la tabla (015 sin aplicar) no hay externas
}

function fuenteExterna(f: string): FuenteReserva {
  return f === "thefork" || f === "telefono" || f === "whatsapp" ? f : "otra";
}

export async function cargarDia(fecha: string, opts: { excluirId?: string; sc?: Supa } = {}): Promise<DiaMotor> {
  const sc = opts.sc ?? createServiceClient();
  const [cfg, app, ext] = await Promise.all([leerConfigMotor(sc), leerReservasApp(sc, fecha), leerExternas(sc, fecha)]);
  const reservas: ReservaPlan[] = [];
  for (const r of app) {
    if (r.id === opts.excluirId) continue;
    const hora = r.hora.slice(0, 5);
    reservas.push({
      id: r.id,
      tipo: "app",
      fuente: r.email?.endsWith("@internal.local") ? "walkin" : "app",
      nombre: `${r.nombre} ${r.apellido}`.trim(),
      hora,
      estado: r.estado,
      notas: r.notas_cliente,
      telefono: r.telefono,
      personas: r.personas,
      inicio: minutos(hora),
      duracion: r.duracion_min ?? duracionPorHora(hora, cfg.duraciones),
      fijada: r.mesas_fijadas ?? null,
      menu: r.menu ?? null,
      pago: aPago(r.pago),
      senal: aNum(r.senal_eur),
      notasInternas: r.notas_internas ?? null,
      idioma: r.idioma ?? null,
    });
  }
  for (const e of ext) {
    if (e.id === opts.excluirId) continue;
    const hora = e.hora.slice(0, 5);
    reservas.push({
      id: e.id,
      tipo: "externa",
      fuente: fuenteExterna(e.fuente),
      nombre: e.nombre || "Sin nombre",
      hora,
      estado: e.estado,
      notas: e.notas,
      telefono: e.telefono,
      personas: e.personas,
      inicio: minutos(hora),
      duracion: e.duracion_min ?? duracionPorHora(hora, cfg.duraciones),
      fijada: e.mesas_fijadas ?? null,
      menu: e.menu ?? null,
      pago: aPago(e.pago),
      senal: aNum(e.senal_eur),
      notasInternas: null,
      idioma: null,
    });
  }
  reservas.sort((a, b) => a.inicio - b.inicio || a.nombre.localeCompare(b.nombre));
  const grandes = reservas.filter((r) => esGrupoGrande(r.personas, cfg) && !(r.fijada && r.fijada.length));
  const colocables = reservas.filter((r) => !grandes.includes(r));
  // La planta de arriba está siempre abierta: el motor la usa cuando la planta baja está llena
  // o el grupo no cabe abajo (ver coste en motor.ts). planta_arriba_fechas ya no se usa.
  return { fecha, reservas: colocables, grandes, cfg, arriba: true, opciones: opcionesSala(true) };
}

export async function planDia(fecha: string): Promise<DiaMotor & { resultado: Resultado }> {
  const dia = await cargarDia(fecha);
  return { ...dia, resultado: asignar(dia.reservas, dia.opciones) };
}

/**
 * Al llegar, la reserva se queda en la mesa que tiene en el planning: el motor ya no la mueve al
 * recolocar el día (solo recoloca a quien aún no ha llegado). Si ya tenía mesas puestas a mano,
 * no las toca. Nunca falla: si algo va mal, la llegada queda apuntada igual.
 */
export async function fijarMesaAlLlegar(tabla: "reservas" | "reservas_externas", id: string): Promise<void> {
  try {
    const sc = createServiceClient();
    const { data } = await sc.from(tabla).select("fecha, mesas_fijadas").eq("id", id).maybeSingle();
    const fila = data as { fecha: string; mesas_fijadas: string[] | null } | null;
    if (!fila || (fila.mesas_fijadas && fila.mesas_fijadas.length)) return;
    const dia = await cargarDia(fila.fecha, { sc });
    const op = asignar(dia.reservas, dia.opciones).asignacion.get(id);
    if (!op) return;
    await sc.from(tabla).update({ mesas_fijadas: op.mesas }).eq("id", id).is("mesas_fijadas", null);
  } catch (err) {
    console.error("[MOTOR] No se pudo dejar fija la mesa al llegar:", err);
  }
}

/** El grupo más grande que el motor sabe sentar ese día; por encima, lo decide el bar a mano. */
export function maxPersonasMotor(opciones: Opcion[]): number {
  return Math.max(...opciones.map((o) => o.max));
}

/**
 * Horas de la reserva online en las que cabe un grupo. null = el motor no se aplica
 * (apagado, grupo grande —va como solicitud—, más grande que cualquier mesa, o error al leer): se sigue como antes.
 */
export async function horasConMesaDia(fecha: string, personas: number, horas?: string[]): Promise<string[] | null> {
  try {
    const dia = await cargarDia(fecha);
    if (!dia.cfg.bloqueoActivo || esGrupoGrande(personas, dia.cfg) || personas > maxPersonasMotor(dia.opciones)) return null;
    return horasConMesa(dia.reservas, horas ?? generateTimeSlots(), personas, dia.opciones, dia.cfg.duraciones);
  } catch (err) {
    console.error("[MOTOR] No se pudieron calcular las horas con mesa:", err);
    return null;
  }
}

/** ¿Cabe esta reserva? null = el motor no se aplica (ver horasConMesaDia). */
export async function cabeReserva(
  fecha: string,
  hora: string,
  personas: number,
  excluirId?: string,
): Promise<boolean | null> {
  try {
    const dia = await cargarDia(fecha, { excluirId });
    if (!dia.cfg.bloqueoActivo || esGrupoGrande(personas, dia.cfg) || personas > maxPersonasMotor(dia.opciones)) return null;
    const h = hora.slice(0, 5);
    return cabe(
      dia.reservas,
      { id: "__nueva__", inicio: minutos(h), duracion: duracionPorHora(h, dia.cfg.duraciones), personas },
      dia.opciones,
    );
  } catch (err) {
    console.error("[MOTOR] No se pudo comprobar si cabe la reserva:", err);
    return null;
  }
}
