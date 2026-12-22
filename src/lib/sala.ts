/**
 * Ayudas para la sala (planning, vista Ahora, plano y hoja de servicio).
 * Funciones puras: se usan en el navegador y se prueban sin servidor.
 */

/** «Intolerància» → «intolerancia»: sin acentos y en minúsculas, para buscar palabras. */
export function sinAcentos(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/** Las notas del bar pueden llevar avisos del sistema ([EMAIL_PENDIENTE]…): no son de la reserva. */
export function sinAvisosSistema(t: string | null | undefined): string | null {
  return (t ?? "").split("\n").filter((l) => !/^\[EMAIL_[A-Z]+\]/.test(l.trim())).join(" ").trim() || null;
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
