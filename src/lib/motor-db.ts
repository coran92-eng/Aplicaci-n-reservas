// Datos del motor de reservas: lee del día las reservas de la app y las de TheFork (reservas_externas)
// y la configuración (duraciones, interruptor del bloqueo, días con la planta de arriba abierta).
// Solo servidor. Si algo falla al leer, devuelve null y quien llama sigue como antes del motor
// (la reserva online nunca se rompe por el motor).
import { createServiceClient } from "@/lib/supabase/server";
import { fechaServicioBarcelona, generateTimeSlots, minutosServicioAhora } from "@/lib/utils";
import { emailPendiente, ocupacionReal } from "@/lib/sala";
import { franjasReservables, horaReservable, leerCierres, type Cierres } from "@/lib/horario";
import {
  asignar,
  cabe,
  duracionPorHora,
  horasConMesa,
  mesaQuieta,
  minutos,
  opcionesSala,
  previstasQueCambian,
  DURACIONES_POR_DEFECTO,
  MESA7_DESDE,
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
  /** Hora prevista de salida, en minutos del servicio (sin contar si se han pasado) */
  finPrevisto: number;
  /** Minutos que se pasan de su hora los que siguen sentados (0 si no) */
  sobre: number;
  /** Ya se ha tocado «Se han ido» */
  terminada: boolean;
  /** El email de confirmación no le llegó al cliente */
  sinEmail: boolean;
  /** Cuándo se apuntó (ISO), para avisar de las nuevas */
  creada: string | null;
  /** Ficha del cliente (solo reservas de la web) */
  clienteId: string | null;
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
  /** Hora de cierre de cada día de la semana (la última reserva online, una hora antes) */
  cierres: Cierres;
  /** Desde cuántas personas un grupo va primero a la 7 entera */
  mesa7Desde: number;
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
  /** La base de datos ya guarda la mesa prevista (migración 018) */
  guardaPrevistas: boolean;
}

type Supa = ReturnType<typeof createServiceClient>;

const num = (v: unknown, def: number) => (typeof v === "number" && v >= 15 && v <= 600 ? v : def);

/** La configuración del motor a partir de las filas de «configuracion» ya leídas. */
export function configMotor(c: Record<string, unknown>): ConfigMotor {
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
    cierres: leerCierres(c.cierres_semana),
    mesa7Desde: typeof c.mesa7_desde === "number" && c.mesa7_desde >= 2 && c.mesa7_desde <= 18 ? c.mesa7_desde : MESA7_DESDE,
  };
}

export async function leerConfigMotor(sc: Supa): Promise<ConfigMotor> {
  const { data } = await sc.from("configuracion").select("clave, valor");
  const c: Record<string, unknown> = {};
  for (const row of (data ?? []) as { clave: string; valor: unknown }[]) c[row.clave] = row.valor;
  return configMotor(c);
}

type FilaComun = {
  id: string;
  hora: string;
  personas: number;
  estado: string;
  telefono: string | null;
  created_at?: string | null;
  duracion_min?: number | null;
  mesas_fijadas?: string[] | null;
  mesas_previstas?: string[] | null;
  salida_at?: string | null;
  menu?: string | null;
  pago?: string | null;
  senal_eur?: number | string | null;
};

type FilaReserva = FilaComun & {
  nombre: string;
  apellido: string;
  notas_cliente: string | null;
  email: string | null;
  notas_internas?: string | null;
  idioma?: string | null;
  cliente_id?: string | null;
};

type FilaExterna = FilaComun & { fuente: string; nombre: string; notas: string | null };

// Columnas por migración, de más a menos: si una aún no está aplicada, se lee sin sus columnas.
const COL_018 = ", salida_at, mesas_previstas";
const COL_016 = ", menu, pago, senal_eur";
const COL_015 = ", duracion_min, mesas_fijadas";

