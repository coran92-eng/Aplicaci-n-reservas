// Motor de reservas de Corte de Manga: coloca cada reserva en una mesa y calcula los huecos.
// Lo usan la reserva online (solo ofrece horas con mesa), el panel (planning del día) y el aviso
// de dónde sentar a quien entra sin reserva. Sin imports: se prueba con node directamente.
//
// La sala (decisiones de Coran, dic 2026):
//   · Planta baja: mesas 1 a 6 de 2, en fila, juntables con la de al lado; al juntarlas admiten
//     cabeceras (2 juntas = 6, 3 = 8…). La fila no se junta con la 7.
//   · Mesa 7, grande: dos grupos en los extremos (máx. 5 cada uno) o un grupo que la ocupa entera
//     (de 6 en adelante; con mesitas auxiliares hasta 18).
//   · Planta de arriba (siempre abierta): 8 y 9 de 6, fijas; 10 a 13 de 2, móviles (en el bar: 27, 26 y 25 a 22),
//     juntables como la fila de abajo (las cuatro con cabeceras = 10).
//   · La terraza queda fuera del motor.
//
// Orden para sentar (Coran, 19/12/2026): los grupos pequeños van a las mesas pequeñas.
//   1. La fila 1–6, juntando mesas si hace falta (un grupo de 4 va a dos mesas juntas).
//   2. La 7, que se guarda para grupos grandes: solo si la fila no tiene sitio a esa hora.
//   3. Arriba, solo si abajo no hay sitio (para no repartir a los camareros entre plantas).
// Los grupos grandes (desde 7 personas; se cambia en Ajustes) van al revés: primero la 7 entera,
// que es su mesa, y solo si está ocupada, a mesas de la fila juntadas (revisión del 22/12/2026).
//
// La distribución no se baraja: cada reserva conserva la mesa que el motor le dio la última vez
// («mesa prevista») y solo cambia cuando hace falta para que quepa otra, o para bajar de planta.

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
  /** Desde cuántas personas un grupo es «grande» y su mesa es la 7 entera (lo pone opcionesSala) */
  mesa7Desde?: number;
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
  /** Mesas que el motor le dio la última vez: las conserva mientras se pueda */
  prevista?: string[] | null;
  /** Ya están sentados: si dos reservas tienen fijada la misma mesa, esta se queda */
  sentada?: boolean;
  /** Ya se han ido: su mesa se sigue dibujando donde estuvo, pero no se la quita a nadie */
  terminada?: boolean;
  /** Ya es su turno: conserva la mesa que tiene pase lo que pase; solo la cambia alguien a mano (mesaQuieta) */
  quieta?: boolean;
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

/**
 * El número que lleva cada mesa en el bar, cuando no es el mismo que su id. Arriba se renumeraron
 * el 25/12/2026 (Coran). El id de dentro NO cambia: está guardado en las reservas (mesas_fijadas y
 * mesas_previstas), y así ninguna reserva se mueve de sitio. En pantalla, siempre `numeroMesa`.
 */
export const NUMERO_MESA: Record<string, string> = { "8": "27", "9": "26", "10": "25", "11": "24", "12": "23", "13": "22" };

/** El número de una mesa tal y como lo ve el equipo: "8" → "27"; "3" → "3"; "7A" → "7A". */
export const numeroMesa = (id: string): string => NUMERO_MESA[id] ?? id;

/** Varias mesas juntas, de menor a mayor: ["10", "11"] → "24+25". */
export const numerosMesas = (ids: string[], entre = "+"): string =>
  ids.map(numeroMesa).sort((a, b) => a.localeCompare(b, "es", { numeric: true })).join(entre);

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

