"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createServiceClient } from "@/lib/supabase/server";
import { requireAdmin, requireSala } from "@/lib/require-admin";
import { addDaysToDate, fechaServicioBarcelona, generateTimeSlots, minutosServicioAhora, nowBarcelona, todayBarcelona } from "@/lib/utils";
import {
  cargarDia,
  esGrupoGrande,
  fijarMesaAlLlegar,
  guardarFila,
  horasConMesaDia,
  leerConfigMotor,
  quienSigueEn,
  type DiaMotor,
  type FuenteReserva,
  type Ocupante,
} from "@/lib/motor-db";
import { coincideBusqueda, ocupacionReal, partirNombre, quienesHay, type Trozo } from "@/lib/sala";
import { franjasReservables, leerCierres } from "@/lib/horario";
import { guardarPrivado, leerPrivado } from "@/lib/sala-pin";
import { avisarCambio, avisarCancelacion, emailReal, reiniciarAvisos } from "@/lib/avisos-cliente";
import { sendPushToAll } from "@/lib/push";
import {
  asignar,
  cabe,
  dondeSentar,
  type Resultado,
  duracionPorHora,
  hhmm,
  minutos,
  nombreOpcion,
  numerosMesas,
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

type TipoReserva = "app" | "externa";
type Tabla = "reservas" | "reservas_externas";
const tablaDe = (tipo: TipoReserva): Tabla => (tipo === "app" ? "reservas" : "reservas_externas");

const EN_PIE = ["confirmada", "llegado", "pendiente_aprobacion"];
const CERRADA = ["cancelada", "no_show"];
/** Olvidar que se fueron (o que se quedaron más rato): vuelve a contar el tiempo normal */
const SIN_SALIDA = { duracion_min: null };
const SIN_SALIDA_018 = { salida_at: null };
const enPie = (tipo: TipoReserva) => (tipo === "app" ? EN_PIE : ["confirmada", "llegado"]);

/**
 * Fija a mano las mesas de una reserva (null = que la coloque el motor). A quien ya está sentado no se le
 * puede pasar a una mesa donde siguen otros: se dice quién, en vez de mover a nadie en el dibujo.
 */
export async function fijarMesas(input: {
  tipo: "app" | "externa";
  id: string;
  mesas: string[] | null;
}): Promise<{ ok: boolean; error?: string; ocupante?: Ocupante }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const mesas = input.mesas && input.mesas.length ? input.mesas : null;
  if (mesas && !mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  if (mesas) {
    const fila = await leerFila(input.tipo, input.id);
    const ocupante = fila?.estado === "llegado" ? await quienSigueEn(fila.fecha, mesas, input.id) : null;
    if (ocupante) return { ok: false, error: "mesa_ocupada", ocupante };
  }
  const { error } = await guardarFila(tablaDe(input.tipo), input.id, { mesas_fijadas: mesas });
  if (error) return { ok: false, error };
  refrescar();
  return { ok: true };
}

/**
 * Cambia de mesa dos reservas a la vez (una por otra). Si la segunda no se puede guardar, la primera
 * vuelve a donde estaba: nunca se queda el cambio a medias.
 */
export async function intercambiarMesas(
  a: { tipo: TipoReserva; id: string; mesas: string[] },
  b: { tipo: TipoReserva; id: string; mesas: string[] },
): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  for (const x of [a, b]) {
    if (!UUID_RE.test(x?.id) || (x.tipo !== "app" && x.tipo !== "externa") || !Array.isArray(x.mesas) || !x.mesas.length) return { ok: false, error: "datos" };
    if (!x.mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  }
  if (a.id === b.id || a.mesas.some((m) => b.mesas.includes(m))) return { ok: false, error: "datos" };
  const [fa, fb] = await Promise.all([leerFila(a.tipo, a.id), leerFila(b.tipo, b.id)]);
  if (!fa || !fb || fa.fecha !== fb.fecha || !enPie(a.tipo).includes(fa.estado) || !enPie(b.tipo).includes(fb.estado)) return { ok: false, error: "estado_cambiado" };
  const ra = await guardarFila(tablaDe(a.tipo), a.id, { mesas_fijadas: a.mesas }, { estados: enPie(a.tipo) });
  if (ra.error || !ra.n) return { ok: false, error: ra.error ?? "estado_cambiado" };
  const rb = await guardarFila(tablaDe(b.tipo), b.id, { mesas_fijadas: b.mesas }, { estados: enPie(b.tipo) });
  if (rb.error || !rb.n) {
    await guardarFila(tablaDe(a.tipo), a.id, { mesas_fijadas: fa.mesas_fijadas ?? null });
    return { ok: false, error: rb.error ?? "estado_cambiado" };
  }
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
  /** Apuntarla aunque no haya mesa a esa hora (el bar manda) */
  forzar?: boolean;
}): Promise<{ ok: boolean; error?: string; alternativas?: string[]; mesasAMano?: boolean }> {
  await requireSala();
  if (!FECHA_RE.test(input.fecha) || !HORA_RE.test(input.hora) || !personasValidas(input.personas)) {
    return { ok: false, error: "datos" };
  }
  if (!input.nombre?.trim()) return { ok: false, error: "nombre" };
  const sitio = await haySitio(input.fecha, input.hora, input.personas);
  if (!sitio.cabe && !input.forzar) return { ok: false, error: "no_cabe", alternativas: sitio.alternativas };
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
  return { ok: true, mesasAMano: sitio.mesasAMano };
}

