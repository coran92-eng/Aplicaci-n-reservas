// Acceso a las tablas del correo de opinión (supabase/migrations/014_resenas.sql). Solo servidor.
import { createServiceClient } from "@/lib/supabase/server";
import { TOKEN_PRUEBA, TOKEN_RE, emailValido, esDestino, normalizaEmail, type Destino } from "@/lib/resenas";

export interface EnvioResena {
  id: string;
  email: string;
  idioma: string;
  destino: Destino;
  clic_at: string | null;
}

/** El envío de un token del correo. null si no existe, si es el de prueba o si falla la base de datos. */
export async function buscarEnvio(token: string): Promise<EnvioResena | null> {
  if (!TOKEN_RE.test(token) || token === TOKEN_PRUEBA) return null;
  try {
    const { data, error } = await createServiceClient()
      .from("resena_envios")
      .select("id, email, idioma, destino, clic_at")
      .eq("token", token)
      .maybeSingle();
    if (error || !data || !esDestino(data.destino)) return null;
    return data as EnvioResena;
  } catch {
    return null;
  }
}

/** Apunta el primer clic del botón del correo. Nunca lanza: lo importante es llevar a la persona a opinar. */
export async function marcarClic(envio: EnvioResena): Promise<void> {
  if (envio.clic_at) return;
  try {
    await createServiceClient()
      .from("resena_envios")
      .update({ clic_at: new Date().toISOString() })
      .eq("id", envio.id)
      .is("clic_at", null);
  } catch (err) {
    console.error("[RESENAS] No se pudo apuntar el clic:", err);
  }
}

/** Da de baja el email de un token. true si ha quedado de baja (o ya lo estaba). */
export async function bajaPorToken(token: string): Promise<boolean> {
  const envio = await buscarEnvio(token);
  if (!envio) return false;
  const { error } = await createServiceClient()
    .from("email_bajas")
    .upsert({ email: normalizaEmail(envio.email) }, { onConflict: "email", ignoreDuplicates: true });
  if (error) {
    console.error("[RESENAS] No se pudo guardar la baja:", error);
    return false;
  }
  return true;
}

/** Apunta un escaneo de QR o un clic del enlace del grupo. Nunca lanza. */
export async function apuntarOrigen(origen: string): Promise<void> {
  try {
    const { error } = await createServiceClient().from("opinion_clics").insert({ origen });
    if (error) console.error("[RESENAS] No se pudo apuntar el escaneo:", error);
  } catch (err) {
    console.error("[RESENAS] No se pudo apuntar el escaneo:", err);
  }
}

/** Clave de configuracion con el interruptor del correo automático (migración 014). */
export const CLAVE_INTERRUPTOR = "resenas_email_activo";

/**
 * Si el correo de opinión automático está encendido. Se cambia en el panel (Registro → Opiniones).
 * RESENAS_EMAIL_ACTIVO=1 o =0 en Vercel manda sobre el panel (para apagarlo todo de golpe si hiciera falta).
 * Ante cualquier error, apagado.
 */
export async function correoOpinionActivo(): Promise<{ activo: boolean; fijadoEnVercel: boolean }> {
  const env = process.env.RESENAS_EMAIL_ACTIVO;
  if (env === "1" || env === "0") return { activo: env === "1", fijadoEnVercel: true };
  try {
    const { data, error } = await createServiceClient()
      .from("configuracion")
      .select("valor")
      .eq("clave", CLAVE_INTERRUPTOR)
      .maybeSingle();
    return { activo: !error && data?.valor === true, fijadoEnVercel: false };
  } catch {
    return { activo: false, fijadoEnVercel: false };
  }
}

/** Email al que va una muestra (la primera de cada pasada, con enlaces de prueba) para revisar el correo real. */
export const CLAVE_COPIA = "resenas_email_copia";
/** Resumen de la última pasada del cron: el panel lo enseña y sirve para saber que el cron funciona. */
export const CLAVE_ULTIMA = "resenas_ultima_pasada";

async function leerConfig(clave: string): Promise<unknown> {
  try {
    const { data, error } = await createServiceClient().from("configuracion").select("valor").eq("clave", clave).maybeSingle();
    return error ? null : data?.valor ?? null;
  } catch {
    return null;
  }
}

export async function leerCopiaMuestra(): Promise<string | null> {
  const v = await leerConfig(CLAVE_COPIA);
  return typeof v === "string" && emailValido(v) ? v.trim() : null;
}

export interface UltimaPasada {
  at: string;
  pasada: string;
  activo: boolean;
  enviaria?: number;
  sent?: number;
  failed?: number;
  muestra?: string | null;
  error?: string;
}

export async function leerUltimaPasada(): Promise<UltimaPasada | null> {
  const v = await leerConfig(CLAVE_ULTIMA);
  return v && typeof v === "object" && "at" in (v as object) ? (v as UltimaPasada) : null;
}

/** Nunca lanza: apuntar la pasada no puede romper el envío. */
export async function guardarUltimaPasada(valor: UltimaPasada): Promise<void> {
  try {
    const { error } = await createServiceClient()
      .from("configuracion")
      .upsert({ clave: CLAVE_ULTIMA, valor, updated_at: new Date().toISOString() }, { onConflict: "clave" });
    if (error) console.error("[RESENAS] No se pudo apuntar la pasada:", error);
  } catch (err) {
    console.error("[RESENAS] No se pudo apuntar la pasada:", err);
  }
}
