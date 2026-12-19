import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { rolSesion } from "@/lib/require-admin";

export const metadata: Metadata = {
  title: "Admin · Corte de Manga",
  manifest: "/manifest-admin.json",
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Los camareros con PIN ven el panel reducido: solo el planning, sin Ajustes ni avisos al móvil
  const rol = await rolSesion();
  return <AdminShell rol={rol}>{children}</AdminShell>;
}