async function leerReservasApp(sc: Supa, fecha: string): Promise<{ filas: FilaReserva[]; con018: boolean }> {
  const base = "id, nombre, apellido, hora, personas, estado, notas_cliente, notas_internas, idioma, telefono, email, created_at, cliente_id";
  for (const extra of [COL_015 + COL_016 + COL_018, COL_015 + COL_016, COL_015, ""]) {
    const r = await sc.from("reservas").select(base + extra).eq("fecha", fecha).in("estado", [...ESTADOS_OCUPAN]);
    if (!r.error) return { filas: (r.data ?? []) as unknown as FilaReserva[], con018: extra.includes(COL_018) };
    if (extra === "") throw new Error(r.error.message);
  }
  return { filas: [], con018: false };
}

async function leerExternas(sc: Supa, fecha: string): Promise<{ filas: FilaExterna[]; con018: boolean }> {
  const base = "id, fuente, hora, personas, nombre, estado, notas, telefono, created_at" + COL_015;
  for (const extra of [COL_016 + COL_018, COL_016, ""]) {
    const r = await sc.from("reservas_externas").select(base + extra).eq("fecha", fecha).in("estado", ["confirmada", "llegado"]);
    if (!r.error) return { filas: (r.data ?? []) as unknown as FilaExterna[], con018: extra.includes(COL_018) };
  }
  return { filas: [], con018: false }; // sin la tabla (015 sin aplicar) no hay externas
}

/**
 * Cambia una reserva (si está en uno de `estados`). `con018` son columnas de la migración 018: si aún
 * no está aplicada, se guarda lo demás; con `exige018` no se guarda nada y se dice. `token`: solo si
 * el enlace del cliente sigue siendo ese (nadie la ha cambiado mientras). Devuelve cuántas filas cambia.
 */
export async function guardarFila(
  tabla: "reservas" | "reservas_externas",
  id: string,
  cambios: Record<string, unknown>,
  opts: { estados?: string[]; con018?: Record<string, unknown>; exige018?: boolean; token?: string } = {},
): Promise<{ n: number; error?: string }> {
  const sc = createServiceClient();
  const base = tabla === "reservas_externas" ? { ...cambios, updated_at: new Date().toISOString() } : cambios;
  const con018 = opts.con018 ?? {};
  const guardar = (c: Record<string, unknown>) => {
    let q = sc.from(tabla).update(c).eq("id", id);
    if (opts.estados) q = q.in("estado", opts.estados);
    if (opts.token) q = q.eq("cancel_token", opts.token);
    return q.select("id");
  };
  let r = await guardar({ ...base, ...con018 });
  if (r.error && Object.keys(con018).length && /salida_at|mesas_previstas/.test(r.error.message)) {
    if (opts.exige018) return { n: 0, error: "falta_migracion_018" };
    r = await guardar(base);
  }
  return r.error ? { n: 0, error: r.error.message } : { n: r.data?.length ?? 0 };
}

/** Apunta (o quita, si ya ha salido) en las notas del bar que el email no le llegó al cliente. */
export async function anotarEmail(id: string, enviado: boolean, detalle = ""): Promise<void> {
  try {
    const sc = createServiceClient();
    const { data } = await sc.from("reservas").select("notas_internas").eq("id", id).maybeSingle();
    const antes = (data as { notas_internas: string | null } | null)?.notas_internas ?? "";
    const lineas = antes.split("\n").filter((l) => l.trim() && !l.trim().startsWith("[EMAIL_PENDIENTE]"));
    if (!enviado) lineas.push(`[EMAIL_PENDIENTE] ${detalle}`.trim());
    const notas_internas = lineas.join("\n") || null;
    if (notas_internas !== (antes || null)) await sc.from("reservas").update({ notas_internas }).eq("id", id);
  } catch (err) {
    console.error("[EMAIL] No se pudo anotar el estado del email:", err);
  }
}

function fuenteExterna(f: string): FuenteReserva {
  return f === "thefork" || f === "telefono" || f === "whatsapp" ? f : "otra";
}

