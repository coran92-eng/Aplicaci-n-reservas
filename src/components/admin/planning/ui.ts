// Piezas visuales del panel de sala (dic 2026). Un solo sitio para que todo se vea igual:
// el color dice el estado (llega, va tarde, sentados, libre) y el botón dice cuánto importa.

const BASE =
  "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl text-base font-bold leading-tight " +
  "transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cdm-cobre";

/** La acción principal de una pantalla (guardar, buscar). */
export const BOTON_PRINCIPAL = `${BASE} bg-cdm-verde text-cdm-crema hover:bg-cdm-verdeHover`;
/** Ha llegado / sentar: la acción buena de cada tarjeta. */
export const BOTON_OK = `${BASE} bg-libre-fuerte text-white hover:bg-libre-texto`;
/** Acciones normales (llamar, ver, cambiar). */
export const BOTON_SECUNDARIO = `${BASE} border-2 border-cdm-linea bg-white text-cdm-tinta hover:border-cdm-gris`;
/** Lo que quita una reserva (no vino, cancelada). */
export const BOTON_PELIGRO = `${BASE} border-2 border-tarde-borde bg-white text-tarde-fuerte hover:bg-tarde-fondo`;
/** Acciones de poco peso, sin borde. */
export const BOTON_SUAVE = `${BASE} text-cdm-gris hover:bg-cdm-crema hover:text-cdm-tinta`;

export const TARJETA = "rounded-2xl border border-cdm-linea bg-white shadow-[0_1px_2px_rgba(23,35,28,0.06)]";

/** Título de cada bloque: icono de color, texto grande y el número en una pastilla. */
export const TITULO_BLOQUE = "flex items-center gap-2 text-xl font-bold text-cdm-tinta";
export const CUENTA = "inline-flex min-w-7 items-center justify-center rounded-full px-2 py-0.5 text-sm font-bold";

type Fuente = "app" | "thefork" | "walkin" | "telefono" | "whatsapp" | "otra";
type ColorFuente = { fondo: string; borde: string; texto: string; pastilla: string };

/**
 * De dónde viene cada reserva (Coran, 19/12: «antes sabíamos la procedencia por el color»).
 * En el planning es el color de la barra; en Ahora y en la ficha, la pastilla del canal.
 * Los mismos colores que antes del rediseño: verde web, naranja TheFork, azul cielo WhatsApp,
 * gris sin reserva; y morado para teléfono y las apuntadas en el bar.
 */
export const PROCEDENCIA: Record<Fuente, ColorFuente> = {
  app: { fondo: "bg-emerald-100", borde: "border-emerald-500", texto: "text-emerald-950", pastilla: "bg-emerald-700 text-white" },
  thefork: { fondo: "bg-orange-100", borde: "border-orange-400", texto: "text-orange-950", pastilla: "bg-orange-700 text-white" },
  whatsapp: { fondo: "bg-sky-100", borde: "border-sky-500", texto: "text-sky-950", pastilla: "bg-sky-700 text-white" },
  telefono: { fondo: "bg-violet-100", borde: "border-violet-500", texto: "text-violet-950", pastilla: "bg-violet-700 text-white" },
  otra: { fondo: "bg-violet-100", borde: "border-violet-500", texto: "text-violet-950", pastilla: "bg-violet-700 text-white" },
  walkin: { fondo: "bg-slate-100", borde: "border-slate-400", texto: "text-slate-900", pastilla: "bg-slate-600 text-white" },
};

/** Colores por estado, los mismos en Ahora, Plano y Planning. */
export const ESTADO = {
  llega: { fondo: "bg-llega-fondo", borde: "border-llega-borde", texto: "text-llega-texto", fuerte: "bg-llega-fuerte", barra: "bg-llega-borde" },
  tarde: { fondo: "bg-tarde-fondo", borde: "border-tarde-borde", texto: "text-tarde-texto", fuerte: "bg-tarde-fuerte", barra: "bg-tarde-fuerte" },
  sentado: { fondo: "bg-sentado-fondo", borde: "border-sentado-borde", texto: "text-sentado-texto", fuerte: "bg-sentado-fuerte", barra: "bg-sentado-fuerte" },
  libre: { fondo: "bg-libre-fondo", borde: "border-libre-borde", texto: "text-libre-texto", fuerte: "bg-libre-fuerte", barra: "bg-libre-fuerte" },
} as const;
