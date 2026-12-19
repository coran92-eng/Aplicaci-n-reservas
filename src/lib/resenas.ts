// Correo de opinión después de la visita: reglas compartidas por el cron, el email y las rutas.
// Sin imports de servidor: lo usa también src/lib/emails.ts.
import { APP_URL } from "./app-url";

/**
 * Dónde se deja la opinión. Correo: castellano y catalán → Google; inglés → Tripadvisor (los turistas).
 * QR del local: según el idioma del móvil (src/lib/idioma-resena.ts).
 */
export const REVIEW_LINKS = {
  google: "https://g.page/r/CZZG6A_4F2M3EBM/review",
  tripadvisor: "https://www.tripadvisor.com/UserReviewEdit-g187497-d27965041-Corte_de_Manga-Barcelona_Catalonia.html",
} as const;

export type Destino = keyof typeof REVIEW_LINKS;

export const destinoPorIdioma = (idioma: string): Destino => (idioma === "en" ? "tripadvisor" : "google");

export const esDestino = (v: unknown): v is Destino => v === "google" || v === "tripadvisor";

/** El servicio, por la hora de la reserva. Sale en el asunto: «¿qué tal la cena del sábado?» */
export type Servicio = "desayuno" | "comida" | "tarde" | "cena" | "noche";

export function servicioDeHora(hora: string): Servicio {
  const [h, m] = hora.split(":").map(Number);
  const min = (h || 0) * 60 + (m || 0);
  if (h < 6) return "noche";               // 00:00–00:45: la última franja, después de la cena
  if (min < 12 * 60 + 30) return "desayuno"; // 08:30–12:29
  if (min < 16 * 60 + 30) return "comida";   // 12:30–16:29
  if (min < 19 * 60) return "tarde";         // 16:30–18:59
  return "cena";                             // 19:00–23:45
}

/** Desde cuántas personas el correo habla del grupo y deja pasar el enlace por WhatsApp. */
export const GRUPO_MIN = 8;

/**
 * El cron pasa dos veces al día (src/lib/resenas-cron.ts): al mediodía, con las cenas de ayer,
 * y a las 18:00 (19:00 en verano: Vercel va en UTC). Las reservas de hoy que empiezan antes de esta hora
 * reciben el correo esa misma tarde; las de después (comidas tardías, cenas, la franja de las 00:xx),
 * al día siguiente al mediodía.
 */
export const CORTE_MISMO_DIA = "15:00";

/** Como mucho, un correo de opinión por persona (email) cada este número de días. */
export const RESENA_INTERVALO_DIAS = 180;

/** Token del correo: identifica el envío para contar el clic y para la baja. */
export const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

/** Token de los correos de prueba del panel: los enlaces funcionan, pero no cuentan ni dan de baja a nadie. */
export const TOKEN_PRUEBA = "prueba-del-panel";

const LOCALES = ["es", "ca", "en"] as const;
const loc = (idioma: string) => ((LOCALES as readonly string[]).includes(idioma) ? idioma : "es");

/** Enlaces personales de un envío */
export function resenaUrls(token: string, idioma: string) {
  const t = encodeURIComponent(token);
  return {
    /** El botón: cuenta el clic y lleva a Google o Tripadvisor (d= por si la base de datos no responde) */
    ctaUrl: `${APP_URL}/api/resena/clic?t=${t}&d=${destinoPorIdioma(idioma)}`,
    /** La baja visible en el correo: página con confirmación */
    bajaUrl: `${APP_URL}/${loc(idioma)}/baja?t=${t}`,
    /** La baja en un clic de Gmail y Apple Mail (cabecera List-Unsubscribe, por POST) */
    bajaPostUrl: `${APP_URL}/api/resena/baja?t=${t}`,
  };
}

/** Enlace para el resto del grupo (sin datos de nadie): cuenta como «grupo» en el panel. */
export function grupoUrl(idioma: string): string {
  return idioma === "en" ? `${APP_URL}/api/o/grupo-en?d=tripadvisor` : `${APP_URL}/api/o/grupo`;
}

/** Email normalizado para comparar bajas y el límite de seis meses */
export const normalizaEmail = (email: string) => email.trim().toLowerCase();

export const emailValido = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
