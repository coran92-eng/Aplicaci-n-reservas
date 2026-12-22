"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RotateCw } from "lucide-react";
import { hayConexion } from "./planning/conexion";

/**
 * Botón «Actualizar» de la barra del panel.
 *
 * Con el panel abierto desde la pantalla de inicio del iPhone no hay barra del navegador ni se puede
 * deslizar hacia abajo para recargar. Este botón vuelve a pedir al servidor los datos de la pantalla
 * en la que estás (router.refresh), sin recargar la página entera: no se pierde el scroll ni lo que
 * tengas abierto.
 */
export function RefreshButton() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Giro mínimo para que se note el toque aunque la respuesta llegue al instante.
  const [spinning, setSpinning] = useState(false);
  const busy = pending || spinning;

  async function refresh() {
    setSpinning(true);
    // Sin conexión no se refresca: Next acabaría en la página de error del navegador
    if (await hayConexion()) startTransition(() => router.refresh());
    window.setTimeout(() => setSpinning(false), 700);
  }

  return (
    <button
      type="button"
      onClick={refresh}
      disabled={busy}
      aria-busy={busy}
      aria-label={busy ? "Actualizando" : "Actualizar"}
      title="Actualizar"
      className="flex items-center justify-center w-11 h-11 rounded-full text-cdm-crema/80 hover:bg-white/10 hover:text-white transition-colors disabled:text-white"
    >
      <RotateCw className={`h-5 w-5 ${busy ? "motion-safe:animate-spin" : ""}`} />
    </button>
  );
}
