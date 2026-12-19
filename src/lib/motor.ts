// Motor de reservas de Corte de Manga: coloca cada reserva en una mesa y calcula los huecos.
// Lo usan la reserva online (solo ofrece horas con mesa), el panel (planning del día) y el aviso
// de dónde sentar a quien entra sin reserva. Sin imports: se prueba con node directamente.
//
// La sala (decisiones de Coran, dic 2026):
//   · Planta baja: mesas 1 a 6 de 2, en fila, juntables con la de al lado; al juntarlas admiten
//     cabeceras (2 juntas = 6, 3 = 8…). La fila no se junta con la 7.
//   · Mesa 7, grande: dos grupos en los extremos (máx. 5 cada uno) o un grupo que la ocupa entera
//     (de 6 en adelante; con mesitas auxiliares hasta 18).
//   · Planta de arriba (solo los días que se abre): 8 y 9 de 6, fijas; 10 a 13 de 2, móviles,
//     juntables como la fila de abajo (las cuatro con cabeceras = 10).
//   · La terraza queda fuera del motor.

export type Zona = "baja" | "arriba";

export interface Opcion {
  /** "1", "1+2", "7A", "7" (entera), "8", "10+11"… */
  id: string;
  /** Mesas físicas que ocupa */
  mesas: string[];
  /** Personas que caben */
  max: number;
  zona: Zona;
  tipo: "simple" | "unida" | "extremo" | "entera" | "manual";
}

export interface ReservaMotor {
  id: string;
  /** Minutos desde las 00:00 del día de servicio (las 00:xx cuentan como 24:xx) */
  inicio: number;
  /** Minutos que ocupa la mesa */
  duracion: number;
  personas: number;
  /** Mesas fijadas a mano en el panel (ids de mesa física), si las hay */
  fijada?: string[] | null;
}

export interface Resultado {
  /** Opción asignada a cada reserva; null si no cabe */
  asignacion: Map<string, Opcion | null>;
  sinSitio: string[];
}

export interface Duraciones {
  desayuno: number;
  comida: number;
  tarde: number;
  cena: number;
  noche: number;
}

export const DURACIONES_POR_DEFECTO: Duraciones = { desayuno: 60, comida: 90, tarde: 90, cena: 135, noche: 90 };

export const MESAS_BAJA = ["1", "2", "3", "4", "5", "6", "7A", "7B"]; // orden del planning: 1–6 y luego el 7
export const MESAS_ARRIBA = ["8", "9", "10", "11", "12", "13"];

const FILA_BAJA = ["1", "2", "3", "4", "5", "6"];
const FILA_ARRIBA = ["10", "11", "12", "13"];

/** Mesas sueltas de una fila y todas las uniones de mesas seguidas (2k plazas + 2 cabeceras). */
function fila(mesas: string[], zona: Zona): Opcion[] {
  const out: Opcion[] = [];
  for (let i = 0; i < mesas.length; i++) {
    out.push({ id: mesas[i], mesas: [mesas[i]], max: 2, zona, tipo: "simple" });
    for (let k = 2; i + k <= mesas.length; k++) {
      const m = mesas.slice(i, i + k);
      out.push({ id: m.join("+"), mesas: m, max: 2 * k + 2, zona, tipo: "unida" });
    }
  }
  return out;
}

/** Todas las formas de sentar a un grupo que permite la sala ese día. */
export function opcionesSala(arribaAbierta: boolean): Opcion[] {
  const ops: Opcion[] = [
    ...fila(FILA_BAJA, "baja"),
    { id: "7A", mesas: ["7A"], max: 5, zona: "baja", tipo: "extremo" },
    { id: "7B", mesas: ["7B"], max: 5, zona: "baja", tipo: "extremo" },
    { id: "7", mesas: ["7A", "7B"], max: 18, zona: "baja", tipo: "entera" },
  ];
  if (arribaAbierta) {
    ops.push({ id: "8", mesas: ["8"], max: 6, zona: "arriba", tipo: "simple" });
    ops.push({ id: "9", mesas: ["9"], max: 6, zona: "arriba", tipo: "simple" });
    ops.push(...fila(FILA_ARRIBA, "arriba"));
  }
  return ops;
}

/** Nombre corto para el panel: "1+2", "7 (extremo)", "7 entera"… */
export function nombreOpcion(o: Opcion): string {
  if (o.tipo === "manual") return `Mesas ${o.mesas.join("+")} (a mano)`;
  if (o.tipo === "extremo") return `7 · extremo ${o.id === "7A" ? "A" : "B"}`;
  if (o.tipo === "entera") return "7 entera";
  return o.mesas.length > 1 ? `Mesas ${o.id}` : `Mesa ${o.id}`;
}

/** "19:30" → 1170; las 00:xx–05:xx son la madrugada de ese mismo servicio (24:xx–29:xx). */
export function minutos(hora: string): number {
  const [h, m] = hora.slice(0, 5).split(":").map(Number);
  return ((h || 0) < 6 ? (h || 0) + 24 : h || 0) * 60 + (m || 0);
}