/** Mesas móviles (10–13): sueltas y juntas en cualquier combinación, aunque no sean seguidas. */
function moviles(mesas: string[], zona: Zona): Opcion[] {
  const out: Opcion[] = [];
  for (let bits = 1; bits < 1 << mesas.length; bits++) {
    const m = mesas.filter((_, i) => bits & (1 << i));
    out.push(
      m.length === 1
        ? { id: m[0], mesas: m, max: 2, zona, tipo: "simple" }
        : { id: m.join("+"), mesas: m, max: 2 * m.length + 2, zona, tipo: "unida" },
    );
  }
  return out;
}

/** Desde cuántas personas un grupo va primero a la 7 entera, si en Ajustes no se dice otra cosa. */
export const MESA7_DESDE = 7;

/** Todas las formas de sentar a un grupo que permite la sala ese día. */
export function opcionesSala(arribaAbierta: boolean, cfg: { mesa7Desde?: number } = {}): Opcion[] {
  const ops: Opcion[] = [
    ...fila(FILA_BAJA, "baja"),
    { id: "7A", mesas: ["7A"], max: 5, zona: "baja", tipo: "extremo" },
    { id: "7B", mesas: ["7B"], max: 5, zona: "baja", tipo: "extremo" },
    { id: "7", mesas: ["7A", "7B"], max: 18, zona: "baja", tipo: "entera" },
  ];
  if (arribaAbierta) {
    ops.push({ id: "8", mesas: ["8"], max: 6, zona: "arriba", tipo: "simple" });
    ops.push({ id: "9", mesas: ["9"], max: 6, zona: "arriba", tipo: "simple" });
    ops.push(...moviles(FILA_ARRIBA, "arriba"));
  }
  const d = cfg.mesa7Desde;
  const mesa7Desde = typeof d === "number" && Number.isInteger(d) && d >= 2 && d <= 18 ? d : MESA7_DESDE;
  return ops.map((o) => ({ ...o, mesa7Desde }));
}

