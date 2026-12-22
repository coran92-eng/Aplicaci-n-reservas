import { randomBytes, scryptSync, timingSafeEqual } from "crypto";
import { createServiceClient } from "@/lib/supabase/server";

/**
 * PIN de los camareros. Se guarda con hash en «ajustes_privados» (migración 017), una tabla que
 * solo lee el servidor: la tabla «configuracion» se puede leer con la clave pública de la web.
 */

type Pin = { salt: string; hash: string };

export function hashPin(pin: string, salt = randomBytes(16).toString("hex")): Pin {
  return { salt, hash: scryptSync(pin, salt, 32).toString("hex") };
}

export function pinCoincide(pin: string, guardado: Pin): boolean {
  const calc = scryptSync(pin, guardado.salt, 32);
  const ok = Buffer.from(guardado.hash, "hex");
  return ok.length === calc.length && timingSafeEqual(calc, ok);
}

/** Lee un ajuste privado. Lanza error si falta la migración 017. */
export async function leerPrivado(clave: string): Promise<unknown | undefined> {
  const { data, error } = await createServiceClient()
    .from("ajustes_privados")
    .select("valor")
    .eq("clave", clave)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.valor;
}

/** El PIN guardado, o null si aún no hay. Lanza error si falta la migración 017. */
export async function leerPinSala(): Promise<Pin | null> {
  const v = (await leerPrivado("pin_sala")) as Partial<Pin> | undefined;
  return v && typeof v.salt === "string" && typeof v.hash === "string" ? { salt: v.salt, hash: v.hash } : null;
}

/** Sube cada vez que se cambia el PIN o se cierran las sesiones: las cookies con otra versión dejan de valer. */
export async function versionSala(): Promise<number> {
  try {
    const v = await leerPrivado("pin_sala_version");
    return typeof v === "number" ? v : 1;
  } catch {
    return -1; // sin la tabla, ninguna sesión de sala vale
  }
}

export async function guardarPrivado(clave: string, valor: unknown): Promise<{ ok: boolean; error?: string }> {
  const { error } = await createServiceClient()
    .from("ajustes_privados")
    .upsert({ clave, valor, updated_at: new Date().toISOString() }, { onConflict: "clave" });
  return error ? { ok: false, error: error.message } : { ok: true };
}
