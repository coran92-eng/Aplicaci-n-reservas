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
    return <div className="min-h-screen bg-gray-50 text-gray-900">{children}</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <ServiceWorkerRegistrar />

      {/* Top bar */}
      {/* En el móvil los botones de la derecha van solo con icono (el texto, para lectores de pantalla)
          para que quepan sin que el título se parta en varias líneas. */}
      <header className="fixed top-0 left-0 right-0 z-40 h-14 bg-white border-b border-gray-100 flex items-center justify-between gap-2 px-4 sm:px-5 print:hidden">
        <span className="min-w-0 truncate text-sm font-semibold text-gray-900">
          Corte de Manga
          <span className="hidden sm:inline">
            {" "}
            <span className="text-red-500">·</span>{" "}
            <span className="font-normal text-gray-400">{sala ? "Sala" : "Admin"}</span>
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
                ? "inline-flex h-11 items-center gap-1.5 rounded-full bg-gray-900 px-3 text-sm font-medium text-white"
                : "inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-gray-600 hover:text-gray-900"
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
              className="flex items-center justify-center w-11 h-11 text-gray-400 hover:text-gray-900 transition-colors"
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