export async function cargarDia(fecha: string, opts: { excluirId?: string; sc?: Supa } = {}): Promise<DiaMotor> {
  const sc = opts.sc ?? createServiceClient();
  const [cfg, app, ext] = await Promise.all([leerConfigMotor(sc), leerReservasApp(sc, fecha), leerExternas(sc, fecha)]);
  // Hoy, quien está sentado ocupa su mesa hasta que se toque «Se han ido» (ver ocupacionReal)
  const ahora = fecha === fechaServicioBarcelona() ? minutosServicioAhora() : null;

  /** Lo que comparten las reservas de la web y las de fuera: hora, tramo que ocupan, mesas y menú. */
  const comun = (f: FilaComun, con018: boolean) => {
    const hora = f.hora.slice(0, 5);
    const previsto = { inicio: minutos(hora), duracion: f.duracion_min ?? duracionPorHora(hora, cfg.duraciones) };
    const sentada = f.estado === "llegado";
    // Antes de la migración 018, «Se han ido» solo se nota en que la duración está acortada
    const terminada = sentada && (con018 ? Boolean(f.salida_at) : f.duracion_min != null);
    const real = ocupacionReal({ estado: f.estado, ...previsto, terminada }, ahora);
    return {
      id: f.id,
      hora,
      estado: f.estado,
      personas: f.personas,
      telefono: f.telefono,
      inicio: real.inicio,
      duracion: real.duracion,
      finPrevisto: previsto.inicio + previsto.duracion,
      sobre: real.sobre,
      terminada,
      sentada,
      fijada: f.mesas_fijadas ?? null,
      prevista: f.mesas_previstas ?? null,
      quieta: !sentada && mesaQuieta(previsto.inicio, ahora),
      menu: f.menu ?? null,
      pago: aPago(f.pago),
      senal: aNum(f.senal_eur),
      creada: f.created_at ?? null,
    };
  };

  const reservas: ReservaPlan[] = [];
  for (const r of app.filas) {
    if (r.id === opts.excluirId) continue;
    reservas.push({
      ...comun(r, app.con018),
      tipo: "app",
      fuente: r.email?.endsWith("@internal.local") ? "walkin" : "app",
      nombre: `${r.nombre} ${r.apellido}`.trim(),
      notas: r.notas_cliente,
      notasInternas: r.notas_internas ?? null,
      idioma: r.idioma ?? null,
      sinEmail: emailPendiente(r.notas_internas),
      clienteId: r.cliente_id ?? null,
    });
  }
  for (const e of ext.filas) {
    if (e.id === opts.excluirId) continue;
    reservas.push({
      ...comun(e, ext.con018),
      tipo: "externa",
      fuente: fuenteExterna(e.fuente),
      nombre: e.nombre || "Sin nombre",
      notas: e.notas,
      notasInternas: null,
      idioma: null,
      sinEmail: false,
      clienteId: null,
    });
  }
  reservas.sort((a, b) => a.inicio - b.inicio || a.nombre.localeCompare(b.nombre));
  const grandes = reservas.filter((r) => esGrupoGrande(r.personas, cfg) && !(r.fijada && r.fijada.length));
  const colocables = reservas.filter((r) => !grandes.includes(r));
  // La planta de arriba está siempre abierta: el motor la usa cuando la planta baja está llena
  // o el grupo no cabe abajo (ver coste en motor.ts). planta_arriba_fechas ya no se usa.
  return {
    fecha,
    reservas: colocables,
    grandes,
    cfg,
    arriba: true,
    opciones: opcionesSala(true, { mesa7Desde: cfg.mesa7Desde }),
    guardaPrevistas: app.con018 && ext.con018,
  };
}

/**
 * Coloca el día y guarda la mesa prevista de cada reserva, para que la próxima vez se respete.
 * Si no se puede guardar, el planning sale igual.
 */