/** 1170 → "19:30"; 1455 → "00:15". */
export function hhmm(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Duración por defecto según la hora (mismos cortes que el resto de la app). */
export function duracionPorHora(hora: string, d: Duraciones = DURACIONES_POR_DEFECTO): number {
  const [h, m] = hora.slice(0, 5).split(":").map(Number);
  const min = (h || 0) * 60 + (m || 0);
  if ((h || 0) < 6) return d.noche;
  if (min < 12 * 60 + 30) return d.desayuno;
  if (min < 16 * 60 + 30) return d.comida;
  if (min < 19 * 60) return d.tarde;
  return d.cena;
}

function seSolapan(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

/** Cuanto más bajo, mejor encaja la opción para ese grupo. */
function coste(o: Opcion, personas: number): number {
  let c = (o.max - personas) * 2; // sillas vacías
  c += (o.mesas.length - 1) * 3; // juntar mesas cuesta montarlo
  if (o.tipo === "entera") c += 12; // la 7 entera solo si hace falta
  if (o.zona === "arriba") c += 40; // arriba solo si abajo no hay sitio (mejor las dos mesas abajo)
  return c;
}

type Ocupacion = Map<string, Array<[number, number, string]>>;

function libre(oc: Ocupacion, o: Opcion, i0: number, i1: number): boolean {
  for (const mesa of o.mesas) {
    const tramos = oc.get(mesa);
    if (!tramos) continue;
    for (const [a, b] of tramos) if (seSolapan(i0, i1, a, b)) return false;
  }
  return true;
}

function ocupar(oc: Ocupacion, o: Opcion, i0: number, i1: number, id: string) {
  for (const mesa of o.mesas) {
    const t = oc.get(mesa);
    if (t) t.push([i0, i1, id]);
    else oc.set(mesa, [[i0, i1, id]]);
  }
}

function soltar(oc: Ocupacion, o: Opcion, id: string) {
  for (const mesa of o.mesas) {
    const t = oc.get(mesa);
    if (!t) continue;
    const i = t.findIndex((x) => x[2] === id);
    if (i >= 0) t.splice(i, 1);
  }
}

const TODAS_LAS_MESAS = new Set([...MESAS_BAJA, ...MESAS_ARRIBA]);

/**
 * La opción que corresponde a unas mesas fijadas a mano. Si esa combinación no es una de las
 * habituales (un grupo grande en varias mesas), se crea a medida: el bar manda.
 */
export function opcionDeMesas(mesas: string[], opciones: Opcion[]): Opcion | null {
  const clave = [...mesas].sort().join("|");
  const habitual = opciones.find((o) => [...o.mesas].sort().join("|") === clave);
  if (habitual) return habitual;
  const validas = [...new Set(mesas)].filter((m) => TODAS_LAS_MESAS.has(m));
  if (!validas.length || validas.length !== mesas.length) return null;
  const orden = [...MESAS_BAJA, ...MESAS_ARRIBA];
  validas.sort((a, b) => orden.indexOf(a) - orden.indexOf(b));
  return {
    id: "manual:" + validas.join("+"),
    mesas: validas,
    max: 99,
    zona: validas.some((m) => MESAS_ARRIBA.includes(m)) ? "arriba" : "baja",
    tipo: "manual",
  };
}

/**
 * Coloca todas las reservas. Primero las fijadas a mano; después el resto por hora de llegada
 * (a igual hora, los grupos grandes primero), cada una en la opción que mejor encaja. Si alguna
 * no cabe, prueba a recolocar las anteriores (búsqueda con límite) antes de dejarla sin sitio.
 */
export function asignar(reservas: ReservaMotor[], opciones: Opcion[], presupuesto = 6000): Resultado {
  const oc: Ocupacion = new Map();
  const asignacion = new Map<string, Opcion | null>();
  const libres: ReservaMotor[] = [];

  for (const r of reservas) {
    const op = r.fijada && r.fijada.length ? opcionDeMesas(r.fijada, opciones) : null;
    if (op && libre(oc, op, r.inicio, r.inicio + r.duracion)) {
      ocupar(oc, op, r.inicio, r.inicio + r.duracion, r.id);
      asignacion.set(r.id, op);
    } else {
      libres.push(r);
    }
  }

  libres.sort((a, b) => a.inicio - b.inicio || b.personas - a.personas || a.id.localeCompare(b.id));

  const candidatas = (r: ReservaMotor) =>
    opciones
      .filter((o) => o.max >= r.personas)
      .sort((a, b) => coste(a, r.personas) - coste(b, r.personas) || a.id.localeCompare(b.id));

  // 1) Pasada rápida: la mejor opción libre para cada una.
  const rapida = new Map<string, Opcion | null>();
  const ocR: Ocupacion = new Map([...oc].map(([k, v]) => [k, [...v]]));
  let sinSitioRapida = 0;
  for (const r of libres) {
    const op = candidatas(r).find((o) => libre(ocR, o, r.inicio, r.inicio + r.duracion)) ?? null;
    if (op) ocupar(ocR, op, r.inicio, r.inicio + r.duracion, r.id);
    else sinSitioRapida++;
    rapida.set(r.id, op);
  }

  let mejor = rapida;
  let mejorSinSitio = sinSitioRapida;

  // 2) Si alguna no cabe, búsqueda con vuelta atrás para recolocar.
  if (sinSitioRapida > 0) {
    let nodos = 0;
    const actual = new Map<string, Opcion | null>();
    const cand = libres.map(candidatas);
    const dfs = (i: number, sinSitio: number) => {
      if (sinSitio >= mejorSinSitio || nodos > presupuesto) return;
      if (i === libres.length) {
        mejor = new Map(actual);
        mejorSinSitio = sinSitio;
        return;
      }
      const r = libres[i];
      for (const o of cand[i]) {
        if (nodos > presupuesto || mejorSinSitio === 0) return;
        nodos++;
        if (!libre(oc, o, r.inicio, r.inicio + r.duracion)) continue;
        ocupar(oc, o, r.inicio, r.inicio + r.duracion, r.id);
        actual.set(r.id, o);
        dfs(i + 1, sinSitio);
        soltar(oc, o, r.id);
        actual.delete(r.id);
      }
      actual.set(r.id, null);
      dfs(i + 1, sinSitio + 1);
      actual.delete(r.id);
    };
    dfs(0, 0);
  }

  for (const [id, op] of mejor) asignacion.set(id, op);
  const sinSitio = reservas.filter((r) => !asignacion.get(r.id)).map((r) => r.id);
  return { asignacion, sinSitio };
}

/** ¿Cabe una reserva nueva sin dejar a nadie sin sitio? */
export function cabe(existentes: ReservaMotor[], nueva: ReservaMotor, opciones: Opcion[], base?: Resultado): boolean {
  const antes = base ?? asignar(existentes, opciones);
  // Atajo: si queda una opción libre tal como está colocado el día, cabe.
  const oc: Ocupacion = new Map();
  for (const r of existentes) {
    const op = antes.asignacion.get(r.id);
    if (op) ocupar(oc, op, r.inicio, r.inicio + r.duracion, r.id);
  }
  const directa = opciones.some(
    (o) => o.max >= nueva.personas && libre(oc, o, nueva.inicio, nueva.inicio + nueva.duracion),
  );
  if (directa) return true;
  if (!opciones.some((o) => o.max >= nueva.personas)) return false;
  // Si no, prueba a recolocar el día entero con la nueva dentro.
  const despues = asignar([...existentes, nueva], opciones, 4000);
  return despues.sinSitio.length <= antes.sinSitio.length && !despues.sinSitio.includes(nueva.id);
}

/** Horas (de la lista dada) en las que cabe un grupo de `personas`. */
export function horasConMesa(
  existentes: ReservaMotor[],
  horas: string[],
  personas: number,
  opciones: Opcion[],
  duraciones: Duraciones = DURACIONES_POR_DEFECTO,
): string[] {
  const base = asignar(existentes, opciones);
  return horas.filter((h) =>
    cabe(existentes, { id: "__nueva__", inicio: minutos(h), duracion: duracionPorHora(h, duraciones), personas }, opciones, base),
  );
}

export interface DondeSentar {
  opcion: Opcion;
  /** Minuto hasta el que esa mesa está libre (null: el resto del día) */
  libreHasta: number | null;
}

/**
 * Para quien entra sin reserva: las mejores mesas libres ahora para `personas`, con la hora a la
 * que llega la siguiente reserva a esas mesas.
 */
export function dondeSentar(
  existentes: ReservaMotor[],
  ahora: number,
  personas: number,
  duracion: number,
  opciones: Opcion[],
  base?: Resultado,
): DondeSentar[] {
  const res = base ?? asignar(existentes, opciones);
  const oc: Ocupacion = new Map();
  for (const r of existentes) {
    const op = res.asignacion.get(r.id);
    if (op) ocupar(oc, op, r.inicio, r.inicio + r.duracion, r.id);
  }
  const out: DondeSentar[] = [];
  for (const o of opciones) {
    if (o.max < personas) continue;
    if (!libre(oc, o, ahora, ahora + Math.min(duracion, 30))) continue; // al menos media hora
    let hasta: number | null = null;
    for (const mesa of o.mesas) {
      for (const [a] of oc.get(mesa) ?? []) if (a >= ahora && (hasta === null || a < hasta)) hasta = a;
    }
    out.push({ opcion: o, libreHasta: hasta });
  }
  return out
    .sort((a, b) => {
      const da = a.libreHasta === null ? 1e9 : a.libreHasta;
      const db = b.libreHasta === null ? 1e9 : b.libreHasta;
      const llegaA = da - ahora >= duracion ? 0 : 1;
      const llegaB = db - ahora >= duracion ? 0 : 1;
      return llegaA - llegaB || coste(a.opcion, personas) - coste(b.opcion, personas);
    })
    .slice(0, 3);
}