const esAviso = (linea: string) => /^\[EMAIL_[A-Z]+\]/.test(linea.trim());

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
  if (input.tipo === "app") {
    // Los avisos del sistema ([EMAIL_PENDIENTE]…) no se ven al editar: se conservan
    const { data } = await sc.from("reservas").select("notas_internas").eq("id", input.id).maybeSingle();
    // …y si vienen pegados a las notas (la ficha se abrió con ellos), no se copian otra vez
    const avisos = ((data as { notas_internas: string | null } | null)?.notas_internas ?? "")
      .split("\n")
      .filter(esAviso);
    const notas = input.notas.split("\n").filter((l) => !esAviso(l)).join("\n");
    cambios.notas_internas = [limpiaTexto(notas, 1000), ...avisos].filter(Boolean).join("\n") || null;
  }
  else cambios.notas = limpiaTexto(input.notas, 500);
  const tabla = input.tipo === "app" ? "reservas" : "reservas_externas";
  const { error } = await sc.from(tabla).update(cambios).eq("id", input.id);
  if (error) return { ok: false, error: error.message.includes("column") ? "falta_migracion_016" : error.message };
  refrescar();
  return { ok: true };
}

/**
 * Ha llegado / No vino / vuelve a esperada, para reservas de la web y de fuera (vista Ahora y planning).
 * Al llegar se puede decir en qué mesas se sientan de verdad; si no, se quedan en la que tenían. Si en
 * esa mesa sigue gente a la que nadie ha marcado «Se han ido», no se guarda nada y se dice quién.
 * `seFueron`: vinieron y ya no están (se marca al cerrar el servicio): cuentan como visita sin ocupar mesa.
 */
export async function marcarEstado(input: {
  tipo: TipoReserva;
  id: string;
  estado: "confirmada" | "llegado" | "no_show";
  mesas?: string[];
  seFueron?: boolean;
}): Promise<{ ok: boolean; error?: string; ocupante?: Ocupante }> {
  await requireSala();
  if (!UUID_RE.test(input.id) || !["confirmada", "llegado", "no_show"].includes(input.estado)) {
    return { ok: false, error: "datos" };
  }
  const mesas = input.estado === "llegado" && input.mesas?.length ? input.mesas : null;
  if (mesas && !mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  const tabla = tablaDe(input.tipo);
  const fila = await leerFila(input.tipo, input.id);
  if (!fila) return { ok: false, error: "no_existe" };
  // Una solicitud pendiente la aprueba o la rechaza el administrador, que es cuando se avisa al cliente
  if (fila.estado === "pendiente_aprobacion" && input.estado !== "llegado") return { ok: false, error: "por_aprobar" };

  const cambios: Record<string, unknown> = { estado: input.estado };
  let con018: Record<string, unknown> = {};
  if (input.estado === "llegado") {
    if (fila.fecha > fechaServicioBarcelona()) return { ok: false, error: "aun_no_es_hoy" };
    if (input.seFueron) {
      if (fila.estado !== "llegado") await fijarMesaAlLlegar(tabla, input.id);
      const cfg = await leerConfigMotor(createServiceClient());
      cambios.duracion_min = duracionPorHora(fila.hora.slice(0, 5), cfg.duraciones);
      con018 = { salida_at: new Date().toISOString() };
    } else {
      const ocupante = await quienSigueEn(fila.fecha, mesas, input.id);
      if (ocupante) return { ok: false, error: "mesa_ocupada", ocupante };
      if (mesas) cambios.mesas_fijadas = mesas;
    }
  } else if (input.estado === "confirmada") {
    // Al volver a «esperada» se olvida lo que se hubiera apuntado de su salida
    Object.assign(cambios, SIN_SALIDA);
    con018 = SIN_SALIDA_018;
  }
  // Un «No vino» que llega tarde (sin wifi) no levanta a quien ya se ha sentado
  const desde = input.estado === "llegado" ? enPie(input.tipo) : input.estado === "no_show" ? ["confirmada", "no_show"] : ["confirmada", "llegado"];
  const r = await guardarFila(tabla, input.id, cambios, { estados: desde, con018 });
  if (r.error) return { ok: false, error: r.error };
  if (r.n === 0) return { ok: false, error: "estado_cambiado" };
  if (input.estado === "llegado" && !mesas && !input.seFueron) await fijarMesaAlLlegar(tabla, input.id);
  refrescar();
  return { ok: true };
}

/**
 * Deshace un «No vino» o una cancelación: la reserva vuelve a estar en pie, a su hora. Si entretanto se
 * ha dado su mesa, avisa con horas cercanas; con `forzar` vuelve igual. Un grupo grande de la web que
 * estaba cancelado vuelve como solicitud pendiente (`pendiente`): darlo por bueno es cosa del
 * administrador. Si era un «No vino», ya estaba aprobado.
 */
export async function recuperarReserva(input: {
  tipo: TipoReserva;
  id: string;
  forzar?: boolean;
}): Promise<{ ok: boolean; error?: string; alternativas?: string[]; pendiente?: boolean }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const fila = await leerFila(input.tipo, input.id);
  if (!fila) return { ok: false, error: "no_existe" };
  if (!CERRADA.includes(fila.estado)) return { ok: false, error: "estado_cambiado" };

  const sitio = await haySitio(fila.fecha, fila.hora.slice(0, 5), fila.personas, { excluirId: fila.id, mesas: fila.mesas_fijadas });
  if (!sitio.cabe && !input.forzar && fila.fecha >= fechaServicioBarcelona()) {
    return { ok: false, error: "no_cabe", alternativas: sitio.alternativas };
  }
  const pendiente = input.tipo === "app" && fila.estado === "cancelada" && emailReal(fila.email) && sitio.grande;
  const cambios: Record<string, unknown> = { estado: pendiente ? "pendiente_aprobacion" : "confirmada", ...SIN_SALIDA };
  if (!sitio.conserva) cambios.mesas_fijadas = null;
  const r = await guardarFila(tablaDe(input.tipo), input.id, cambios, { estados: CERRADA, con018: SIN_SALIDA_018 });
  if (r.error) return { ok: false, error: r.error };
  if (r.n === 0) return { ok: false, error: "estado_cambiado" };
  refrescar();
  return { ok: true, pendiente };
}

