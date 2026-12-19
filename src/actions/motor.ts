"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { requireAdmin, requireSala } from "@/lib/require-admin";
import { fechaServicioBarcelona, generateTimeSlots, minutosServicioAhora, nowBarcelona, todayBarcelona } from "@/lib/utils";
import { cargarDia, fijarMesaAlLlegar, horasConMesaDia, leerConfigMotor, type DiaMotor } from "@/lib/motor-db";
import {
  asignar,
  cabe,
  dondeSentar,
  type Resultado,
  duracionPorHora,
  hhmm,
  minutos,
  nombreOpcion,
  MESAS_ARRIBA,
  MESAS_BAJA,
} from "@/lib/motor";

const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const HORA_RE = /^\d{2}:\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MESAS_VALIDAS = new Set([...MESAS_BAJA, ...MESAS_ARRIBA]);

function personasValidas(p: unknown): p is number {
  return typeof p === "number" && Number.isInteger(p) && p >= 1 && p <= 60;
}

/** Reserva online: horas del día en las que hay mesa para ese grupo (null = el motor no se aplica). */
export async function getHorasConMesa(fecha: string, personas: number): Promise<string[] | null> {
  if (!FECHA_RE.test(fecha) || !personasValidas(personas)) return null;
  return horasConMesaDia(fecha, personas);
}

function refrescar() {
  revalidatePath("/admin/planning", "layout");
  revalidatePath("/admin", "layout");
}

/** Fija a mano las mesas de una reserva (null = que la coloque el motor). */
export async function fijarMesas(input: {
  tipo: "app" | "externa";
  id: string;
  mesas: string[] | null;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  const mesas = input.mesas && input.mesas.length ? input.mesas : null;
  if (mesas && !mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  const sc = createServiceClient();
  const tabla = input.tipo === "app" ? "reservas" : "reservas_externas";
  const { error } = await sc.from(tabla).update({ mesas_fijadas: mesas }).eq("id", input.id);
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true };
}

/** Reserva de TheFork (u otra que no entra por la app) metida a mano en el planning. */
export type PagoReserva = "sin_senal" | "pendiente" | "pagado";
const PAGOS = new Set<PagoReserva>(["sin_senal", "pendiente", "pagado"]);
const FUENTES_EXTERNAS = new Set(["thefork", "telefono", "whatsapp", "otra"]);
const limpiaTexto = (v: string | undefined | null, max: number) => (v ?? "").trim().slice(0, max) || null;
const limpiaSenal = (v: number | null | undefined) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100000 ? Math.round(v * 100) / 100 : null;

export async function crearReservaExterna(input: {
  fecha: string;
  hora: string;
  personas: number;
  nombre: string;
  notas?: string;
  telefono?: string;
  fuente?: "thefork" | "telefono" | "whatsapp" | "otra";
  menu?: string;
  pago?: PagoReserva | null;
  senal?: number | null;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!FECHA_RE.test(input.fecha) || !HORA_RE.test(input.hora) || !personasValidas(input.personas)) {
    return { ok: false, error: "datos" };
  }
  if (!input.nombre?.trim()) return { ok: false, error: "nombre" };
  const fuente = input.fuente && FUENTES_EXTERNAS.has(input.fuente) ? input.fuente : "thefork";
  const sc = createServiceClient();
  const fila = {
    fuente,
    fecha: input.fecha,
    hora: input.hora + ":00",
    personas: input.personas,
    nombre: input.nombre.trim().slice(0, 120),
    notas: limpiaTexto(input.notas, 500),
    telefono: limpiaTexto(input.telefono, 40),
    estado: "confirmada",
  };
  const extra = {
    menu: limpiaTexto(input.menu, 120),
    pago: input.pago && PAGOS.has(input.pago) ? input.pago : null,
    senal_eur: limpiaSenal(input.senal),
  };
  let { error } = await sc.from("reservas_externas").insert({ ...fila, ...extra });
  if (error) {
    // Sin la migración 016: WhatsApp va como «otra» y el menú y el pago, en las notas
    const resumen = [extra.menu, extra.pago === "pendiente" ? `Señal ${extra.senal_eur ?? "?"} € PENDIENTE` : extra.pago === "pagado" ? "Señal pagada" : null]
      .filter(Boolean)
      .join(" · ");
    ({ error } = await sc.from("reservas_externas").insert({
      ...fila,
      fuente: fila.fuente === "whatsapp" ? "otra" : fila.fuente,
      notas: [fila.fuente === "whatsapp" ? "WhatsApp" : null, resumen || null, fila.notas].filter(Boolean).join(" · ") || null,
    }));
  }
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true };
}

