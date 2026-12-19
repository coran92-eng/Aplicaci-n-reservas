// A dónde llevan los QR del local (/api/o/…: carpeta, ficha de mesa, tique y tarjetas de camarero),
// según el idioma del móvil que escanea (cabecera Accept-Language):
//   castellano, catalán, gallego o euskera → Google (los de aquí; la ficha ya tiene más de 600 opiniones);
//   cualquier otro idioma → Tripadvisor (los turistas; allí solo hay 7 y es la nota que enseñan Bing y ChatGPT);
//   sin idioma reconocible → Google, como hasta ahora.
// Se reparte por idioma, nunca por si la visita gustó: Google y Tripadvisor prohíben pedir opinión solo a los contentos.
// Sin imports: se puede probar con node directamente.

export type DestinoQr = "google" | "tripadvisor";

/** Idiomas que van a Google. */
export const IDIOMAS_GOOGLE: readonly string[] = ["es", "ca", "gl", "eu"];

/**
 * Idioma preferido de la cabecera Accept-Language, solo la parte principal y en minúsculas:
 * "en-GB,en;q=0.9,es;q=0.8" → "en". Gana el de más peso (q); a igual peso, el primero.
 * null si no hay ninguno válido ("*", vacío, basura o todo con q=0).
 */
export function idiomaPreferido(acceptLanguage: string | null | undefined): string | null {
  if (!acceptLanguage) return null;
  let mejor: string | null = null;
  let mejorQ = 0;
  for (const parte of acceptLanguage.split(",")) {
    const [etiqueta = "", ...params] = parte.trim().split(";");
    const idioma = etiqueta.trim().toLowerCase().split("-")[0] ?? "";
    if (!/^[a-z]{2,3}$/.test(idioma)) continue;
    let q = 1;
    for (const p of params) {
      const m = /^q=([0-9.]+)$/i.exec(p.trim());
      if (m) q = Number(m[1]);
    }
    if (q > mejorQ) {
      mejor = idioma;
      mejorQ = q;
    }
  }
  return mejor;
}

/** Destino del QR según la cabecera Accept-Language del móvil. */
export function destinoPorIdiomaMovil(acceptLanguage: string | null | undefined): DestinoQr {
  const idioma = idiomaPreferido(acceptLanguage);
  if (!idioma) return "google";
  return IDIOMAS_GOOGLE.includes(idioma) ? "google" : "tripadvisor";
}