type FilaCambio = {
  id: string;
  nombre: string;
  apellido?: string;
  email?: string | null;
  telefono: string | null;
  fecha: string;
  hora: string;
  personas: number;
  estado: string;
  mesas_fijadas: string[] | null;
  idioma?: "es" | "ca" | "en";
  cancel_token?: string;
};

async function leerFila(tipo: TipoReserva, id: string): Promise<FilaCambio | null> {
  const comunes = "id, nombre, telefono, fecha, hora, personas, estado, mesas_fijadas";
  const cols = tipo === "app" ? comunes + ", apellido, email, idioma, cancel_token" : comunes;
  const { data } = await createServiceClient().from(tablaDe(tipo)).select(cols).eq("id", id).maybeSingle();
  return data as unknown as FilaCambio | null;
}

interface Sitio {
  cabe: boolean;
  /** Sin sitio: horas cercanas que sí tienen */
  alternativas: string[];
  /** Grupo grande: el motor no lo coloca */
  grande: boolean;
  /** Ya era un grupo grande con las personas de `antes` */
  eraGrande: boolean;
  /** Le sirven las mesas que ya tenía puestas a mano */
  conserva: boolean;
  /** Queda sin mesa hasta que se le pongan a mano (grupo grande) */
  mesasAMano: boolean;
}

/**
 * ¿Hay mesa para ese grupo a esa hora? `mesas`: las que ya tiene puestas a mano; si le siguen sirviendo,
 * se queda en ellas (aunque vayan justos: las puso el bar; solo si son más que `antes` se mira que quepan).
 * Los grupos grandes no los coloca el motor: van a mano.
 */
async function haySitio(
  fecha: string,
  hora: string,
  personas: number,
  opts: { excluirId?: string; mesas?: string[] | null; antes?: number } = {},
): Promise<Sitio> {
  const dia = await cargarDia(fecha, { excluirId: opts.excluirId });
  const grande = esGrupoGrande(personas, dia.cfg);
  const eraGrande = opts.antes !== undefined && esGrupoGrande(opts.antes, dia.cfg);
  const base = asignar(dia.reservas, dia.opciones);
  const inicio = minutos(hora);
  const nueva = { id: "__nueva__", inicio, duracion: duracionPorHora(hora, dia.cfg.duraciones), personas };
  if (opts.mesas?.length) {
    const con = asignar([...dia.reservas, { ...nueva, fijada: opts.mesas }], dia.opciones);
    const op = con.asignacion.get(nueva.id);
    const enLasSuyas = op && op.mesas.length === opts.mesas.length && op.mesas.every((m) => opts.mesas!.includes(m));
    if (enLasSuyas && (grande || personas <= (opts.antes ?? personas) || op.max >= personas) && con.sinSitio.length <= base.sinSitio.length) {
      return { cabe: true, alternativas: [], grande, eraGrande, conserva: true, mesasAMano: false };
    }
    if (grande) return { cabe: false, alternativas: [], grande, eraGrande, conserva: false, mesasAMano: true };
  }
  if (grande) return { cabe: true, alternativas: [], grande, eraGrande, conserva: false, mesasAMano: true };
  const si = cabe(dia.reservas, nueva, dia.opciones, base);
  return { cabe: si, alternativas: si ? [] : horasCercanasConMesa(dia, personas, inicio, false, base), grande, eraGrande, conserva: false, mesasAMano: false };
}

