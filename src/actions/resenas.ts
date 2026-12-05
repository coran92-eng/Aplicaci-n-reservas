"use server";

import { redirect } from "next/navigation";
import { TOKEN_PRUEBA } from "@/lib/resenas";
import { bajaPorToken } from "@/lib/resenas-db";

const LOCALES = ["es", "ca", "en"];

/** Botón de la página /[locale]/baja: da de baja del correo de opinión el email del enlace. */
export async function darseDeBaja(formData: FormData): Promise<void> {
  const token = String(formData.get("token") ?? "");
  const rawLocale = String(formData.get("locale") ?? "es");
  const locale = LOCALES.includes(rawLocale) ? rawLocale : "es";

  if (token === TOKEN_PRUEBA) redirect(`/${locale}/baja?ok=prueba`);
  const ok = await bajaPorToken(token);
  redirect(ok ? `/${locale}/baja?ok=1` : `/${locale}/baja?t=${encodeURIComponent(token)}&error=1`);
}
