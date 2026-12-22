"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { hayConexion } from "./planning/conexion";

const REINTENTO = 5000;

/**
 * Refresca los datos del servidor (router.refresh) cada `intervalMs`.
 * - No recarga la página entera: mantiene scroll y estado del cliente.
 * - Antes pregunta si hay conexión: sin ella no refresca (Next acabaría en la página de error del
 *   navegador) y vuelve a preguntar cada 5 s y al volver la red.
 * - Pausa cuando la pestaña/tablet está en segundo plano.
 * - Refresca de inmediato al volver al primer plano.
 */
export function AutoRefresh({ intervalMs = 120000 }: { intervalMs?: number }) {
  const router = useRouter();

  useEffect(() => {
    let turno: ReturnType<typeof setTimeout>;
    let vivo = true;
    let comprobando = false;
    const luego = (ms: number) => {
      clearTimeout(turno);
      turno = setTimeout(comprobar, ms);
    };
    async function comprobar() {
      if (document.hidden) return luego(intervalMs);
      if (comprobando) return;
      comprobando = true;
      const ok = await hayConexion();
      comprobando = false;
      if (!vivo) return;
      if (ok) router.refresh();
      luego(ok ? intervalMs : REINTENTO);
    }
    const alVolver = () => {
      if (!document.hidden) void comprobar();
    };

    luego(intervalMs);
    document.addEventListener("visibilitychange", alVolver);
    window.addEventListener("online", alVolver);
    window.addEventListener("offline", alVolver);

    return () => {
      vivo = false;
      clearTimeout(turno);
      document.removeEventListener("visibilitychange", alVolver);
      window.removeEventListener("online", alVolver);
      window.removeEventListener("offline", alVolver);
    };
  }, [router, intervalMs]);

  return null;
}