/**
 * Cambia día, hora, personas, nombre o teléfono de una reserva, venga de donde venga. Si no hay mesa
 * a la hora nueva, avisa con horas cercanas; con `forzar` se guarda igual (el bar manda).
 * Si las mesas que tenía puestas a mano le siguen sirviendo ese día, las conserva; un grupo grande que
 * se queda sin ellas lo dice con `mesasAMano`. Si un camarero hace que una reserva de la web pase a ser
 * de grupo grande, queda pendiente de que la apruebe el administrador (`pendiente`).
 * `avisar`: manda al cliente el email con los datos nuevos (solo reservas de la web).
 */
export async function cambiarReserva(input: {
  tipo: TipoReserva;
  id: string;
  fecha?: string;
  hora?: string;
  personas?: number;
  nombre?: string;
  telefono?: string;
  forzar?: boolean;
  avisar?: boolean;
}): Promise<{ ok: true; avisado: boolean; mesasAMano?: boolean; pendiente?: boolean } | { ok: false; error: string; alternativas?: string[] }> {
  const rol = await requireSala();
  if (
    !UUID_RE.test(input.id) ||
    (input.fecha !== undefined && !FECHA_RE.test(input.fecha)) ||
    (input.hora !== undefined && !HORA_RE.test(input.hora)) ||
    (input.personas !== undefined && !personasValidas(input.personas))
  ) {
    return { ok: false, error: "datos" };
  }
  const fila = await leerFila(input.tipo, input.id);
  if (!fila) return { ok: false, error: "no_existe" };
  if (!enPie(input.tipo).includes(fila.estado)) return { ok: false, error: "estado_cambiado" };

  const fecha = input.fecha ?? fila.fecha;
  const hora = input.hora ?? fila.hora.slice(0, 5);
  const personas = input.personas ?? fila.personas;
  const cambiaCuando = fecha !== fila.fecha || hora !== fila.hora.slice(0, 5);
  const cambiaGrupo = personas !== fila.personas;
  if (fecha !== fila.fecha && fila.estado === "llegado") return { ok: false, error: "ya_sentada" };
  if (fecha !== fila.fecha && fecha < fechaServicioBarcelona()) return { ok: false, error: "fecha_past" };

  // Quien ya está sentado sigue en su mesa. El resto conserva la puesta a mano si le sirve ese mismo día;
  // si no, se la vuelve a dar el motor.
  const recolocar = (cambiaCuando || cambiaGrupo) && fila.estado !== "llegado";
  const sitio = recolocar
    ? await haySitio(fecha, hora, personas, {
        excluirId: fila.id,
        mesas: fecha === fila.fecha ? fila.mesas_fijadas : null,
        antes: fila.personas,
      })
    : null;
  if (sitio && !sitio.cabe && !input.forzar) return { ok: false, error: "no_cabe", alternativas: sitio.alternativas };

  const cambios: Record<string, unknown> = {};
  const con018: Record<string, unknown> = {};
  if (cambiaCuando) Object.assign(cambios, { fecha, hora: hora + ":00", duracion_min: null });
  if (cambiaGrupo) cambios.personas = personas;
  // Pasa a ser un grupo grande: eso lo aprueba el administrador, igual que cuando se pide por la web
  const pendiente =
    rol !== "admin" && input.tipo === "app" && fila.estado === "confirmada" && emailReal(fila.email) && Boolean(sitio?.grande) && !sitio!.eraGrande;
  if (pendiente) cambios.estado = "pendiente_aprobacion";
  if (sitio) {
    if (!sitio.conserva) cambios.mesas_fijadas = null;
    con018.mesas_previstas = null;
  }
  const nombre = limpiaTexto(input.nombre, 120);
  if (nombre && nombre !== `${fila.nombre} ${fila.apellido ?? ""}`.trim()) {
    if (input.tipo === "app") Object.assign(cambios, partirNombre(nombre));
    else cambios.nombre = nombre;
  }
  if (input.telefono !== undefined && input.telefono.trim() !== (fila.telefono ?? "")) {
    const telefono = limpiaTexto(input.telefono, 40);
    cambios.telefono = input.tipo === "app" ? (telefono ?? "") : telefono;
  }
  if (!Object.keys(cambios).length) return { ok: true, avisado: false };

  // A una solicitud pendiente no se le manda el email de cambio: dice «confirmada», y aún no lo está
  const avisar =
    Boolean(input.avisar) &&
    input.tipo === "app" &&
    (cambiaCuando || cambiaGrupo) &&
    fila.estado !== "pendiente_aprobacion" &&
    !pendiente &&
    emailReal(fila.email);
  let token = fila.cancel_token ?? "";
  if (input.tipo === "app" && cambiaCuando) Object.assign(cambios, reiniciarAvisos(fecha));
  // El email de cambio dice que el enlace anterior ya no vale: se manda uno nuevo
  if (avisar) cambios.cancel_token = token = randomUUID();

  // Con `token`: si otro la ha cambiado mientras (un compañero, o el cliente con su enlace), no se pisa
  const r = await guardarFila(tablaDe(input.tipo), fila.id, cambios, { estados: enPie(input.tipo), con018, token: fila.cancel_token });
  if (r.error) return { ok: false, error: r.error };
  if (r.n === 0) return { ok: false, error: "estado_cambiado" };

  const avisado =
    avisar &&
    (await avisarCambio(
      {
        id: fila.id,
        nombre: (cambios.nombre as string) ?? fila.nombre,
        apellido: (cambios.apellido as string) ?? fila.apellido ?? "",
        email: fila.email!,
        fecha,
        hora: hora + ":00",
        personas,
        idioma: fila.idioma ?? "es",
      },
      token,
      fila.cancel_token ?? "",
    ));
  if (pendiente) {
    await sendPushToAll({
      title: "Grupo grande por aprobar",
      body: `${fila.nombre} ${fila.apellido ?? ""}`.trim() + ` · ahora son ${personas} pers. · ${fecha.split("-").reverse().slice(0, 2).join("/")} ${hora}`,
      url: "/admin/pendientes",
    }).catch((err) => console.error("[PUSH] No se pudo avisar del grupo:", err instanceof Error ? err.message : err));
  }
  refrescar();
  return { ok: true, avisado, mesasAMano: sitio?.mesasAMano, pendiente };
}