/** Menú, pago y notas de una reserva (de la web o externa), desde el planning. */
export async function guardarDetalles(input: {
  tipo: "app" | "externa";
  id: string;
  menu: string;
  pago: PagoReserva | null;
  senal: number | null;
  notas: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "id" };
  const sc = createServiceClient();
  const cambios: Record<string, unknown> = {
    menu: limpiaTexto(input.menu, 120),
    pago: input.pago && PAGOS.has(input.pago) ? input.pago : null,
    senal_eur: limpiaSenal(input.senal),
    updated_at: new Date().toISOString(),
  };
  if (input.tipo === "app") cambios.notas_internas = limpiaTexto(input.notas, 1000);
  else cambios.notas = limpiaTexto(input.notas, 500);
  const tabla = input.tipo === "app" ? "reservas" : "reservas_externas";
  const { error } = await sc.from(tabla).update(cambios).eq("id", input.id);
  if (error) return { ok: false, error: error.message.includes("column") ? "falta_migracion_016" : error.message };
  refrescar();
  return { ok: true };
}

export async function cambiarEstadoExterna(
  id: string,
  estado: "confirmada" | "cancelada" | "llegado" | "no_show",
): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(id) || !["confirmada", "cancelada", "llegado", "no_show"].includes(estado)) {
    return { ok: false, error: "datos" };
  }
  const sc = createServiceClient();
  const { error } = await sc
    .from("reservas_externas")
    .update({ estado, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, error: error.message };
  if (estado === "llegado") await fijarMesaAlLlegar("reservas_externas", id);
  refrescar();
  return { ok: true };
}

/** Ha llegado / No vino / vuelve a esperada, para reservas de la web y de fuera (vista Ahora y planning). */
export async function marcarEstado(input: {
  tipo: "app" | "externa";
  id: string;
  estado: "confirmada" | "llegado" | "no_show";
}): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id) || !["confirmada", "llegado", "no_show"].includes(input.estado)) {
    return { ok: false, error: "datos" };
  }
  const sc = createServiceClient();
  const q =
    input.tipo === "app"
      ? sc.from("reservas").update({ estado: input.estado }).eq("id", input.id).in("estado", ["confirmada", "llegado", "pendiente_aprobacion"])
      : sc
          .from("reservas_externas")
          .update({ estado: input.estado, updated_at: new Date().toISOString() })
          .eq("id", input.id)
          .in("estado", ["confirmada", "llegado"]);
  const { data, error } = await q.select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "estado_cambiado" };
  if (input.estado === "llegado") await fijarMesaAlLlegar(input.tipo === "app" ? "reservas" : "reservas_externas", input.id);
  refrescar();
  return { ok: true };
}

/** Duración que ocupa ahora mismo una reserva de hoy, y lo que llevaría por defecto. */
async function duracionesDeHoy(tabla: "reservas" | "reservas_externas", id: string) {
  const sc = createServiceClient();
  const { data } = await sc.from(tabla).select("fecha, hora, duracion_min, estado").eq("id", id).maybeSingle();
  if (!data) return { error: "no_existe" as const };
  const fila = data as { fecha: string; hora: string; duracion_min: number | null; estado: string };
  if (fila.fecha !== fechaServicioBarcelona()) return { error: "no_es_hoy" as const };
  const cfg = await leerConfigMotor(sc);
  const hora = fila.hora.slice(0, 5);
  const porDefecto = duracionPorHora(hora, cfg.duraciones);
  return { fila, inicio: minutos(hora), actual: fila.duracion_min ?? porDefecto, porDefecto };
}

