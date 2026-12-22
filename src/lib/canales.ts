/**
 * Reservas de todos los canales juntas (web, TheFork, teléfono, WhatsApp, las apuntadas en el bar y los
 * «sin reserva»), para «Hoy», Buscar, Registro y el CSV. Funciones puras: se prueban con node.
 */
import { minutos } from "./motor";

export type Canal = "web" | "thefork" | "telefono" | "whatsapp" | "bar" | "sin_reserva";

export const CANAL_LABEL: Record<Canal, string> = {
  web: "Web",
  thefork: "TheFork",
  telefono: "Teléfono",
  whatsapp: "WhatsApp",
  bar: "En el bar",
  sin_reserva: "Sin reserva",
};

/** Una reserva de cualquiera de las dos tablas (reservas o reservas_externas). */
export interface Apunte {
  id: string;
  tipo: "app" | "externa";
  canal: Canal;
  fecha: string;
  /** «HH:MM» */
  hora: string;
  personas: number;
  estado: string;
  nombre: string;
  apellido: string;
  telefono: string;
  email: string;
  idioma: string;
  notas: string | null;
  created_at: string;
  origen?: string | null;
}

/** Los «sin reserva» se reconocen por su dirección inventada. */
export function esSinReserva(email: string | null | undefined): boolean {
  return Boolean(email?.endsWith("@internal.local"));
}

export function canalExterna(fuente: string): Canal {
  return fuente === "thefork" || fuente === "telefono" || fuente === "whatsapp" ? fuente : "bar";
}

interface FilaComun {
  id: string;
  fecha: string;
  hora: string;
  personas: number;
  estado: string;
  created_at: string;
}

export function apunteApp(
  r: FilaComun & {
    nombre: string;
    apellido: string;
    telefono?: string | null;
    email?: string | null;
    idioma?: string | null;
    notas_cliente?: string | null;
    origen?: string | null;
  },
): Apunte {
  const sin = esSinReserva(r.email);
  return {
    id: r.id,
    tipo: "app",
    canal: sin ? "sin_reserva" : "web",
    fecha: r.fecha,
    hora: r.hora.slice(0, 5),
    personas: r.personas,
    estado: r.estado,
    nombre: r.nombre,
    apellido: r.apellido,
    telefono: r.telefono ?? "",
    email: sin ? "" : (r.email ?? ""),
    idioma: r.idioma ?? "",
    notas: r.notas_cliente ?? null,
    created_at: r.created_at,
    // solo si la columna existe (012_origen.sql): el Registro lo usa para saber si hay datos de origen
    ...("origen" in r ? { origen: r.origen } : {}),
  };
}

export function apunteExterna(e: FilaComun & { fuente: string; nombre?: string | null; telefono?: string | null; notas?: string | null }): Apunte {
  return {
    id: e.id,
    tipo: "externa",
    canal: canalExterna(e.fuente),
    fecha: e.fecha,
    hora: e.hora.slice(0, 5),
    personas: e.personas,
    estado: e.estado,
    nombre: e.nombre || "Sin nombre",
    apellido: "",
    telefono: e.telefono ?? "",
    email: "",
    idioma: "",
    notas: e.notas ?? null,
    created_at: e.created_at,
  };
}

/** Las que cuentan para el día, igual que en el planning. */
export function enPie(estado: string): boolean {
  return estado !== "cancelada" && estado !== "rechazada" && estado !== "no_show";
}

export function totalesDia(lista: ReadonlyArray<{ estado: string; personas: number }>) {
  const vivas = lista.filter((r) => enPie(r.estado));
  return { reservas: vivas.length, personas: vivas.reduce((s, r) => s + r.personas, 0) };
}

/** En orden de servicio: las 00:xx son la madrugada y van al final. */
export function ordenarPorHora<T extends { hora: string }>(lista: ReadonlyArray<T>): T[] {
  return [...lista].sort((a, b) => minutos(a.hora) - minutos(b.hora));
}

/** Un «sin reserva» cancelado es un toque deshecho: no se enseña en ningún sitio. */
export function visiblesEnElDia<T extends { canal: Canal; estado: string }>(lista: ReadonlyArray<T>): T[] {
  return lista.filter((r) => !(r.canal === "sin_reserva" && r.estado === "cancelada"));
}

/** Confirmada y pasada la hora en más de 15 min. `ahora` en minutos de servicio (00:30 = 1470). */
export function conRetraso(r: { estado: string; hora: string }, esHoy: boolean, ahora: number): boolean {
  return esHoy && r.estado === "confirmada" && minutos(r.hora) + 15 < ahora;
}

export function turnoDe(hora: string): "almuerzo" | "cena" | "madrugada" {
  const min = minutos(hora);
  if (min >= 24 * 60) return "madrugada";
  return min < 17 * 60 ? "almuerzo" : "cena";
}

/**
 * Filtros para Buscar, uno por palabra (se exigen todas): así «Ana López» encuentra a quien tiene el
 * nombre y el apellido por separado. Se quitan los signos que romperían la consulta.
 */
export function filtrosBusqueda(q: string, columnas: string[]): string[] {
  return q
    .split(/[\s,()"\\%*]+/)
    .filter(Boolean)
    .map((p) => columnas.map((c) => `${c}.ilike."%${p}%"`).join(","));
}

/** Una celda del CSV. Lo que Excel leería como fórmula lleva un apóstrofo delante (los teléfonos, no). */
export function csvCell(value: unknown): string {
  let s = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s) && !/^\+\d[\d ]*$/.test(s)) s = `'${s}`;
  return /[",;\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