/** Cancela una reserva desde el planning (el cliente ha llamado). `avisar`: le manda el email de cancelación. */
export async function cancelarReserva(input: {
  tipo: TipoReserva;
  id: string;
  avisar?: boolean;
}): Promise<{ ok: true; avisado: boolean } | { ok: false; error: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const fila = await leerFila(input.tipo, input.id);
  if (!fila) return { ok: false, error: "no_existe" };
  const r = await guardarFila(tablaDe(input.tipo), input.id, { estado: "cancelada" }, { estados: enPie(input.tipo) });
  if (r.error) return { ok: false, error: r.error };
  if (r.n === 0) return { ok: false, error: "estado_cambiado" };
  const avisado =
    Boolean(input.avisar) &&
    input.tipo === "app" &&
    fila.fecha >= fechaServicioBarcelona() &&
    emailReal(fila.email) &&
    (await avisarCancelacion({ ...fila, apellido: fila.apellido ?? "", email: fila.email, idioma: fila.idioma ?? "es" }, fila.cancel_token ?? ""));
  refrescar();
  return { ok: true, avisado };
}

export interface ReservaEncontrada {
  id: string;
  tipo: TipoReserva;
  fuente: FuenteReserva;
  nombre: string;
  fecha: string;
  hora: string;
  personas: number;
  estado: string;
  telefono: string | null;
}

/** Busca por nombre o teléfono en todos los días (desde hace un mes) y todos los canales. Primero las que vienen. */
export async function buscarReservas(q: string): Promise<ReservaEncontrada[]> {
  await requireSala();
  if (typeof q !== "string" || q.trim().length < 2 || q.length > 80) return [];
  const hoy = fechaServicioBarcelona();
  const desde = addDaysToDate(hoy, -30);
  const sc = createServiceClient();
  const [app, ext] = await Promise.all([
    sc.from("reservas").select("id, nombre, apellido, telefono, email, fecha, hora, personas, estado").gte("fecha", desde).neq("estado", "rechazada").order("fecha", { ascending: false }).limit(2000),
    sc.from("reservas_externas").select("id, fuente, nombre, telefono, fecha, hora, personas, estado").gte("fecha", desde).order("fecha", { ascending: false }).limit(2000),
  ]);
  type A = { id: string; nombre: string; apellido: string; telefono: string | null; email: string | null; fecha: string; hora: string; personas: number; estado: string };
  type E = { id: string; fuente: string; nombre: string; telefono: string | null; fecha: string; hora: string; personas: number; estado: string };
  const todas: ReservaEncontrada[] = [
    ...((app.data ?? []) as A[]).map((r) => ({
      id: r.id,
      tipo: "app" as const,
      fuente: (r.email?.endsWith("@internal.local") ? "walkin" : "app") as FuenteReserva,
      nombre: `${r.nombre} ${r.apellido}`.trim(),
      fecha: r.fecha,
      hora: r.hora.slice(0, 5),
      personas: r.personas,
      estado: r.estado,
      telefono: r.telefono,
    })),
    ...((ext.data ?? []) as E[]).map((r) => ({
      id: r.id,
      tipo: "externa" as const,
      fuente: (["thefork", "telefono", "whatsapp"].includes(r.fuente) ? r.fuente : "otra") as FuenteReserva,
      nombre: r.nombre || "Sin nombre",
      fecha: r.fecha,
      hora: r.hora.slice(0, 5),
      personas: r.personas,
      estado: r.estado,
      telefono: r.telefono,
    })),
  ].filter((r) => coincideBusqueda(q, r.nombre, r.telefono));
  const cuando = (r: ReservaEncontrada) => `${r.fecha} ${String(minutos(r.hora)).padStart(4, "0")}`;
  const vienen = todas.filter((r) => r.fecha >= hoy).sort((a, b) => cuando(a).localeCompare(cuando(b)));
  const pasadas = todas.filter((r) => r.fecha < hoy).sort((a, b) => cuando(b).localeCompare(cuando(a)));
  return [...vienen, ...pasadas].slice(0, 20);
}

