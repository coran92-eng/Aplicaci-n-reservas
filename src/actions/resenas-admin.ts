"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/require-admin";
import { createServiceClient } from "@/lib/supabase/server";
import { CLAVE_INTERRUPTOR } from "@/lib/resenas-db";
import { sendReviewRequestEmail } from "@/lib/emails";
import { CORTE_MISMO_DIA, TOKEN_PRUEBA, emailValido, resenaUrls, type Servicio } from "@/lib/resenas";
import { addDaysToDate, todayBarcelona } from "@/lib/utils";

const HORA_DE: Record<Servicio, string> = {
  desayuno: "09:30", comida: "14:00", tarde: "17:30", cena: "21:00", noche: "00:30",
};

/**
 * Correo de opinión de prueba, desde el panel, a la dirección que se escriba.
 * Es el mismo correo que recibirá el cliente; sus enlaces funcionan pero no cuentan clics ni dan de baja a nadie.
 */
export async function enviarPruebaResena(input: {
  email: string;
  idioma: string;
  servicio: Servicio;
  grupo: boolean;
}): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const email = input.email.trim();
  if (!emailValido(email)) return { ok: false, error: "Escribe un email válido." };
  const idioma = input.idioma === "ca" || input.idioma === "en" ? input.idioma : "es";
  const hora = HORA_DE[input.servicio] ?? HORA_DE.cena;
  const hoy = todayBarcelona();
  // Como el cron: lo de antes de las 15:00 va el mismo día («de hoy»); lo demás, al día siguiente («del sábado»)
  const fecha = hora >= "06:00" && hora < CORTE_MISMO_DIA ? hoy : addDaysToDate(hoy, -1);
  try {
    await sendReviewRequestEmail({
      nombre: "Coran",
      email,
      idioma,
      fecha,
      hora,
      personas: input.grupo ? 10 : 2,
      hoy,
      ...resenaUrls(TOKEN_PRUEBA, idioma),
    });
    return { ok: true };
  } catch (err) {
    console.error("[RESENAS] Falló el correo de prueba:", err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Interruptor del correo de opinión automático (panel → Registro → Opiniones). */
export async function cambiarCorreoOpinion(activo: boolean): Promise<{ ok: boolean }> {
  await requireAdmin();
  const { error } = await createServiceClient()
    .from("configuracion")
    .upsert({ clave: CLAVE_INTERRUPTOR, valor: activo, updated_at: new Date().toISOString() }, { onConflict: "clave" });
  if (error) {
    console.error("[RESENAS] No se pudo cambiar el interruptor:", error);
    return { ok: false };
  }
  revalidatePath("/admin/registro");
  return { ok: true };
}
