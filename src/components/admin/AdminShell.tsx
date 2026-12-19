"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Calculator, LogOut } from "lucide-react";
import { logoutAdmin } from "@/actions/admin";
import { salirSala } from "@/actions/sala";
import { PushNotificationToggle } from "@/components/admin/PushNotificationToggle";
import { RefreshButton } from "@/components/admin/RefreshButton";
import { ServiceWorkerRegistrar } from "@/components/admin/ServiceWorkerRegistrar";
import { BottomNav } from "@/components/admin/BottomNav";

export function AdminShell({ children, rol = "admin" }: { children: React.ReactNode; rol?: "admin" | "sala" | null }) {
  const pathname = usePathname();
  const sala = rol === "sala";

  // El login no lleva barra superior/inferior: sin sesión esos componentes
  // llaman a acciones protegidas y provocaban recargas en bucle.
  if (pathname === "/admin/login" || pathname === "/admin/sala") {
    return <div className="min-h-screen bg-cdm-fondo text-cdm-tinta">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-cdm-fondo text-cdm-tinta">
      <ServiceWorkerRegistrar />

      {/* Top bar */}
      {/* En el móvil los botones de la derecha van solo con icono (el texto, para lectores de pantalla)
          para que quepan sin que el título se parta en varias líneas. */}
      <header className="fixed top-0 left-0 right-0 z-40 h-14 bg-cdm-verde text-cdm-crema flex items-center justify-between gap-2 px-4 sm:px-5 shadow-[0_1px_0_rgba(0,0,0,0.15)] print:hidden">
        <span className="flex min-w-0 items-center gap-2 truncate text-base font-bold tracking-wide text-cdm-crema">
          Corte de Manga
          <span className="hidden rounded-full border border-cdm-cobreClaro/60 px-2 py-0.5 text-xs font-bold text-cdm-cobreClaro sm:inline">
            {sala ? "Sala" : "Admin"}
          </span>
        </span>

        <div className="flex shrink-0 items-center gap-1 sm:gap-3">
          {/* Calculadora de menús de grupo: siempre a mano, en todas las pantallas del panel */}
          {!sala && (
          <Link
            href="/admin/grupos"
            aria-current={pathname.startsWith("/admin/grupos") ? "page" : undefined}
            className={
              pathname.startsWith("/admin/grupos")
                ? "inline-flex h-11 items-center gap-1.5 rounded-full bg-cdm-crema px-3 text-sm font-bold text-cdm-verde"
                : "inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-cdm-crema/85 hover:bg-white/10 hover:text-white"
            }
          >
            <Calculator className="h-5 w-5" />
            <span className="sr-only sm:not-sr-only">Grupos</span>
          </Link>
          )}
          {/* En el iPhone, con el panel en la pantalla de inicio, no hay otra forma de recargar */}
          <RefreshButton />
          {!sala && <PushNotificationToggle />}
          <form action={sala ? salirSala : logoutAdmin}>
            <button
              type="submit"
              aria-label="Cerrar sesión"
              className="flex items-center justify-center w-11 h-11 rounded-full text-cdm-crema/80 hover:bg-white/10 hover:text-white transition-colors"
            >
              <LogOut className="h-5 w-5" />
            </button>
          </form>
        </div>
      </header>

      {/* Main content */}
      <div className="pt-14 min-h-[calc(100vh-56px-64px)] pb-20 print:p-0">{children}</div>

      {/* Bottom navigation (los camareros con PIN solo tienen el planning) */}
      {!sala && <BottomNav />}
    </div>
  );
}