const claveNota = (fecha: string) => `nota_dia:${fecha}`;

/** Nota del día para todo el turno («terraza cerrada», «grupo a las 21:00»…). Vacía = se borra. */
export async function guardarNotaDia(fecha: string, texto: string): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!FECHA_RE.test(fecha) || typeof texto !== "string") return { ok: false, error: "datos" };
  const r = await guardarPrivado(claveNota(fecha), texto.trim().slice(0, 500));
  if (r.ok) refrescar();
  return r;
}

export async function leerNotaDia(fecha: string): Promise<string> {
  await requireSala();
  if (!FECHA_RE.test(fecha)) return "";
  try {
    const v = await leerPrivado(claveNota(fecha));
    return typeof v === "string" ? v : "";
  } catch {
    return "";
  }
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
export async function terminarReserva(input: { tipo: TipoReserva; id: string }): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const tabla = tablaDe(input.tipo);
  const d = await duracionesDeHoy(tabla, input.id);
  if ("error" in d) return { ok: false, error: d.error };
  const transcurrido = minutosServicioAhora() - d.inicio;
  // Quien llegó antes de su hora también se puede ir antes de ella
  if (transcurrido < 0 && d.fila.estado !== "llegado") return { ok: false, error: "aun_no_ha_empezado" };
  // Antes de acortar: que se quede en la mesa donde estaba (con menos tiempo, el motor podría
  // pintarla en otra que ahora le cuadre mejor).
  if (d.fila.estado === "confirmada" || d.fila.estado === "llegado") await fijarMesaAlLlegar(tabla, input.id);
  // Lo que han estado de verdad, también si se han pasado de su tiempo
  const duracion_min = Math.min(600, Math.max(15, transcurrido));
  const r = await guardarFila(tabla, input.id, { duracion_min, estado: "llegado" }, {
    estados: ["confirmada", "llegado"],
    con018: { salida_at: new Date().toISOString() },
  });
  if (r.error) return { ok: false, error: r.error };
  if (r.n === 0) return { ok: false, error: "estado_cambiado" };
  refrescar();
  return { ok: true };
}

/** Deshace «Se han ido»: la reserva vuelve a ocupar su tiempo normal. */
export async function devolverMesa(input: { tipo: TipoReserva; id: string }): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id)) return { ok: false, error: "datos" };
  const r = await guardarFila(tablaDe(input.tipo), input.id, SIN_SALIDA, { estados: ["llegado"], con018: SIN_SALIDA_018 });
  if (r.error) return { ok: false, error: r.error };
  refrescar();
  return { ok: true };
}

/** «Siguen aquí» (+15, +30 min): la mesa cuenta como ocupada ese rato más desde ahora, y el motor mueve a quien viniera después. */
export async function alargarMesa(input: { tipo: TipoReserva; id: string; minutos: number }): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id) || ![15, 30, 45, 60].includes(input.minutos)) return { ok: false, error: "datos" };
  const tabla = tablaDe(input.tipo);
  const d = await duracionesDeHoy(tabla, input.id);
  if ("error" in d) return { ok: false, error: d.error };
  const transcurrido = Math.max(0, minutosServicioAhora() - d.inicio);
  const duracion_min = Math.min(600, Math.max(d.actual, transcurrido) + input.minutos);
  // Sin la migración 018 una duración apuntada significa «se han ido»: guardarla dejaría la mesa libre
  const r = await guardarFila(tabla, input.id, { duracion_min }, { estados: ["llegado"], con018: SIN_SALIDA_018, exige018: true });
  if (r.error) return { ok: false, error: r.error };
  if (r.n === 0) return { ok: false, error: "estado_cambiado" };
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

