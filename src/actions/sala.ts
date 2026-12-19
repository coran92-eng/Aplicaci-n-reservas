"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createSalaSession } from "@/lib/admin-auth";
import { requireAdmin } from "@/lib/require-admin";
import { createServiceClient } from "@/lib/supabase/server";
import { guardarPrivado, hashPin, leerPinSala, pinCoincide, versionSala } from "@/lib/sala-pin";

const PIN_RE = /^\d{4,8}$/;
const INTENTOS = 8; // por IP cada 15 minutos

function ipCliente(): string {
  const h = headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "desconocida";
}

/** Cuenta el intento; false si esa IP ya ha fallado demasiadas veces en 15 minutos. */
async function quedanIntentos(ip: string): Promise<boolean> {
  try {
    const sc = createServiceClient();
    const desde = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count, error } = await sc
      .from("rate_limits")
      .select("id", { count: "exact", head: true })
      .eq("identifier", `sala:${ip}`)
      .eq("action", "sala_pin")
      .gte("created_at", desde);
    if (error) return true;
    if ((count ?? 0) >= INTENTOS) return false;
    await sc.from("rate_limits").insert({ identifier: `sala:${ip}`, action: "sala_pin" });
    return true;
  } catch {
    return true;
  }
}

/** Entrar en el planning con el PIN de los camareros. */
export async function entrarSala(pin: string): Promise<{ ok: boolean; error?: "incorrecto" | "bloqueado" | "sin_pin" }> {
  if (!PIN_RE.test(pin)) return { ok: false, error: "incorrecto" };
  if (!(await quedanIntentos(ipCliente()))) return { ok: false, error: "bloqueado" };
  let guardado;
  try {
    guardado = await leerPinSala();
  } catch {
    return { ok: false, error: "sin_pin" };
  }
  if (!guardado) return { ok: false, error: "sin_pin" };
  if (!pinCoincide(pin, guardado)) return { ok: false, error: "incorrecto" };
  const version = await versionSala();
  cookies().set("sala_session", await createSalaSession(version), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 60 * 24 * 60 * 60,
    path: "/",
  });
  return { ok: true };
}

export async function salirSala() {
  cookies().delete("sala_session");
  redirect("/admin/sala");
}

/** Admin: pone o cambia el PIN. Cierra las sesiones de sala abiertas con el PIN anterior. */
export async function guardarPinSala(pin: string): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  if (!PIN_RE.test(pin)) return { ok: false, error: "pin" };
  const r = await guardarPrivado("pin_sala", hashPin(pin));
  if (!r.ok) return { ok: false, error: r.error?.includes("ajustes_privados") ? "falta_migracion_017" : r.error };
  return cerrarSesionesSala();
}

/** Admin: todos los iPads con PIN tienen que volver a meterlo. */
export async function cerrarSesionesSala(): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const actual = await versionSala();
  if (actual < 0) return { ok: false, error: "falta_migracion_017" };
  const r = await guardarPrivado("pin_sala_version", actual + 1);
  if (!r.ok) return r;
  revalidatePath("/admin/ajustes");
  return { ok: true };
}

/** Admin: si hay PIN puesto (para Ajustes). */
export async function estadoPinSala(): Promise<{ hayPin: boolean; falta017: boolean }> {
  await requireAdmin();
  try {
    return { hayPin: (await leerPinSala()) !== null, falta017: false };
  } catch {
    return { hayPin: false, falta017: true };
  }
}