export async function planDia(fecha: string): Promise<DiaMotor & { resultado: Resultado }> {
  const sc = createServiceClient();
  const dia = await cargarDia(fecha, { sc });
  const resultado = asignar(dia.reservas, dia.opciones);
  if (dia.guardaPrevistas && fecha >= fechaServicioBarcelona()) {
    const tipo = new Map(dia.reservas.map((r) => [r.id, r.tipo]));
    await Promise.allSettled(
      previstasQueCambian(dia.reservas, resultado.asignacion).map(({ id, mesas }) =>
        sc.from(tipo.get(id) === "app" ? "reservas" : "reservas_externas").update({ mesas_previstas: mesas }).eq("id", id),
      ),
    );
  }
  return { ...dia, resultado };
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

/** Gente sentada en una mesa a la que nadie ha marcado «Se han ido». */
export interface Ocupante {
  id: string;
  tipo: "app" | "externa";
  nombre: string;
  mesas: string[];
}

/**
 * ¿Sigue alguien sentado ahora mismo en esas mesas? (sin `mesas`: las que la reserva `id` tenga
 * puestas a mano). Solo hoy: en otros días no hay nadie sentado.
 */
export async function quienSigueEn(fecha: string, mesas: string[] | null, id?: string): Promise<Ocupante | null> {
  if (fecha !== fechaServicioBarcelona()) return null;
  const dia = await cargarDia(fecha);
  const donde = mesas ?? dia.reservas.find((r) => r.id === id)?.fijada ?? null;
  if (!donde?.length) return null;
  const ahora = minutosServicioAhora();
  const { asignacion } = asignar(dia.reservas, dia.opciones);
  for (const r of dia.reservas) {
    if (r.id === id || !r.sentada || r.terminada || r.inicio > ahora || r.inicio + r.duracion <= ahora) continue;
    const suyas = asignacion.get(r.id)?.mesas ?? [];
    if (suyas.some((m) => donde.includes(m))) return { id: r.id, tipo: r.tipo, nombre: r.nombre, mesas: suyas };
  }
  return null;
}

/** Una reserva que ya no está en pie ese día (no vino o cancelada), para poder recuperarla. */
export interface ReservaCerrada {
  id: string;
  tipo: "app" | "externa";
  fuente: FuenteReserva;
  nombre: string;
  hora: string;
  personas: number;
  estado: "cancelada" | "no_show";
  telefono: string | null;
}

export async function leerCerradas(fecha: string): Promise<ReservaCerrada[]> {
  const sc = createServiceClient();
  const estados = ["cancelada", "no_show"];
  const [app, ext] = await Promise.all([
    sc.from("reservas").select("id, nombre, apellido, hora, personas, estado, telefono, email").eq("fecha", fecha).in("estado", estados),
    sc.from("reservas_externas").select("id, fuente, nombre, hora, personas, estado, telefono").eq("fecha", fecha).in("estado", estados),
  ]);
  type A = { id: string; nombre: string; apellido: string; hora: string; personas: number; estado: string; telefono: string | null; email: string | null };
  type E = { id: string; fuente: string; nombre: string; hora: string; personas: number; estado: string; telefono: string | null };
  const out: ReservaCerrada[] = [
    // Un «sin reserva» cancelado es un toque deshecho: no se enseña
    ...((app.data ?? []) as A[])
      .filter((r) => !r.email?.endsWith("@internal.local"))
      .map((r) => ({
        id: r.id,
        tipo: "app" as const,
        fuente: "app" as const,
        nombre: `${r.nombre} ${r.apellido}`.trim(),
        hora: r.hora.slice(0, 5),
        personas: r.personas,
        estado: r.estado as ReservaCerrada["estado"],
        telefono: r.telefono,
      })),
    ...((ext.data ?? []) as E[]).map((e) => ({
      id: e.id,
      tipo: "externa" as const,
      fuente: fuenteExterna(e.fuente),
      nombre: e.nombre || "Sin nombre",
      hora: e.hora.slice(0, 5),
      personas: e.personas,
      estado: e.estado as ReservaCerrada["estado"],
      telefono: e.telefono,
    })),
  ];
  return out.sort((a, b) => minutos(a.hora) - minutos(b.hora));
}

/** Lo que conviene saber de un cliente que ya ha venido. */
export interface FichaCliente {
  /** Veces que ha venido antes de este día */
  visitas: number;
  noShows: number;
  /** Notas del bar en su ficha */
  notas: string | null;
  /** Lo último que escribió al reservar (alergias, peticiones…) */
  ultimaNota: string | null;
}

/** Ficha de los clientes de la web con reserva ese día, por id de cliente. Si falla, sin fichas. */
export async function leerFichas(clienteIds: string[], fecha: string): Promise<Record<string, FichaCliente>> {
  const ids = [...new Set(clienteIds)];
  if (!ids.length) return {};
  const sc = createServiceClient();
  const [cl, prev] = await Promise.all([
    sc.from("clientes").select("id, notas").in("id", ids),
    sc
      .from("reservas")
      .select("cliente_id, fecha, estado, notas_cliente")
      .in("cliente_id", ids)
      .lt("fecha", fecha)
      .in("estado", ["llegado", "no_show"])
      .order("fecha", { ascending: false })
      .limit(1000),
  ]);
  const fichas: Record<string, FichaCliente> = {};
  const ficha = (id: string) => (fichas[id] ??= { visitas: 0, noShows: 0, notas: null, ultimaNota: null });
  for (const c of (cl.data ?? []) as { id: string; notas: string | null }[]) if (c.notas?.trim()) ficha(c.id).notas = c.notas.trim();
  for (const r of (prev.data ?? []) as { cliente_id: string; estado: string; notas_cliente: string | null }[]) {
    const f = ficha(r.cliente_id);
    if (r.estado === "llegado") f.visitas++;
    else f.noShows++;
    if (!f.ultimaNota && r.notas_cliente?.trim()) f.ultimaNota = r.notas_cliente.trim();
  }
  return fichas;
}

/** El grupo más grande que el motor sabe sentar ese día; por encima, lo decide el bar a mano. */
export function maxPersonasMotor(opciones: Opcion[]): number {
  return Math.max(...opciones.map((o) => o.max));
}

/**
 * Horas de la reserva online en las que cabe un grupo. null = el motor no se aplica
 * (apagado, grupo grande —va como solicitud—, más grande que cualquier mesa, o error al leer): se sigue como antes.
 */
export async function horasConMesaDia(fecha: string, personas: number, horas?: string[], excluirId?: string): Promise<string[] | null> {
  try {
    const dia = await cargarDia(fecha, { excluirId });
    if (!dia.cfg.bloqueoActivo || esGrupoGrande(personas, dia.cfg) || personas > maxPersonasMotor(dia.opciones)) return null;
    const lista = franjasReservables(fecha, horas ?? generateTimeSlots(), dia.cfg.cierres);
    return horasConMesa(dia.reservas, lista, personas, dia.opciones, dia.cfg.duraciones);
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

/**
 * Recién guardada una reserva de la web: ¿sigue cabiendo contando solo las que entraron antes que ella?
 * Si dos clientes piden a la vez la última mesa, los dos pasan la primera comprobación; con esta, solo
 * se queda quien llegó primero. Ante cualquier duda (error, motor apagado, grupo grande), se queda.
 */
export async function sigueCabiendo(fecha: string, id: string): Promise<boolean> {
  try {
    const dia = await cargarDia(fecha);
    const yo = dia.reservas.find((r) => r.id === id);
    if (!yo?.creada || !dia.cfg.bloqueoActivo || esGrupoGrande(yo.personas, dia.cfg)) return true;
    // Son fechas ISO de la misma base de datos: se pueden comparar como texto
    const antes = dia.reservas.filter((r) => r.id !== id && (!r.creada || r.creada < yo.creada! || (r.creada === yo.creada && r.id < id)));
    return cabe(antes, { id, inicio: yo.inicio, duracion: yo.duracion, personas: yo.personas }, dia.opciones);
  } catch (err) {
    console.error("[MOTOR] No se pudo volver a comprobar la mesa:", err);
    return true;
  }
}

/** ¿Se puede reservar online a esa hora ese día, según la hora de cierre? (vale aunque el motor esté apagado) */
export function dentroDeHorario(fecha: string, hora: string, config: Record<string, unknown>): boolean {
  return horaReservable(fecha, hora, leerCierres(config.cierres_semana));
}