/** Hasta 4 horas cercanas en las que cabe el grupo (de las 16 más próximas, dentro del horario), en orden de reloj. */
function horasCercanasConMesa(dia: DiaMotor, personas: number, desde: number, soloDespues: boolean, base: Resultado): string[] {
  const candidatas = franjasReservables(dia.fecha, generateTimeSlots(), dia.cfg.cierres)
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

const duracionValida = (d: unknown): d is number => typeof d === "number" && Number.isInteger(d) && d >= 15 && d <= 600;

/** Quién ocupa esas mesas a esa hora, según el planning de ahora mismo (sin contar a `menosId`). */
async function quienesEn(fecha: string, trozo: Trozo, menosId?: string): Promise<string[]> {
  const dia = await cargarDia(fecha);
  const { asignacion } = asignar(dia.reservas, dia.opciones);
  const puestas = dia.reservas.map((r) => {
    const o = asignacion.get(r.id);
    return { ...r, opcion: o ? { mesas: o.mesas } : null };
  });
  return quienesHay(trozo, puestas, menosId).map((r) => r.id);
}

/**
 * Reserva creada tocando un hueco del planning: va a esas mesas y con esa duración. Si mientras tanto
 * se ha ocupado, no se guarda.
 */
export async function crearEnHueco(input: {
  fecha: string;
  hora: string;
  personas: number;
  mesas: string[];
  duracion: number;
  nombre?: string;
  telefono?: string;
  notas?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  await requireSala();
  if (!FECHA_RE.test(input.fecha) || !HORA_RE.test(input.hora) || !personasValidas(input.personas) || !duracionValida(input.duracion)) return { ok: false, error: "datos" };
  if (!input.mesas.length || !input.mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  if ((await quienesEn(input.fecha, { mesas: input.mesas, inicio: minutos(input.hora), duracion: input.duracion })).length) return { ok: false, error: "hueco_ocupado" };
  const cfg = await leerConfigMotor(createServiceClient());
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
      notas: limpiaTexto(input.notas, 500),
      estado: "confirmada",
      mesas_fijadas: input.mesas,
      // Con la duración normal no se guarda nada: así sigue a la de Ajustes
      ...(input.duracion === duracionPorHora(input.hora, cfg.duraciones) ? {} : { duracion_min: input.duracion, ...SIN_SALIDA_018 }),
    });
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true, id };
}

/**
 * Alarga o acorta una reserva y le da más o menos mesas (las bolitas del planning). No cambia la hora
 * de llegada. `null` en duración: la normal de su hora. No se guarda si choca con otra que antes no estorbaba.
 */
