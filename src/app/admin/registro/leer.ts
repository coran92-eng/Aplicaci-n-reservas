import { createServiceClient } from "@/lib/supabase/server";
import { apunteApp, apunteExterna, type Apunte } from "@/lib/canales";
import type { Reserva } from "@/lib/supabase/types";

// PostgREST devuelve como mucho 1000 filas por consulta: se lee en tandas
const TANDA = 1000;

const COLUMNAS_EXTERNAS = "id, fuente, fecha, hora, personas, nombre, telefono, estado, notas, created_at";

async function enTandas<T>(
  pedir: (desde: number, hasta: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  maximo = Infinity,
): Promise<T[]> {
  const out: T[] = [];
  for (let desde = 0; out.length < maximo; desde += TANDA) {
    const { data, error } = await pedir(desde, Math.min(desde + TANDA, maximo) - 1);
    // Mejor un error que un registro (o un CSV) a medias sin que se note
    if (error) throw new Error(error.message);
    const filas = (data ?? []) as T[];
    out.push(...filas);
    if (filas.length < TANDA) break;
  }
  return out;
}

export interface Filtro {
  /** Día de servicio, ambos incluidos */
  fechas?: [string, string];
  creadasDesde?: string;
  /** "reservas": todo menos los «sin reserva». "sin_reserva": solo ellos (sin los toques deshechos). */
  solo?: "reservas" | "sin_reserva";
  /** Las últimas N creadas de cada tabla (para paginar) */
  maximo?: number;
}

/** Reservas de las dos tablas, de la más reciente a la más antigua (por cuándo se apuntaron). */
export async function leerApuntes({ fechas, creadasDesde, solo, maximo }: Filtro = {}): Promise<Apunte[]> {
  const sc = createServiceClient();
  const app = enTandas<Reserva>((desde, hasta) => {
    let q = sc.from("reservas").select("*");
    if (fechas) q = q.gte("fecha", fechas[0]).lte("fecha", fechas[1]);
    if (creadasDesde) q = q.gte("created_at", creadasDesde);
    if (solo === "reservas") q = q.not("email", "like", "%@internal.local");
    if (solo === "sin_reserva") q = q.like("email", "%@internal.local").neq("estado", "cancelada");
    return q.order("created_at", { ascending: false }).order("id").range(desde, hasta);
  }, maximo);
  const ext = solo === "sin_reserva"
    ? Promise.resolve([])
    : enTandas<Parameters<typeof apunteExterna>[0]>((desde, hasta) => {
        let q = sc.from("reservas_externas").select(COLUMNAS_EXTERNAS);
        if (fechas) q = q.gte("fecha", fechas[0]).lte("fecha", fechas[1]);
        if (creadasDesde) q = q.gte("created_at", creadasDesde);
        return q.order("created_at", { ascending: false }).order("id").range(desde, hasta);
      }, maximo);

  const [a, e] = await Promise.all([app, ext]);
  return [...a.map(apunteApp), ...e.map(apunteExterna)].sort((x, y) => Date.parse(y.created_at) - Date.parse(x.created_at));
}

/** Cuántas hay, sin traerlas. */
export async function contarApuntes(): Promise<{ reservas: number; sinReserva: number }> {
  const sc = createServiceClient();
  const cabecera = { count: "exact" as const, head: true };
  const [app, ext, sin] = await Promise.all([
    sc.from("reservas").select("id", cabecera).not("email", "like", "%@internal.local"),
    sc.from("reservas_externas").select("id", cabecera),
    sc.from("reservas").select("id", cabecera).like("email", "%@internal.local").neq("estado", "cancelada"),
  ]);
  return { reservas: (app.count ?? 0) + (ext.count ?? 0), sinReserva: sin.count ?? 0 };
}
