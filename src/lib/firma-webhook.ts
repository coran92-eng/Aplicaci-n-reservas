import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCIA_SEG = 5 * 60;

/**
 * Comprueba la firma de los avisos de Resend (formato Svix): HMAC-SHA256 de «id.timestamp.cuerpo»
 * con el secreto «whsec_…» del webhook. `firmas` puede traer varias, separadas por espacios.
 */
export function firmaValida(a: {
  secreto: string;
  id: string | null;
  timestamp: string | null;
  firmas: string | null;
  cuerpo: string;
  ahoraSeg?: number;
}): boolean {
  if (!a.id || !a.timestamp || !a.firmas) return false;
  const ts = Number(a.timestamp);
  const ahora = a.ahoraSeg ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(ts) || Math.abs(ahora - ts) > TOLERANCIA_SEG) return false;
  const clave = Buffer.from(a.secreto.replace(/^whsec_/, ""), "base64");
  const buena = createHmac("sha256", clave).update(`${a.id}.${a.timestamp}.${a.cuerpo}`).digest();
  return a.firmas.split(" ").some((f) => {
    const [version, valor] = f.split(",");
    if (version !== "v1" || !valor) return false;
    const dada = Buffer.from(valor, "base64");
    return dada.length === buena.length && timingSafeEqual(dada, buena);
  });
}