/** «Se han ido»: la mesa queda libre desde ahora (la reserva termina ya y el motor puede usar la mesa). */
export async function terminarReserva(input: { tipo: "app" | "externa"; id: string }): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const tabla = input.tipo === "app" ? "reservas" : "reservas_externas";
  const d = await duracionesDeHoy(tabla, input.id);
  if ("error" in d) return { ok: false, error: d.error };
  const transcurrido = minutosServicioAhora() - d.inicio;
  if (transcurrido < 0) return { ok: false, error: "aun_no_ha_empezado" };
  // Antes de acortar: que se quede en la mesa donde estaba (con menos tiempo, el motor podría
  // pintarla en otra que ahora le cuadre mejor).
  if (d.fila.estado === "confirmada" || d.fila.estado === "llegado") await fijarMesaAlLlegar(tabla, input.id);
  const nueva = Math.max(15, Math.min(d.actual, Math.ceil(transcurrido / 5) * 5));
  const cambios: Record<string, unknown> = { duracion_min: nueva, estado: "llegado" };
  if (tabla === "reservas_externas") cambios.updated_at = new Date().toISOString();
  const { error } = await createServiceClient()
    .from(tabla)
    .update(cambios)
    .eq("id", input.id)
    .in("estado", ["confirmada", "llegado"]);
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true };
}

/** Deshace «Se han ido»: la reserva vuelve a ocupar su tiempo normal. */
export async function devolverMesa(input: { tipo: "app" | "externa"; id: string }): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const tabla = input.tipo === "app" ? "reservas" : "reservas_externas";
  const cambios: Record<string, unknown> = { duracion_min: null };
  if (tabla === "reservas_externas") cambios.updated_at = new Date().toISOString();
  const { error } = await createServiceClient().from(tabla).update(cambios).eq("id", input.id);
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true };
}

/** Abre o cierra la planta de arriba para un día. */
export async function setPlantaArriba(fecha: string, abierta: boolean): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  if (!FECHA_RE.test(fecha)) return { ok: false, error: "fecha" };
  const sc = createServiceClient();
  const { data } = await sc.from("configuracion").select("valor").eq("clave", "planta_arriba_fechas").maybeSingle();
  const hoy = todayBarcelona();
  const actuales = Array.isArray(data?.valor) ? (data!.valor as string[]) : [];
  const set = new Set(actuales.filter((f) => typeof f === "string" && f >= hoy)); // se olvidan los días pasados
  if (abierta) set.add(fecha);
  else set.delete(fecha);
  const { error } = await sc
    .from("configuracion")
    .upsert({ clave: "planta_arriba_fechas", valor: [...set].sort(), updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true };
}

export interface SitioLibre {
  opcionId: string;
  nombre: string;
  mesas: string[];
  max: number;
  /** "HH:MM" en que llega la siguiente reserva a esas mesas; null = libre el resto del día */
  libreHasta: string | null;
  /** Si le da tiempo a la duración normal de ese servicio */
  completo: boolean;
}

/** ¿Dónde siento a un grupo que entra ahora (o a la hora dada)? */
export async function buscarDondeSentar(
  fecha: string,
  personas: number,
  hora?: string,
): Promise<
  | {
      ok: true;
      hora: string;
      /** Mesas libres a esa hora tal como está colocado el día (para sentar ya) */
      sitios: SitioLibre[];
      /** Si cabe una reserva a esa hora, aunque haya que recolocar las que aún no han llegado */
      cabe: boolean;
      /** Sin sitio: las horas más cercanas en las que sí cabe (buscando «ahora», solo las que vienen) */
      alternativas: string[];
    }
  | { ok: false; error: string }
