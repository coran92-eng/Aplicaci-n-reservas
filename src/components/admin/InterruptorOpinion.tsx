"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { cambiarCorreoOpinion } from "@/actions/resenas-admin";

/** Encender o apagar el correo de opinión automático. Al encender pide confirmación. */
export function InterruptorOpinion({ activo, fijadoEnVercel }: { activo: boolean; fijadoEnVercel: boolean }) {
  const [confirmar, setConfirmar] = useState(false);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();

  if (fijadoEnVercel) {
    return (
      <p className="text-[11px] text-gray-500">
        Fijado en Vercel (RESENAS_EMAIL_ACTIVO): para cambiarlo desde aquí, borra esa variable.
      </p>
    );
  }

  function cambiar(valor: boolean) {
    setError(false);
    start(async () => {
      const res = await cambiarCorreoOpinion(valor);
      if (!res.ok) setError(true);
      setConfirmar(false);
    });
  }

  if (!activo && confirmar) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs text-gray-700">
          A partir de la próxima pasada (12:00 y 18:00) se escribirá a quien haya venido. ¿Encender?
        </p>
        <Button size="sm" onClick={() => cambiar(true)} disabled={pending}>
          {pending ? "Encendiendo…" : "Sí, encender"}
        </Button>
        <Button size="sm" variant="outline" onClick={() => setConfirmar(false)} disabled={pending}>
          Cancelar
        </Button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <Button
        size="sm"
        variant={activo ? "outline" : "default"}
        onClick={() => (activo ? cambiar(false) : setConfirmar(true))}
        disabled={pending}
      >
        {activo ? (pending ? "Apagando…" : "Apagar el correo automático") : "Encender el correo automático"}
      </Button>
      {error && <span className="text-xs text-red-700">No se pudo cambiar. Prueba otra vez.</span>}
    </div>
  );
}