/** Nombre corto para el panel: "1+2", "7 (extremo)", "7 entera"… */
export function nombreOpcion(o: Opcion): string {
  if (o.tipo === "manual") return `Mesas ${numerosMesas(o.mesas)} (a mano)`;
  if (o.tipo === "extremo") return `7 · extremo ${o.id === "7A" ? "A" : "B"}`;
  if (o.tipo === "entera") return "7 entera";
  return o.mesas.length > 1 ? `Mesas ${numerosMesas(o.mesas)}` : `Mesa ${numeroMesa(o.id)}`;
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

/** Duración por defecto según la hora. La comida cuenta desde las 12:00 (Coran, 19/12/2026). */
export function duracionPorHora(hora: string, d: Duraciones = DURACIONES_POR_DEFECTO): number {
  const [h, m] = hora.slice(0, 5).split(":").map(Number);
  const min = (h || 0) * 60 + (m || 0);
  if ((h || 0) < 6) return d.noche;
  if (min < 12 * 60) return d.desayuno;
  if (min < 16 * 60 + 30) return d.comida;
  if (min < 19 * 60) return d.tarde;
  return d.cena;
}

function seSolapan(a0: number, a1: number, b0: number, b1: number): boolean {
  return a0 < b1 && b0 < a1;
}

type Coste = (o: Opcion, personas: number) => number;

/** Lo que cuenta en cualquier opción: sillas vacías y mesas que hay que juntar. */
function costeBase(o: Opcion, personas: number): number {
  let c = (o.max - personas) * 2; // sillas vacías
  c += (o.mesas.length - 1) * 3; // juntar mesas cuesta montarlo
  if (o.tipo === "entera") c += 12; // la 7 entera solo si el grupo no cabe en un extremo
  return c;
}

// Escalones del orden para sentar (ver arriba). Cada escalón pesa más que cualquier diferencia
// dentro de otro (como mucho unos 50 puntos), así que el orden no se salta nunca.
const ESCALON_7 = 100;
const ESCALON_ARRIBA = 200;

const esGrande = (o: Opcion, personas: number) => personas >= (o.mesa7Desde ?? MESA7_DESDE);

/**
 * En qué escalón del orden del bar cae una opción para ese grupo: 0, su sitio; 1, el segundo
 * (la 7 para un grupo pequeño, mesas juntadas de la fila para uno grande); 2, arriba.
 */
function escalon(o: Opcion, personas: number): 0 | 1 | 2 {
  if (o.zona === "arriba") return 2;
  const en7 = o.tipo === "extremo" || o.tipo === "entera";
  if (esGrande(o, personas)) return o.tipo === "entera" ? 0 : 1;
  return en7 ? 1 : 0;
}

/** Preferencia del bar, la que se aplica siempre que no deje a nadie sin mesa. Cuanto más bajo, mejor. */
function coste(o: Opcion, personas: number): number {
  const e = escalon(o, personas);
  // Un grupo grande en la 7 entera está en su mesa: no se le cuentan sillas vacías
  if (e === 0 && o.tipo === "entera") return 0;
  return costeBase(o, personas) + (e === 2 ? ESCALON_ARRIBA : e === 1 ? ESCALON_7 : 0);
}

/**
 * Encaje apretado (el criterio de antes del 19/12/2026): los grupos de 3 a 5 van a un extremo de
 * la 7 y dejan las mesas de la fila para las parejas, así caben más reservas. Solo se usa cuando
 * con la preferencia alguien se quedaría sin mesa; después se mejora lo que se pueda (mejorar).
 */
function costeEncaje(o: Opcion, personas: number): number {
  return costeBase(o, personas) + (o.zona === "arriba" ? 40 : 0);
}

type Ocupacion = Map<string, Array<[number, number, string]>>;
type Mapa = Map<string, Opcion | null>;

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

const copiar = (oc: Ocupacion): Ocupacion => new Map([...oc].map(([k, v]) => [k, [...v]]));
const fin = (r: ReservaMotor) => r.inicio + r.duracion;
const porLlegada = (a: ReservaMotor, b: ReservaMotor) => a.inicio - b.inicio || b.personas - a.personas || a.id.localeCompare(b.id);

const TODAS_LAS_MESAS = new Set([...MESAS_BAJA, ...MESAS_ARRIBA]);
const claveMesas = (mesas: string[]) => [...mesas].sort().join("|");

/**
 * La opción que corresponde a unas mesas fijadas a mano. Si esa combinación no es una de las
 * habituales (un grupo grande en varias mesas), se crea a medida: el bar manda.
 */
export function opcionDeMesas(mesas: string[], opciones: Opcion[]): Opcion | null {
  const clave = claveMesas(mesas);
  const habitual = opciones.find((o) => claveMesas(o.mesas) === clave);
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

function candidatas(r: ReservaMotor, opciones: Opcion[], fc: Coste): Opcion[] {
  return opciones
    .filter((o) => o.max >= r.personas)
    .sort((a, b) => fc(a, r.personas) - fc(b, r.personas) || a.id.localeCompare(b.id));
}

const sinMesa = (mapa: Mapa) => [...mapa.values()].filter((o) => !o).length;

/**
 * Colocación del día desde cero, cuando ninguna reserva tiene mesa prevista (la primera vez).
 * Prueba dos colocaciones, la del orden del bar y la del encaje apretado de siempre, mejora cada
 * una moviendo a quien se pueda a una opción preferida que esté libre, y se queda con la que, por
 * este orden: deja a menos gente sin mesa, sube a menos grupos arriba, saca a menos grupos de su
 * sitio y deja menos sillas vacías.
 */
function colocarDesdeCero(libres: ReservaMotor[], oc: Ocupacion, opciones: Opcion[], presupuesto: number): Mapa {
  // 1) Pasada rápida: la mejor opción libre para cada una, según el criterio dado.
  const pasada = (fc: Coste): Mapa => {
    const mapa: Mapa = new Map();
    const ocR = copiar(oc);
    for (const r of libres) {
      const op = candidatas(r, opciones, fc).find((o) => libre(ocR, o, r.inicio, fin(r))) ?? null;
      if (op) ocupar(ocR, op, r.inicio, fin(r), r.id);
      mapa.set(r.id, op);
    }
    return mapa;
  };

  // 2) Mejora: cada una pasa a una opción que el bar prefiera si está libre, sin mover a nadie más
  //    (y quien se había quedado sin mesa entra si ha quedado un hueco).
  const mejorar = (mapa: Mapa): Mapa => {
    const ocM = copiar(oc);
    for (const r of libres) {
      const o = mapa.get(r.id);
      if (o) ocupar(ocM, o, r.inicio, fin(r), r.id);
    }
    for (let vuelta = 0; vuelta < 5; vuelta++) {
      let cambio = false;
      for (const r of libres) {
        const actual = mapa.get(r.id) ?? null;
        const tope = actual ? coste(actual, r.personas) : Infinity;
        if (actual) soltar(ocM, actual, r.id);
        const otra = candidatas(r, opciones, coste).find((o) => coste(o, r.personas) < tope && libre(ocM, o, r.inicio, fin(r)));
        const queda = otra ?? actual;
        if (queda) ocupar(ocM, queda, r.inicio, fin(r), r.id);
        if (otra) {
          mapa.set(r.id, otra);
          cambio = true;
        }
      }
      if (!cambio) break;
    }
    return mapa;
  };

  // Puntuación de una colocación del día; se compara en este orden.
  const puntos = (mapa: Mapa) => {
    let fuera = 0, arriba = 0, segundo = 0, sillas = 0;
    for (const r of libres) {
      const o = mapa.get(r.id);
      if (!o) fuera++;
      else {
        const e = escalon(o, r.personas);
        if (e === 2) arriba++;
        else if (e === 1) segundo++;
        sillas += costeBase(o, r.personas);
      }
    }
    return [fuera, arriba, segundo, sillas];
  };
  const mejorQue = (a: number[], b: number[]) => {
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
    return false;
  };

  // La del orden del bar, mejorada.
  const preferida = mejorar(pasada(coste));

  // La del encaje apretado y, si alguna no cabe, búsqueda con vuelta atrás para recolocar.
  let apretada = pasada(costeEncaje);
  let sinApretada = puntos(apretada)[0];
  if (sinApretada > 0) {
    let nodos = 0;
    const actual: Mapa = new Map();
    const cand = libres.map((r) => candidatas(r, opciones, costeEncaje));
    const dfs = (i: number, sinSitio: number) => {
      if (sinSitio >= sinApretada || nodos > presupuesto) return;
      if (i === libres.length) {
        apretada = new Map(actual);
        sinApretada = sinSitio;
        return;
      }
      const r = libres[i];
      for (const o of cand[i]) {
        if (nodos > presupuesto || sinApretada === 0) return;
        nodos++;
        if (!libre(oc, o, r.inicio, fin(r))) continue;
        ocupar(oc, o, r.inicio, fin(r), r.id);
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
  mejorar(apretada);

  return mejorQue(puntos(apretada), puntos(preferida)) ? apretada : preferida;
}

/**
 * Cuando alguna reserva se queda sin mesa: busca otra colocación en la que quepan más, cambiando
 * de mesa a las menos posibles. Parte de la colocación dada y solo devuelve otra si es mejor.
 */
function reparar(libres: ReservaMotor[], oc: Ocupacion, opciones: Opcion[], base: Mapa, presupuesto: number): Mapa {
  const sinBase = sinMesa(base);
  if (!sinBase) return base;
  // Primero las que no tienen mesa (eligen ellas); después el resto, que conserva la suya si puede
  const orden = [...libres].sort((a, b) => Number(Boolean(base.get(a.id))) - Number(Boolean(base.get(b.id))) || porLlegada(a, b));
  const cand = orden.map((r) => {
    const suya = base.get(r.id) ?? null;
    const resto = candidatas(r, opciones, coste).filter((o) => o !== suya);
    return suya ? [suya, ...resto] : resto;
  });
  let mejor = base, mejorSin = sinBase, mejorMov = 0, nodos = 0;
  const actual: Mapa = new Map();
  const ocR = copiar(oc);
  const peor = (sin: number, mov: number) => sin > mejorSin || (sin === mejorSin && mov >= mejorMov);
  const dfs = (i: number, sin: number, mov: number) => {
    if (nodos > presupuesto || peor(sin, mov)) return;
    if (i === orden.length) {
      mejor = new Map(actual);
      mejorSin = sin;
      mejorMov = mov;
      return;
    }
    const r = orden[i];
    const suya = base.get(r.id) ?? null;
    for (const o of cand[i]) {
      if (nodos > presupuesto) return;
      nodos++;
      if (!libre(ocR, o, r.inicio, fin(r))) continue;
      ocupar(ocR, o, r.inicio, fin(r), r.id);
      actual.set(r.id, o);
      dfs(i + 1, sin, mov + (suya && o !== suya ? 1 : 0));
      soltar(ocR, o, r.id);
      actual.delete(r.id);
    }
    actual.set(r.id, null);
    dfs(i + 1, sin + 1, mov);
    actual.delete(r.id);
  };
  dfs(0, 0, 0);
  return mejor;
}

/**
 * Colocación estable: cada reserva conserva su mesa prevista. Las nuevas entran en la mejor opción
 * que esté libre, sin mover a nadie; solo si alguna no cabe así se recoloca, moviendo a las menos
 * posibles. Al final, quien estaba fuera de su sitio (arriba, o un grupo pequeño en la 7) vuelve a él si
 * ha quedado libre.
 */
function colocarEstable(libres: ReservaMotor[], oc: Ocupacion, opciones: Opcion[], presupuesto: number): Mapa {
  let mapa: Mapa = new Map();
  const ocE = copiar(oc);
  const orden = [...libres].sort(porLlegada);
  const nuevas: ReservaMotor[] = [];
  for (const r of orden) {
    const clave = r.prevista && r.prevista.length ? claveMesas(r.prevista) : null;
    const op = clave ? opciones.find((o) => claveMesas(o.mesas) === clave) : undefined;
    if (op && op.max >= r.personas && libre(ocE, op, r.inicio, fin(r))) {
      ocupar(ocE, op, r.inicio, fin(r), r.id);
      mapa.set(r.id, op);
    } else nuevas.push(r);
  }
  // Un grupo pequeño que estaba en la 7 vuelve a la fila si se ha hecho sitio: la 7 queda para uno grande.
  // Va antes de colocar las nuevas, que pueden ser justo ese grupo.
  aSuSitio(orden, mapa, ocE, opciones, (o) => o.zona === "baja");
  for (const r of nuevas) {
    const op = candidatas(r, opciones, coste).find((o) => libre(ocE, o, r.inicio, fin(r))) ?? null;
    if (op) ocupar(ocE, op, r.inicio, fin(r), r.id);
    mapa.set(r.id, op);
  }
  if (sinMesa(mapa) > 0) mapa = reparar(libres, oc, opciones, mapa, presupuesto);
  if (sinMesa(mapa) > 0) {
    // Último recurso: colocar el día desde cero, como si nadie tuviera mesa prevista
    const cero = colocarDesdeCero(orden, oc, opciones, presupuesto);
    if (sinMesa(cero) < sinMesa(mapa)) mapa = cero;
  }

  // Bajar de planta («arriba solo si abajo no hay sitio») y de la 7 a la fila: los únicos cambios sin necesidad.
  const ocB = copiar(oc);
  for (const r of orden) {
    const o = mapa.get(r.id);
    if (o) ocupar(ocB, o, r.inicio, fin(r), r.id);
  }
  aSuSitio(orden, mapa, ocB, opciones, () => true);
  return mapa;
}

/** Pasa cada reserva a un escalón mejor del orden del bar (de arriba abajo, de la 7 a la fila) si hay mesa libre en él. */
function aSuSitio(orden: ReservaMotor[], mapa: Mapa, oc: Ocupacion, opciones: Opcion[], cuales: (o: Opcion) => boolean) {
  for (const r of orden) {
    const o = mapa.get(r.id);
    if (!o || !cuales(o)) continue;
    const ahora = escalon(o, r.personas);
    if (!ahora) continue;
    const mejor = candidatas(r, opciones, coste).find((x) => escalon(x, r.personas) < ahora && libre(oc, x, r.inicio, fin(r)));
    if (!mejor) continue;
    soltar(oc, o, r.id);
    ocupar(oc, mejor, r.inicio, fin(r), r.id);
    mapa.set(r.id, mejor);
  }
}

/**
 * Mesas fijas durante el turno (Coran, 25/12/2026: «que durante el turno no cambien las mesas»).
 * Desde la hora `desde`, las reservas de antes de `hasta` se quedan en la mesa que tienen.
 */
export const TURNOS_FIJOS = [
  { desde: 8 * 60, hasta: 12 * 60 }, // desayunos
  { desde: 11 * 60, hasta: 18 * 60 }, // mediodía y tarde
  { desde: 18 * 60, hasta: 30 * 60 }, // noche
];
/** Y siempre, desde una hora antes de que llegue cada una (en Nochebuena la cena empieza a las 18:00). */
export const QUIETA_ANTES_MIN = 60;

/** ¿Tiene que quedarse en su mesa una reserva de las `inicio`? `ahora`: null si no es hoy. */
export function mesaQuieta(inicio: number, ahora: number | null): boolean {
  if (ahora === null) return false;
  return inicio - ahora <= QUIETA_ANTES_MIN || TURNOS_FIJOS.some((t) => ahora >= t.desde && inicio < t.hasta);
}

/** Mesas que no se tocan: las puestas a mano y, si ya están sentados, las que tienen. */
function mesasPuestas(r: ReservaMotor): string[] | null {
  if (r.fijada?.length) return r.fijada;
  return r.sentada && r.prevista?.length ? r.prevista : null;
}

/**
 * Coloca todas las reservas. Primero las fijadas a mano y la gente ya sentada (si dos piden la misma
 * mesa a la vez, se la queda la que ya está sentada). Después el resto: si tienen mesa prevista, la conservan y solo
 * se recoloca lo imprescindible (colocarEstable); si ninguna la tiene, el día se coloca desde cero
 * (colocarDesdeCero) y, si aun así alguien se queda sin mesa, se busca otra colocación (reparar).
 *
 * Las quietas (ya es su turno) no se mueven ni aunque en su mesa siga sentada otra gente: salen las
 * dos en la misma mesa y la pantalla avisa (mesasPilladas en sala.ts). Solo cede su sitio una quieta
 * si alguien ha puesto a mano a otra reserva en su mesa.
 */
export function asignar(reservas: ReservaMotor[], opciones: Opcion[], presupuesto = 6000): Resultado {
  const oc: Ocupacion = new Map();
  const asignacion: Mapa = new Map();
  const libres: ReservaMotor[] = [];

  // Las que ya se han ido no ocupan nada: solo se recuerda en qué mesa estuvieron
  for (const r of reservas) {
    if (!r.terminada) continue;
    const mesas = mesasPuestas(r) ?? r.prevista;
    asignacion.set(r.id, mesas?.length ? opcionDeMesas(mesas, opciones) : null);
  }
  const vivas = reservas.filter((r) => !r.terminada);

  // Por este orden: los sentados, las puestas a mano y las quietas en la mesa que ya tenían
  const suyas = (r: ReservaMotor) => mesasPuestas(r) ?? (r.quieta && r.prevista?.length ? r.prevista : null);
  const rango = (r: ReservaMotor) => (r.sentada ? 0 : r.fijada?.length ? 1 : 2);
  const conSitio = vivas.filter(suyas).sort((a, b) => rango(a) - rango(b));
  const ocEsperan: Ocupacion = new Map(); // las mismas mesas, sin contar a los que ya están sentados
  for (const r of conSitio) {
    const op = opcionDeMesas(suyas(r)!, opciones);
    const espera = r.quieta && !r.sentada;
    const sirve = op && (rango(r) < 2 || op.max >= r.personas); // si ahora son más, hay que buscarles otra
    if (op && sirve && libre(espera ? ocEsperan : oc, op, r.inicio, fin(r))) {
      ocupar(oc, op, r.inicio, fin(r), r.id);
      if (!r.sentada) ocupar(ocEsperan, op, r.inicio, fin(r), r.id);
      asignacion.set(r.id, op);
    } else libres.push(r);
  }
  for (const r of vivas) if (!suyas(r)) libres.push(r);
  libres.sort(porLlegada);

  const hayPrevistas = libres.some((r) => r.prevista && r.prevista.length);
  let mapa: Mapa;
  if (hayPrevistas) mapa = colocarEstable(libres, oc, opciones, presupuesto);
  else {
    mapa = colocarDesdeCero(libres, oc, opciones, presupuesto);
    if (sinMesa(mapa) > 0) mapa = reparar(libres, oc, opciones, mapa, presupuesto);
  }

  for (const [id, op] of mapa) asignacion.set(id, op);
  const sinSitio = vivas.filter((r) => !asignacion.get(r.id)).map((r) => r.id);
  return { asignacion, sinSitio };
}

/**
 * ¿Cabe una reserva nueva sin dejar a nadie sin sitio? Se contesta colocando el día con ella
 * dentro, igual que lo hará el planning: lo que aquí se acepta, allí tiene mesa.
 */
export function cabe(existentes: ReservaMotor[], nueva: ReservaMotor, opciones: Opcion[], base?: Resultado): boolean {
  if (!opciones.some((o) => o.max >= nueva.personas)) return false;
  const antes = base ?? asignar(existentes, opciones);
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
    if (op && !r.terminada) ocupar(oc, op, r.inicio, r.inicio + r.duracion, r.id);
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

/** Mesas previstas que hay que guardar: las que coloca el motor (no las puestas a mano) y han cambiado. */
export function previstasQueCambian(
  reservas: ReservaMotor[],
  asignacion: Map<string, Opcion | null>,
): { id: string; mesas: string[] | null }[] {
  const out: { id: string; mesas: string[] | null }[] = [];
  for (const r of reservas) {
    if (r.fijada && r.fijada.length) continue;
    const mesas = asignacion.get(r.id)?.mesas ?? null;
    if (claveMesas(mesas ?? []) !== claveMesas(r.prevista ?? [])) out.push({ id: r.id, mesas });
  }
  return out;
}

/**
 * Mesas que se pueden proponer para un grupo grande (las pone el bar, esto solo sugiere): primero
 * la 7 entera y después la fila junta, siempre que nadie más se quede sin mesa. null = a mano.
 */
export function sugerenciaGrande(existentes: ReservaMotor[], grupo: ReservaMotor, opciones: Opcion[]): Opcion | null {
  const sinAntes = asignar(existentes, opciones).sinSitio.length;
  for (const o of candidatas(grupo, opciones, coste)) {
    const res = asignar([...existentes, { ...grupo, fijada: o.mesas }], opciones, 4000);
    const suya = res.asignacion.get(grupo.id);
    // Durante el turno no se propone nada que saque de su mesa a una reserva quieta
    const mueve = existentes.some((r) => r.quieta && !r.terminada && r.prevista?.length && claveMesas(res.asignacion.get(r.id)?.mesas ?? []) !== claveMesas(mesasPuestas(r) ?? r.prevista));
    if (!mueve && res.sinSitio.length <= sinAntes && suya && claveMesas(suya.mesas) === claveMesas(o.mesas)) return o;
  }
  return null;
}
