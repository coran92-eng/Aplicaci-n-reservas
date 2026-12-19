import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAdminSession, verifySalaSession } from "@/lib/admin-auth";
import { versionSala } from "@/lib/sala-pin";

export async function requireAdmin(): Promise<void> {
  const sessionCookie = cookies().get("admin_session")?.value;
  if (!sessionCookie || !(await verifyAdminSession(sessionCookie))) {
    redirect("/admin/login");
  }
}

/** Comprobación sin redirección, para componentes que se montan también sin sesión. */
export async function isAdmin(): Promise<boolean> {
  const sessionCookie = cookies().get("admin_session")?.value;
  return !!sessionCookie && (await verifyAdminSession(sessionCookie));
}

export type Rol = "admin" | "sala";

/** Quién está usando el panel: admin (contraseña o enlace), sala (camareros con PIN) o nadie. */
export async function rolSesion(): Promise<Rol | null> {
  if (await isAdmin()) return "admin";
  const sala = cookies().get("sala_session")?.value;
  if (!sala) return null;
  const s = await verifySalaSession(sala);
  if (!s) return null;
  return s.version === (await versionSala()) ? "sala" : null;
}

/** Para el planning y sus acciones: vale el admin y también los camareros con PIN. */
export async function requireSala(): Promise<Rol> {
  const rol = await rolSesion();
  if (!rol) redirect("/admin/sala");
  return rol;
}
