import type { Metadata } from "next";
import localFont from "next/font/local";
import { AdminShell } from "@/components/admin/AdminShell";
import { rolSesion } from "@/lib/require-admin";

// La letra de la carta (Atkinson Hyperlegible Next, versión CdM con el cero sin barra; licencia OFL
// en ./fuentes/OFL.txt): pensada para leerse bien, también con poca luz en el bar.
const letraCdm = localFont({
  src: [
    { path: "./fuentes/atkinson-cdm-400.woff2", weight: "400", style: "normal" },
    { path: "./fuentes/atkinson-cdm-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-cdm",
  display: "swap",
});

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
  return (
    <div className={`${letraCdm.variable} font-cdm`}>
      <AdminShell rol={rol}>{children}</AdminShell>
    </div>
  );
}
