"use client";

import { useState, useTransition } from "react";
import { cerrarSesionesSala, guardarPinSala } from "@/actions/sala";

/** PIN de los camareros: entran al planning sin poder tocar Ajustes ni cerrar días. */
export function AjustesSala({ hayPin, falta017 }: { hayPin: boolean; falta017: boolean }) {
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (falta017) {
    return (
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        Falta aplicar la migración 017 (ajustes privados) en Supabase para poder poner el PIN.
      </div>
    );
  }

  function guardar() {
    if (!/^\d{6,8}$/.test(pin)) {
      setMsg("El PIN nuevo tiene que tener de 6 a 8 números.");
      return;
    }
    start(async () => {
      const r = await guardarPinSala(pin);
      setPin("");
      setMsg(r.ok ? "PIN guardado. Los iPads que estaban dentro tienen que meter el nuevo." : `No se pudo guardar (${r.error}).`);
    });
  }

  function cerrar() {
    start(async () => {
      const r = await cerrarSesionesSala();
      setMsg(r.ok ? "Hecho: todos los iPads de sala tienen que volver a meter el PIN." : `No se pudo (${r.error}).`);
    });
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
      <p className="text-sm text-gray-700">
        Los camareros entran en <span className="font-medium">reservas.cortedemanga.es/admin/sala</span> con este PIN.
        Ven el planning, sientan, marcan llegadas y apuntan reservas; no ven Ajustes, Pendientes ni el resto del panel.
      </p>
      <p className="text-sm">
        Estado: <span className={hayPin ? "font-medium text-emerald-700" : "font-medium text-amber-700"}>{hayPin ? "PIN puesto" : "sin PIN"}</span>
      </p>
      <p className="text-sm text-gray-700">Mejor de 6 cifras o más. Si el vuestro tiene 4, cámbialo.</p>
      <div className="flex gap-2">
        <input
          type="password"
          inputMode="numeric"
          autoComplete="new-password"
          placeholder={hayPin ? "PIN nuevo (6–8 números)" : "PIN (6–8 números)"}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 8))}
          className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm"
          aria-label="PIN de sala"
        />
        <button type="button" onClick={guardar} disabled={pending} className="h-10 rounded-lg bg-gray-900 px-4 text-sm font-medium text-white disabled:opacity-50">
          {hayPin ? "Cambiar PIN" : "Guardar PIN"}
        </button>
      </div>
      {hayPin && (
        <button type="button" onClick={cerrar} disabled={pending} className="text-sm text-gray-600 underline disabled:opacity-50">
          Sacar a todos los iPads de sala (tendrán que meter el PIN otra vez)
        </button>
      )}
      {msg && <p className="text-sm text-gray-700">{msg}</p>}
    </div>
  );
}
