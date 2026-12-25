/**
 * Ayudas para la sala (planning, vista Ahora, plano y hoja de servicio).
 * Funciones puras: se usan en el navegador y se prueban sin servidor.
 */
import { numerosMesas } from "./motor";

/** «Intolerància» → «intolerancia»: sin acentos y en minúsculas, para buscar palabras. */
export function sinAcentos(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Las notas del bar pueden llevar avisos del sistema ([EMAIL_PENDIENTE]…): no son de la reserva. */
export function sinAvisosSistema(t: string | null | undefined): string | null {
  return (t ?? "").split("\n").filter((l) => !/^\[EMAIL_[A-Z]+\]/.test(l.trim())).join(" ").trim() || null;
}

/** Las notas del bar para editarlas: sin los avisos del sistema, línea a línea. */
export function notasEditables(t: string | null | undefined): string {
  return (t ?? "").split("\n").filter((l) => !/^\[EMAIL_[A-Z]+\]/.test(l.trim())).join("\n").trim();
}

// Frases que mencionan alergias para decir que no hay o que faltan: no son un aviso.
const NEGACIONES = [
  /\b(sin|ninguna?|no hay|no tiene[n]?|no)\s+(\w+\s+){0,2}alergi\w*/g,
  /\bfalta\w*\s+(\w+\s+){0,4}alergi\w*/g,
  /\bsi hay (alguna )?alergi\w*/g,
  /\bno (food )?allerg\w*/g,
  /\bnone\b/g,
];

const RE_ALERGIA =
  /alerg|allerg|intoleran|celiac|celiaqu|sin gluten|gluten|lactos|lacteo|dairy|frutos? secos?|\bnuts?\b|\bnuez|nueces|cacahuet|peanut|anacard|cashew|pistach|marisco|shellfish|crustace|molusco|\bhuevos?\b|\beggs?\b|sesamo|sesame|\bsoja\b|\bsoy\b|mostaza|mustard|\bapio\b|celery|pescado|\bfish\b|altramu|lupin|sulfit/;
const RE_VEG = /vegetari|vegan|veggie|sin carne|no come carne|no comen carne/;
const RE_CELEBRA =
  /cumple|aniversari|anniversar|birthday|\bb-?day\b|honeymoon|luna de miel|celebra|pedida|propos|despedida|bachelor|jubilaci|graduaci/;

export interface AvisosReserva {
  /** Trozo de la nota que habla de la alergia o intolerancia (para enseñarlo entero en la hoja) */
  alergia: string | null;
  vegetariano: boolean;
  celebracion: boolean;
}

/** Lee las notas y el menú de una reserva y saca los avisos que importan en sala y en cocina. */
export function avisosDe(textos: (string | null | undefined)[]): AvisosReserva {
  const original = textos.filter(Boolean).join(" · ");
  let t = sinAcentos(original);
  for (const re of NEGACIONES) t = t.replace(re, " ");
  const m = t.match(RE_ALERGIA);
  let alergia: string | null = null;
  if (m && m.index !== undefined) {
    const ini = Math.max(0, m.index - 20);
    alergia = original.slice(ini, ini + 60).trim();
    if (ini > 0) alergia = "…" + alergia;
    if (ini + 60 < original.length) alergia += "…";
  }
  return { alergia, vegetariano: RE_VEG.test(t), celebracion: RE_CELEBRA.test(t) };
}

// Prefijos de país más habituales entre los clientes (los largos primero)
const PREFIJOS: [string, string][] = [
  ["351", "PT"], ["353", "IE"], ["352", "LU"], ["358", "FI"], ["420", "CZ"], ["380", "UA"], ["372", "EE"],
  ["370", "LT"], ["371", "LV"], ["386", "SI"], ["385", "HR"], ["381", "RS"], ["359", "BG"], ["356", "MT"],
  ["357", "CY"], ["354", "IS"], ["972", "IL"], ["971", "AE"], ["966", "SA"], ["974", "QA"], ["852", "HK"],
  ["886", "TW"], ["212", "MA"], ["213", "DZ"], ["216", "TN"], ["234", "NG"], ["254", "KE"], ["376", "AD"],
  ["33", "FR"], ["44", "UK"], ["49", "DE"], ["39", "IT"], ["31", "NL"], ["32", "BE"], ["41", "CH"], ["43", "AT"],
  ["45", "DK"], ["46", "SE"], ["47", "NO"], ["48", "PL"], ["30", "GR"], ["36", "HU"], ["40", "RO"], ["90", "TR"],
  ["82", "KR"], ["81", "JP"], ["86", "CN"], ["91", "IN"], ["61", "AU"], ["64", "NZ"], ["55", "BR"], ["52", "MX"],
  ["54", "AR"], ["56", "CL"], ["57", "CO"], ["51", "PE"], ["58", "VE"], ["27", "ZA"], ["20", "EG"], ["65", "SG"],
  ["60", "MY"], ["66", "TH"], ["62", "ID"], ["63", "PH"], ["84", "VN"], ["7", "RU"], ["1", "US/CA"],
];

/**
 * País del cliente para saludarle bien: por el prefijo del teléfono; si no hay, por el idioma
 * en que reservó en la web. Los de España no llevan nada.
 */
export function paisDe(telefono: string | null | undefined, idioma?: string | null): string | null {
  const limpio = (telefono ?? "").replace(/[\s().-]/g, "");
  let digitos: string | null = null;
  if (limpio.startsWith("+")) digitos = limpio.slice(1);
  else if (limpio.startsWith("00")) digitos = limpio.slice(2);
  if (digitos && /^\d{6,}$/.test(digitos)) {
    if (digitos.startsWith("34")) return null;
    for (const [p, pais] of PREFIJOS) if (digitos.startsWith(p)) return pais;
    return "+" + digitos.slice(0, 3);
  }
  if (idioma === "en") return "EN";
  if (idioma === "ca") return "CA";
  return null;
}

/** 19.2 → «19,20»; 24 → «24» */
export function eur(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
}

/** Menú corto para la barra: «Menú Navidad con bebida» → «Navidad con bebida» */
export function menuCorto(menu: string): string {
  const m = menu.replace(/^men[uú]\s+/i, "").trim();
  return m.length > 24 ? m.slice(0, 23) + "…" : m;
}

/** Minutos de retraso de una reserva que no ha llegado (0 si aún no toca o ya está en mesa). */
export function minutosTarde(estado: string, inicio: number, ahoraMin: number | null): number {
  if (ahoraMin === null || estado === "llegado") return 0;
  const tarde = ahoraMin - inicio;
  return tarde >= 15 ? tarde : 0;
}

/** «Ya ha pagado la señal»: lo que hay que restar al cobrar. */
export function senalADescontar(pago: string | null, senal: number | null): number | null {
  return pago === "pagado" && senal !== null && senal > 0 ? senal : null;
}

/** «1 h 10 min», «45 min» */
export function duracionTexto(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Una mesa con gente sentada que ya ha cumplido su tiempo sigue ocupada este rato más, y así mientras nadie toque «Se han ido». */
export const MARGEN_SIGUEN_MIN = 15;
/** Pasado este tiempo de su hora de salida, se da por hecho que se fueron y nadie lo apuntó: la mesa se libera sola. */
export const MAX_PASADO_MIN = 180;
/** Hasta cuánto antes de su hora puede sentarse un grupo. Más que eso es un «Ha llegado» tocado por error. */
export const MAX_ANTES_MIN = 120;

/**
 * Cuánto ocupa de verdad una reserva ahora mismo. Quien está sentado ocupa su mesa desde que
 * llega (aunque sea antes de su hora) hasta que alguien toque «Se han ido»: si se pasa de su
 * tiempo, la mesa no sale libre ni se vende en la web.
 * `terminada` = ya se tocó «Se han ido». `ahoraMin` = minuto del servicio (null si el día no es hoy).
 * Devuelve el tramo que cuenta para el planning y cuántos minutos se pasa de su hora (`sobre`).
 */
export function ocupacionReal(
  r: { estado: string; inicio: number; duracion: number; terminada: boolean },
  ahoraMin: number | null,
): { inicio: number; duracion: number; sobre: number } {
  const previsto = { inicio: r.inicio, duracion: r.duracion, sobre: 0 };
  if (ahoraMin === null || r.estado !== "llegado" || r.terminada) return previsto;
  const antes = r.inicio - ahoraMin;
  if (antes > 0) return antes > MAX_ANTES_MIN ? previsto : { inicio: ahoraMin, duracion: r.duracion + antes, sobre: 0 };
  const sobre = ahoraMin - (r.inicio + r.duracion);
  if (sobre < 0 || sobre > MAX_PASADO_MIN) return previsto;
  return { inicio: r.inicio, duracion: ahoraMin + MARGEN_SIGUEN_MIN - r.inicio, sobre };
}

/** ¿Casa la búsqueda con el nombre o el teléfono? Sin acentos, en cualquier orden y con al menos dos letras. */
export function coincideBusqueda(q: string, nombre: string, telefono: string | null | undefined): boolean {
  const texto = sinAcentos(q).trim();
  if (texto.length < 2) return false;
  const cifras = texto.replace(/[\s().+-]/g, "");
  if (/^\d{3,}$/.test(cifras)) return (telefono ?? "").replace(/\D/g, "").includes(cifras);
  const n = sinAcentos(nombre);
  return texto.split(/\s+/).every((trozo) => n.includes(trozo));
}

/** «Núria Puig Mas» → nombre «Núria», apellido «Puig Mas» (las reservas de la web los guardan aparte). */
export function partirNombre(completo: string): { nombre: string; apellido: string } {
  const [nombre = "", ...resto] = completo.trim().split(/\s+/);
  return { nombre, apellido: resto.join(" ") };
}

/** Si al cliente no le ha llegado el email de confirmación (falló el envío o rebotó). */
export function emailPendiente(notasInternas: string | null | undefined): boolean {
  return /^\[EMAIL_(PENDIENTE|BOUNCE)\]/m.test(notasInternas ?? "");
}

// ── Planning del iPad de la barra ────────────────────────────────────────────
// Tipos mínimos (estructurales) para no depender de los componentes: valen las reservas del planning.

type Tramo = { estado: string; inicio: number; duracion: number; finPrevisto: number; sobre: number; terminada: boolean };
type ConMesa = { id: string; nombre: string; personas: number; estado: string; hora: string; inicio: number; duracion: number; terminada?: boolean; opcion: { mesas: string[] } | null };

/**
 * Entre refresco y refresco (o sin conexión) el tiempo sigue pasando: quien está sentado y se
 * pasa de su hora sigue ocupando la mesa, igual que lo calcula el servidor (ver ocupacionReal).
 */
export function ponerAlDia<T extends Tramo>(r: T, ahoraMin: number | null): T {
  if (ahoraMin === null || r.estado !== "llegado" || r.terminada) return r;
  const sobre = ahoraMin - r.finPrevisto;
  if (sobre < 0) return r.sobre ? { ...r, sobre: 0 } : r;
  if (sobre > MAX_PASADO_MIN) return r;
  return { ...r, sobre, duracion: ahoraMin + MARGEN_SIGUEN_MIN - r.inicio };
}

/** Hora de salida que se enseña: la prevista si ya se están pasando. */
export function horaSalida(r: { inicio: number; duracion: number; finPrevisto: number; sobre: number }): number {
  return r.sobre > 0 ? r.finPrevisto : r.inicio + r.duracion;
}

export interface AvisoTurno {
  /** La reserva que viene */
  id: string;
  mesa: string;
  nombre: string;
  personas: number;
  hora: string;
}

/** La siguiente reserva sin llegar, de aquí a `ventana` minutos (o ya tarde), en alguna mesa de los que están sentados. */
export function siguienteLlegada(ocupada: ConMesa, reservas: ConMesa[], ahoraMin: number, ventana = 30): AvisoTurno | null {
  const mesas = ocupada.opcion?.mesas ?? [];
  const esperan = reservas
    .filter(
      (r) =>
        r.id !== ocupada.id &&
        (r.estado === "confirmada" || r.estado === "pendiente_aprobacion") &&
        r.inicio <= ahoraMin + ventana &&
        r.inicio + r.duracion > ahoraMin &&
        r.opcion?.mesas.some((m) => mesas.includes(m)),
    )
    .sort((a, b) => a.inicio - b.inicio);
  const r = esperan[0];
  if (!r) return null;
  return { id: r.id, mesa: r.opcion!.mesas.find((m) => mesas.includes(m))!, nombre: r.nombre, personas: r.personas, hora: r.hora };
}

// ── Cola sin conexión ──

export type AccionCola = "llegado" | "no_show" | "se_han_ido";
export interface EnCola {
  id: string;
  tipo: "app" | "externa";
  accion: AccionCola;
  /** Para decir de quién era si no se puede guardar */
  nombre: string;
  mesas?: string[];
  /** Vinieron y ya no están (al cerrar el servicio): cuentan como visita sin ocupar la mesa */
  seFueron?: boolean;
  /** El servidor dice que en esa mesa sigue sentada otra gente: espera a que alguien decida */
  ocupante?: Ocupante;
  /** Veces que el servidor ha contestado con un error que no se conoce */
  intentos?: number;
}

export interface Ocupante {
  id: string;
  tipo: "app" | "externa";
  nombre: string;
  mesas: string[];
}

/** El primero que se puede enviar: lo de una reserva parada espera, lo demás sigue. */
export function siguienteEnCola(cola: EnCola[]): EnCola | undefined {
  const paradas = new Set(cola.filter((x) => x.ocupante).map((x) => x.id));
  return cola.find((x) => !paradas.has(x.id));
}

/** Añade un toque a la cola, en orden. El mismo toque no se repite, y «No vino» y «Ha llegado» se sustituyen. */
export function encolar(cola: EnCola[], nuevo: EnCola): EnCola[] {
  const contraria: Partial<Record<AccionCola, AccionCola>> = { llegado: "no_show", no_show: "llegado" };
  const sin = cola.filter((x) => !(x.id === nuevo.id && x.accion === contraria[nuevo.accion]));
  const i = sin.findIndex((x) => x.id === nuevo.id && x.accion === nuevo.accion);
  if (i < 0) return [...sin, nuevo];
  return sin.map((x, j) => (j === i ? nuevo : x));
}

/** Cómo se ve el día con lo que aún no se ha podido enviar: cada reserva tocada lleva `pendiente`. */
export function aplicarCola<T extends Tramo & { id: string; fijada?: boolean; opcion: { id: string; nombre: string; mesas: string[] } | null }>(
  reservas: T[],
  cola: EnCola[],
  opciones: { id: string; nombre: string; mesas: string[] }[],
  ahoraMin: number | null = null,
): (T & { pendiente?: AccionCola })[] {
  if (!cola.length) return reservas;
  const paradas = new Set(cola.filter((x) => x.ocupante).map((x) => x.id));
  return reservas.map((original) => {
    let r: T & { pendiente?: AccionCola } = original;
    for (const x of cola) {
      if (x.id !== original.id || paradas.has(x.id)) continue;
      if (x.accion === "llegado" && x.seFueron) {
        r = { ...r, estado: "llegado", terminada: true, sobre: 0, pendiente: x.accion };
      } else if (x.accion === "llegado") {
        const real = ocupacionReal({ estado: "llegado", inicio: r.inicio, duracion: r.duracion, terminada: false }, ahoraMin);
        const opcion = x.mesas
          ? (opciones.find((o) => o.mesas.length === x.mesas!.length && o.mesas.every((m) => x.mesas!.includes(m))) ?? {
              id: x.mesas.join("+"),
              nombre: `${x.mesas.length > 1 ? "Mesas" : "Mesa"} ${numerosMesas(x.mesas)}`,
              mesas: x.mesas,
            })
          : r.opcion;
        r = { ...r, estado: "llegado", inicio: real.inicio, duracion: real.duracion, opcion, pendiente: x.accion };
      } else if (x.accion === "se_han_ido") {
        r = { ...r, terminada: true, sobre: 0, pendiente: x.accion };
      } else {
        r = { ...r, pendiente: x.accion };
      }
    }
    return r;
  });
}

/** Qué hacer con un toque de la cola según lo que conteste el servidor (null = no ha contestado). */
export function trasEnviar(res: { ok: boolean; error?: string } | null, intentos = 0): "hecho" | "descartar" | "esperar" | "rendirse" {
  if (!res) return "esperar";
  if (res.ok) return "hecho";
  // Lo que no va a cambiar por mucho que se reintente
  if (["estado_cambiado", "no_es_hoy", "aun_no_ha_empezado", "no_existe", "datos", "mesa_desconocida", "por_aprobar", "aun_no_es_hoy"].includes(res.error ?? "")) return "descartar";
  // Cualquier otro error contestado: a la tercera se deja, que si no bloquea todo lo que va detrás
  return intentos + 1 >= 3 ? "rendirse" : "esperar";
}

// ── Ficha, cierre del servicio y avisos ──

/** «3ª visita · la última vez: alergia a los frutos secos · …» (null si no hay nada que contar). */
export function textoFicha(f: { visitas: number; noShows: number; notas: string | null; ultimaNota: string | null } | null | undefined): string | null {
  if (!f) return null;
  const partes = [
    f.visitas > 0 ? `${f.visitas + 1}ª visita` : null,
    f.ultimaNota ? `la última vez: ${f.ultimaNota}` : null,
    f.notas,
    f.noShows > 0 ? `no vino ${f.noShows} ${f.noShows === 1 ? "vez" : "veces"}` : null,
  ].filter(Boolean);
  return partes.length ? partes.join(" · ") : null;
}

/** Confirmadas cuya hora ya pasó y nadie marcó. `ahoraMin`: Infinity si el día ya pasó, null si aún no ha empezado. */
export function sinMarcar<T extends { estado: string; fuente: string; inicio: number }>(reservas: T[], ahoraMin: number | null): T[] {
  if (ahoraMin === null) return [];
  return reservas.filter((r) => r.estado === "confirmada" && r.fuente !== "walkin" && r.inicio <= ahoraMin).sort((a, b) => a.inicio - b.inicio);
}

export function resumenDia(enPie: { fuente: string; personas: number }[], cerradas: { estado: string }[]) {
  const conReserva = enPie.filter((r) => r.fuente !== "walkin");
  const puerta = enPie.filter((r) => r.fuente === "walkin");
  const personas = (l: { personas: number }[]) => l.reduce((s, r) => s + r.personas, 0);
  return {
    reservas: conReserva.length,
    personas: personas(conReserva),
    sinReserva: puerta.length,
    personasSinReserva: personas(puerta),
    noVinieron: cerradas.filter((r) => r.estado === "no_show").length,
    canceladas: cerradas.filter((r) => r.estado === "cancelada").length,
  };
}

/**
 * Mesas (o juntas) donde se puede sentar ya a esta reserva: sin nadie ahora mismo. `llega` = hora de
 * quien la tiene reservada antes de que acaben (null si no espera a nadie); esas van al final. A
 * igualdad, primero las de abajo.
 */
export function mesasLibresAhora<O extends { id: string; mesas: string[]; max: number; zona?: string }>(
  opciones: O[],
  reservas: ConMesa[],
  ahoraMin: number,
  quien: { id: string; personas: number; duracion: number },
): (O & { llega: string | null })[] {
  return opciones
    .filter((o) => o.max >= quien.personas)
    .flatMap((o) => {
      const suyas = reservas.filter((r) => r.id !== quien.id && !r.terminada && r.opcion?.mesas.some((m) => o.mesas.includes(m)));
      if (suyas.some((r) => r.inicio <= ahoraMin && ahoraMin < r.inicio + r.duracion)) return [];
      const prox = suyas.filter((r) => r.inicio > ahoraMin && r.inicio < ahoraMin + quien.duracion).sort((a, b) => a.inicio - b.inicio)[0];
      return [{ ...o, llega: prox?.hora ?? null }];
    })
    .sort((a, b) => Number(!!a.llega) - Number(!!b.llega) || Number(a.zona === "arriba") - Number(b.zona === "arriba") || a.max - b.max || a.mesas.length - b.mesas.length);
}

/** Reservas apuntadas después de la última vista. Las de la puerta (sin reserva) no cuentan. */
export function reservasNuevas<T extends { creada: string | null; fuente: string }>(reservas: T[], marca: string): T[] {
  const desde = Date.parse(marca);
  return reservas.filter((r) => r.fuente !== "walkin" && r.creada !== null && Date.parse(r.creada) > desde);
}

/** Si la pantalla se quedó en «hoy» y ha cambiado el día de servicio, el día al que hay que pasar. */
export function diaAlQueSaltar(hoyAlMontar: string, hoyAhora: string, fechaVista: string): string | null {
  return hoyAhora !== hoyAlMontar && fechaVista === hoyAlMontar ? hoyAhora : null;
}

// ── Mover reservas arrastrándolas ──

/** Qué pasa si se suelta una reserva en una mesa del planning. */
export type Destino<R> =
  | { tipo: "igual" }
  /** Se queda en esas mesas (si no caben en una, se le junta la de al lado) */
  | { tipo: "libre"; mesas: string[]; nombre: string }
  /** Hay otra reserva a esa hora: se pueden cambiar una por otra */
  | { tipo: "cambio"; mesas: string[]; nombre: string; con: R; suyas: string[]; suyo: string }
  /** Ahí siguen sentados */
  | { tipo: "sentados"; nombre: string; con: R }
  /** Ocupada, y no se pueden cambiar una por otra */
  | { tipo: "ocupada"; nombre: string; quienes: R[] }
  | { tipo: "no_caben" };

type EnHora = { inicio: number; duracion: number };
const mismas = (a: string[], b: string[]) => a.length === b.length && a.every((m) => b.includes(m));
const coinciden = (a: EnHora, b: EnHora) => a.inicio < b.inicio + b.duracion && b.inicio < a.inicio + a.duracion;

export function destinoAlSoltar<R extends ConMesa>(
  r: R,
  mesa: string,
  reservas: R[],
  opciones: { mesas: string[]; nombre: string; max: number }[],
  orden: string[],
): Destino<R> {
  if (r.opcion?.mesas.includes(mesa)) return { tipo: "igual" };
  const quienes = (mesas: string[], x: R, menos: string[] = []) =>
    reservas.filter((o) => o.id !== x.id && !menos.includes(o.id) && !o.terminada && o.opcion?.mesas.some((m) => mesas.includes(m)) && coinciden(o, x));
  // Las menos mesas posibles, seguidas y, si hay que juntar, hacia abajo desde donde se suelta
  const saltos = (mesas: string[]) => {
    const i = mesas.map((m) => orden.indexOf(m));
    return Math.max(...i) - Math.min(...i) + 1 - mesas.length;
  };
  const caben = opciones.filter((o) => o.mesas.includes(mesa) && o.max >= r.personas);
  if (!caben.length) return { tipo: "no_caben" };
  const n = Math.min(...caben.map((o) => o.mesas.length));
  const cand = caben
    .filter((o) => o.mesas.length === n)
    .sort((a, b) => saltos(a.mesas) - saltos(b.mesas) || Number(a.mesas[0] !== mesa) - Number(b.mesas[0] !== mesa) || a.max - b.max);
  const libre = cand.find((o) => saltos(o.mesas) === 0 && !quienes(o.mesas, r).length) ?? cand.find((o) => !quienes(o.mesas, r).length);
  if (libre) return { tipo: "libre", mesas: libre.mesas, nombre: libre.nombre };

  const o = cand[0];
  const ahi = quienes(o.mesas, r);
  const sentados = ahi.find((x) => x.estado === "llegado");
  if (sentados) return { tipo: "sentados", nombre: o.nombre, con: sentados };
  if (ahi.length === 1 && r.opcion) {
    const con = ahi[0];
    // La otra pasa a las mesas que deja esta (si comparten alguna, a las que quedan)
    const quedan = r.opcion.mesas.filter((m) => !o.mesas.includes(m));
    const mias = opciones.find((x) => mismas(x.mesas, quedan));
    if (mias && mias.max >= con.personas && !quienes(mias.mesas, con, [r.id]).length) {
      return { tipo: "cambio", mesas: o.mesas, nombre: o.nombre, con, suyas: mias.mesas, suyo: mias.nombre };
    }
  }
  return { tipo: "ocupada", nombre: o.nombre, quienes: ahi };
}

/** Reservas que llegan en menos de `ventana` minutos y en su mesa sigue sentada otra gente. */
export function mesasPilladas<R extends ConMesa>(reservas: R[], ahoraMin: number, ventana = 30): { espera: R; sentados: R; mesa: string }[] {
  const out: { espera: R; sentados: R; mesa: string }[] = [];
  for (const espera of reservas) {
    if (espera.estado === "llegado" || !espera.opcion) continue;
    if (espera.inicio > ahoraMin + ventana || espera.inicio + espera.duracion <= ahoraMin) continue;
    for (const s of reservas) {
      if (s.estado !== "llegado" || s.terminada || !s.opcion || s.inicio > ahoraMin || !coinciden(s, espera)) continue;
      const mesa = espera.opcion.mesas.find((m) => s.opcion!.mesas.includes(m));
      if (mesa) {
        out.push({ espera, sentados: s, mesa });
        break;
      }
    }
  }
  return out.sort((a, b) => a.espera.inicio - b.espera.inicio);
}

// ── Estirar reservas y crear en un hueco ──

export type Trozo = { mesas: string[]; inicio: number; duracion: number };

/** Las reservas que ya están en alguna de esas mesas a esa hora (las que se han ido no cuentan). */
export function quienesHay<R extends ConMesa>(t: Trozo, reservas: R[], menosId?: string): R[] {
  return reservas.filter((x) => x.id !== menosId && !x.terminada && x.opcion?.mesas.some((m) => t.mesas.includes(m)) && coinciden(t, x)).sort((a, b) => a.inicio - b.inicio);
}

/**
 * Mesas seguidas desde `fija` hasta `hasta` (posiciones en el planning). Si esa combinación no existe
 * (la 27 y la 26 no se juntan, ni la 6 con la 7), se queda en la última que sí.
 */
export function estirarMesas(fija: number, hasta: number, orden: string[], opciones: { mesas: string[] }[]): string[] {
  const paso = hasta >= fija ? 1 : -1;
  for (let i = hasta; i !== fija; i -= paso) {
    const mesas = orden.slice(Math.min(fija, i), Math.max(fija, i) + 1);
    if (opciones.some((o) => mismas(o.mesas, mesas))) return mesas;
  }
  return [orden[fija]];
}

/** Minuto del planning, al cuarto de hora más cercano (o al de antes, para la hora de llegada). */
export const alCuarto = (min: number, modo: "cerca" | "antes" = "cerca") => (modo === "cerca" ? Math.round(min / 15) : Math.floor(min / 15)) * 15;