> {
  await requireSala();
  if (!FECHA_RE.test(fecha) || !personasValidas(personas)) return { ok: false, error: "datos" };
  const esAhora = !(hora && HORA_RE.test(hora));
  let h = esAhora ? null : hora!;
  if (!h) {
    const n = nowBarcelona();
    const m = n.getHours() * 60 + n.getMinutes();
    h = hhmm(Math.floor(m / 5) * 5);
  }
  const dia = await cargarDia(fecha);
  const duracion = duracionPorHora(h, dia.cfg.duraciones);
  const ahora = minutos(h);
  const base = asignar(dia.reservas, dia.opciones);
  let sitios = dondeSentar(dia.reservas, ahora, personas, duracion, dia.opciones, base).map((d) => ({
    opcionId: d.opcion.id,
    nombre: nombreOpcion(d.opcion),
    mesas: d.opcion.mesas,
    max: d.opcion.max,
    libreHasta: d.libreHasta === null ? null : hhmm(d.libreHasta),
    completo: d.libreHasta === null || d.libreHasta - ahora >= duracion,
  }));
  // Para 1 o 2, si hay una mesa sola libre no se ofrecen mesas juntas: bloquearían dos mesas (Coran, 19/12)
  if (personas <= 2 && sitios.some((s) => s.mesas.length === 1)) sitios = sitios.filter((s) => s.mesas.length === 1);
  const cabeAqui = cabe(dia.reservas, { id: "__nueva__", inicio: ahora, duracion, personas }, dia.opciones, base);
  const hayHueco = esAhora ? sitios.length > 0 : cabeAqui;
  const alternativas = hayHueco ? [] : horasCercanasConMesa(dia, personas, ahora, esAhora, base);
  return { ok: true, hora: h, sitios, cabe: cabeAqui, alternativas };
}

/** Hasta 4 horas cercanas en las que cabe el grupo (de las 16 más próximas), en orden de reloj. */
function horasCercanasConMesa(dia: DiaMotor, personas: number, desde: number, soloDespues: boolean, base: Resultado): string[] {
  const candidatas = generateTimeSlots()
    .map((s) => ({ s, m: minutos(s) }))
    .filter(({ m }) => (soloDespues ? m > desde : m !== desde))
    .sort((a, b) => Math.abs(a.m - desde) - Math.abs(b.m - desde) || a.m - b.m)
    .slice(0, 16);
  const buenas: { s: string; m: number }[] = [];
  for (const c of candidatas) {
    const nueva = { id: "__nueva__", inicio: c.m, duracion: duracionPorHora(c.s, dia.cfg.duraciones), personas };
    if (cabe(dia.reservas, nueva, dia.opciones, base)) buenas.push(c);
    if (buenas.length >= 4) break;
  }
  return buenas.sort((a, b) => a.m - b.m).map((c) => c.s);
}

