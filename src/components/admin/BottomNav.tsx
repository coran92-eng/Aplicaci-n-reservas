"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, Clock, LayoutGrid, Search, Settings, ClipboardList } from "lucide-react";
import { PendingBadge } from "./PendingBadge";
import { cn } from "@/lib/utils";

const tabs = [
  {
    label: "Hoy",
    href: "/admin",
    icon: CalendarDays,
  },
  {
    label: "Pendientes",
    href: "/admin/pendientes",
    icon: Clock,
    badge: true,
  },
  {
    label: "Planning",
    href: "/admin/planning",
    icon: LayoutGrid,
  },
  {
    label: "Buscar",
    href: "/admin/buscar",
    icon: Search,
  },
  {
    label: "Registro",
    href: "/admin/registro",
    icon: ClipboardList,
  },
  {
    label: "Ajustes",
    href: "/admin/ajustes",
    icon: Settings,
  },
];

export function BottomNav() {
  const pathname = usePathname();

  function isActive(href: string): boolean {
    if (href === "/admin") {
      return pathname === "/admin" || pathname.startsWith("/admin/dia");
    }
    return pathname.startsWith(href);
  }

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-cdm-linea flex shadow-[0_-2px_8px_rgba(23,35,28,0.06)] print:hidden">
      {tabs.map((tab) => {
        const active = isActive(tab.href);
        const Icon = tab.icon;

        return (
          <Link
            key={tab.href}
            href={tab.href}
            className={cn(
              "flex-1 flex flex-col items-center py-3 relative transition-colors",
              active ? "text-cdm-verde" : "text-cdm-gris hover:text-cdm-tinta"
            )}
          >
            {/* Active indicator bar at bottom */}
            {active && (
              <span className="absolute top-0 left-1/4 right-1/4 h-1 bg-cdm-verde rounded-b-full" />
            )}

            {/* Icon wrapper — relative so badge can be absolutely positioned */}
            <span className="relative">
              <Icon
                className={cn(
                  "h-6 w-6",
                  active ? "stroke-[2.5]" : "stroke-2"
                )}
              />
              {tab.badge && (
                <span className="absolute -top-1 left-full -ml-1">
                  <PendingBadge />
                </span>
              )}
            </span>

            <span className={cn("text-xs mt-1 leading-none", active ? "font-bold" : "")}>{tab.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