export async function estirarReserva(input: { tipo: TipoReserva; id: string; mesas: string[]; duracion: number | null }): Promise<{ ok: boolean; error?: string }> {
  await requireSala();
  if (!UUID_RE.test(input.id) || (input.duracion !== null && !duracionValida(input.duracion))) return { ok: false, error: "datos" };
  if (!input.mesas.length || !input.mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  const fila = await leerFila(input.tipo, input.id);
  if (!fila || !enPie(input.tipo).includes(fila.estado)) return { ok: false, error: "estado_cambiado" };
  const dia = await cargarDia(fila.fecha);
  const yo = dia.reservas.find((r) => r.id === input.id);
  if (!yo || yo.terminada) return { ok: false, error: "estado_cambiado" };
  const suyas = asignar(dia.reservas, dia.opciones).asignacion.get(yo.id)?.mesas ?? [];
  const ya = new Set(await quienesEn(fila.fecha, { mesas: suyas, inicio: yo.inicio, duracion: yo.duracion }, yo.id));
  // Lo que ocuparía de verdad: quien está sentado, desde que llegó y como poco hasta ahora
  const hora = fila.hora.slice(0, 5);
  const ocupara = ocupacionReal(
    { estado: fila.estado, inicio: minutos(hora), duracion: input.duracion ?? duracionPorHora(hora, dia.cfg.duraciones), terminada: false },
    fila.fecha === fechaServicioBarcelona() ? minutosServicioAhora() : null,
  );
  const nuevos = await quienesEn(fila.fecha, { mesas: input.mesas, inicio: ocupara.inicio, duracion: ocupara.duracion }, yo.id);
  if (nuevos.some((id) => !ya.has(id))) return { ok: false, error: "hueco_ocupado" };
  const r = await guardarFila(
    tablaDe(input.tipo),
    input.id,
    { mesas_fijadas: input.mesas, duracion_min: input.duracion },
    // Sin la migración 018 una duración apuntada significa «se han ido»: dejaría la mesa libre al sentarse
    { estados: enPie(input.tipo), con018: SIN_SALIDA_018, exige018: input.duracion !== null },
  );
  if (r.error) return { ok: false, error: r.error };
  if (!r.n) return { ok: false, error: "estado_cambiado" };
  refrescar();
  return { ok: true };
}

/** Sienta a un grupo sin reserva en esas mesas: queda apuntado como «sin reserva» y llegado. */
export async function sentarSinReserva(input: {
  fecha: string;
  hora: string;
  personas: number;
  mesas: string[];
  nombre?: string;
  /** Si no es la normal de esa hora */
  duracion?: number;
}): Promise<{ ok: boolean; id?: string; error?: string; ocupante?: Ocupante }> {
  await requireSala();
  if (!FECHA_RE.test(input.fecha) || !HORA_RE.test(input.hora) || !personasValidas(input.personas)) {
    return { ok: false, error: "datos" };
  }
  if (!input.mesas.length || !input.mesas.every((m) => MESAS_VALIDAS.has(m))) return { ok: false, error: "mesa_desconocida" };
  // Hoy se sientan ahora: la hora de la pantalla puede ser de una búsqueda de hace un rato
  const hora = input.fecha === fechaServicioBarcelona() ? hhmm(Math.floor(minutosServicioAhora() / 5) * 5) : input.hora;
  const ocupante = await quienSigueEn(input.fecha, input.mesas);
  if (ocupante) return { ok: false, error: "mesa_ocupada", ocupante };
  const sc = createServiceClient();
  const id = randomUUID();
  const [y, mo, d] = input.fecha.split("-").map(Number);
  const nombre = limpiaTexto(input.nombre, 80);
  const fila = {
    id,
    cancel_token: randomUUID(),
    cancel_token_expires_at: new Date(Date.UTC(y, mo - 1, d + 7)).toISOString(),
    nombre: nombre ?? "Sin reserva",
    apellido: nombre ? "· sin reserva" : `· mesa ${numerosMesas(input.mesas)}`,
    telefono: "",
    // Dirección interna inventada: así se reconocen los «sin reserva» (y nunca se les escribe)
    email: `walkin-${id}@internal.local`,
    fecha: input.fecha,
    hora: hora + ":00",
    personas: input.personas,
    estado: "llegado" as const,
    idioma: "es" as const,
    mesas_fijadas: input.mesas,
    ...(duracionValida(input.duracion) ? { duracion_min: input.duracion, ...SIN_SALIDA_018 } : {}),
  };
  const { error } = await sc.from("reservas").insert(fila);
  if (error) return { ok: false, error: error.message };
  refrescar();
  return { ok: true, id };
}

/**
 * Apunta desde «¿Dónde siento a…?» una reserva para más tarde (o para otro día), sin mesa fija:
 * el motor le da la que mejor encaja, como a las de la web. Se comprueba otra vez que cabe. Un grupo
 * grande se apunta sin mesa y lo dice (`mesasAMano`).
 */
export async function apuntarReservaRapida(input: {
  fecha: string;
  hora: string;
  personas: number;
  nombre?: string;
  telefono?: string;
}): Promise<{ ok: true; id: string; mesasAMano?: boolean } | { ok: false; error: string; alternativas?: string[] }> {
  await requireSala();
  if (!FECHA_RE.test(input.fecha) || !HORA_RE.test(input.hora) || !personasValidas(input.personas)) {
    return { ok: false, error: "datos" };
  }
  const sitio = await haySitio(input.fecha, input.hora, input.personas);
  if (!sitio.cabe) return { ok: false, error: "no_cabe", alternativas: sitio.alternativas };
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
  return { ok: true, id, mesasAMano: sitio.mesasAMano };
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
  "mesa7_desde",
]);

/** Guarda un ajuste del motor (crea la fila si aún no existe). */
export async function guardarAjusteMotor(clave: string, valor: number | boolean): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  if (!AJUSTES_MOTOR.has(clave)) return { ok: false, error: "clave" };
  if (clave === "motor_bloqueo_activo") {
    if (typeof valor !== "boolean") return { ok: false, error: "valor" };
  } else if (clave === "mesa7_desde") {
    if (typeof valor !== "number" || !Number.isInteger(valor) || valor < 2 || valor > 18) return { ok: false, error: "valor" };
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

/** Hora de cierre de cada día de la semana («0» = domingo … «6» = sábado, «HH:MM»). La última reserva online es una hora antes. */
export async function guardarCierres(cierres: Record<string, string>): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const dias = ["0", "1", "2", "3", "4", "5", "6"];
  if (!cierres || !dias.every((d) => typeof cierres[d] === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(cierres[d]))) return { ok: false, error: "valor" };
  const valor = leerCierres(Object.fromEntries(dias.map((d) => [d, cierres[d]])));
  const { error } = await createServiceClient()
    .from("configuracion")
    .upsert({ clave: "cierres_semana", valor, updated_at: new Date().toISOString() }, { onConflict: "clave" });
  if (error) return { ok: false, error: error.message };
  revalidatePath("/", "layout");
  return { ok: true };
}