/** Sienta a un grupo sin reserva en esas mesas: queda apuntado como «sin reserva» y llegado. */
export async function sentarSinReserva(input: {
  fecha: string;
  hora: string;
  personas: number;
  mesas: string[];
  nombre?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  await requireSala();
  if (!FECHA_RE.test(input.fecha) || !HORA_RE.test(input.hora) || !personasValidas(input.personas)) {
    return { ok: false, error: "datos" };
  }
  if (!input.mesas.length || !input.mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  const sc = createServiceClient();
  const id = randomUUID();
  const [y, mo, d] = input.fecha.split("-").map(Number);
  const nombre = limpiaTexto(input.nombre, 80);
  const fila = {
    id,
    cancel_token: randomUUID(),
    cancel_token_expires_at: new Date(Date.UTC(y, mo - 1, d + 7)).toISOString(),
    nombre: nombre ?? "Sin reserva",
    apellido: nombre ? "· sin reserva" : `· mesa ${input.mesas.join("+")}`,
    telefono: "",
    // Dirección interna inventada: así se reconocen los «sin reserva» (y nunca se les escribe)
    email: `walkin-${id}@internal.local`,
    fecha: input.fecha,
    hora: input.hora + ":00",
    personas: input.personas,
    estado: "llegado" as const,
    idioma: "es" as const,
    mesas_fijadas: input.mesas,
  };
  const { error } = await sc.from("reservas").insert(fila);
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true, id };
}

/**
 * Apunta desde «¿Dónde siento a…?» una reserva para más tarde (o para otro día), sin mesa fija:
 * el motor le da la que mejor encaja, como a las de la web. Se comprueba otra vez que cabe.
 */
export async function apuntarReservaRapida(input: {
  fecha: string;
  hora: string;
  personas: number;
  nombre?: string;
  telefono?: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  await requireSala();
  if (!FECHA_RE.test(input.fecha) || !HORA_RE.test(input.hora) || !personasValidas(input.personas)) {
    return { ok: false, error: "datos" };
  }
  const dia = await cargarDia(input.fecha);
  const nueva = {
    id: "__nueva__",
    inicio: minutos(input.hora),
    duracion: duracionPorHora(input.hora, dia.cfg.duraciones),
    personas: input.personas,
  };
  if (!cabe(dia.reservas, nueva, dia.opciones)) return { ok: false, error: "no_cabe" };
  const id = randomUUID();
  const { error } = await createServiceClient()
    .from("reservas_externas")
    .insert({
      id,
      fuente: "otra",
      fecha: input.fecha,
      hora: input.hora + ":00",
      personas: input.personas,
      nombre: limpiaTexto(input.nombre, 80) ?? "Sin nombre",
      telefono: limpiaTexto(input.telefono, 40),
      estado: "confirmada",
    });
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true, id };
}

/** Pone nombre a un «sin reserva» recién sentado (o a una reserva apuntada desde «¿Dónde siento a…?»). */
export async function nombrarApunte(input: {
  tipo: "app" | "externa";
  id: string;
  nombre: string;
}): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  const nombre = limpiaTexto(input.nombre, 80);
  if (!UUID_RE.test(input.id) || !nombre) return { ok: false, error: "datos" };
  const sc = createServiceClient();
  const q =
    input.tipo === "app"
      ? sc.from("reservas").update({ nombre, apellido: "· sin reserva" }).eq("id", input.id).like("email", "walkin-%@internal.local")
      : sc.from("reservas_externas").update({ nombre, updated_at: new Date().toISOString() }).eq("id", input.id);
  const { data, error } = await q.select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "no_existe" };
  refrescar();
  return { ok: true };
}

/**
 * Deshace un toque de «¿Dónde siento a…?» (mesa o reserva equivocada): la deja cancelada.
 * Solo lo recién apuntado desde ahí, y durante 15 minutos; después, desde la ficha.
 */
export async function deshacerApunte(input: { tipo: "app" | "externa"; id: string }): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const desde = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const sc = createServiceClient();
  const q =
    input.tipo === "app"
      ? sc
          .from("reservas")
          .update({ estado: "cancelada" })
          .eq("id", input.id)
          .eq("estado", "llegado")
          .like("email", "walkin-%@internal.local")
          .gte("created_at", desde)
      : sc
          .from("reservas_externas")
          .update({ estado: "cancelada", updated_at: new Date().toISOString() })
          .eq("id", input.id)
          .eq("estado", "confirmada")
          .is("externo_id", null)
          .gte("created_at", desde);
  const { data, error } = await q.select("id");
  if (error) return { ok: false, error: error.message };
  if (!data || data.length === 0) return { ok: false, error: "tarde" };
  refrescar();
  return { ok: true };
}

const AJUSTES_MOTOR = new Set([
  "duracion_desayuno_min",
  "duracion_comida_min",
  "duracion_tarde_min",
  "duracion_cena_min",
  "duracion_noche_min",
  "motor_bloqueo_activo",
]);

/** Guarda un ajuste del motor (crea la fila si aún no existe). */
export async function guardarAjusteMotor(clave: string, valor: number | boolean): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  if (!AJUSTES_MOTOR.has(clave)) return { ok: false, error: "clave" };
  if (clave === "motor_bloqueo_activo") {
    if (typeof valor !== "boolean") return { ok: false, error: "valor" };
  } else if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 15 || valor > 600) {
    return { ok: false, error: "valor" };
  }
  const sc = createServiceClient();
  const { error } = await sc
    .from("configuracion")
    .upsert({ clave, valor, updated_at: new Date().toISOString() }, { onConflict: "clave" });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/admin/ajustes");
  refrescar();
  return { ok: true };
}
