"use client";

import { useEffect } from "react";
import { Undo2, X } from "lucide-react";
import type { Aviso } from "./useAcciones";

function Toast({ a, onQuitar }: { a: Aviso; onQuitar: (id: number) => void }) {
  useEffect(() => {
    const t = setTimeout(() => onQuitar(a.id), a.ms);
    return () => clearTimeout(t);
  }, [a.id, a.ms, onQuitar]);
  const fondo = a.tono === "mal" ? "bg-tarde-fuerte" : a.tono === "bien" ? "bg-libre-texto" : "bg-cdm-tinta";
  return (
    <div className={`flex items-center gap-2 rounded-2xl py-2 pl-4 pr-2 text-base font-bold text-white shadow-xl ${fondo}`} role={a.tono === "mal" ? "alert" : "status"}>
      <span className="min-w-0 flex-1 py-1">{a.texto}</span>
      {a.boton && (
        <button
          type="button"
          onClick={() => {
            onQuitar(a.id);
            a.boton!.hacer();
          }}
          className="inline-flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-lg font-bold text-cdm-tinta"
        >
          <Undo2 className="h-5 w-5" aria-hidden="true" /> {a.boton.texto}
        </button>
      )}
      <button type="button" onClick={() => onQuitar(a.id)} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-white/15" aria-label="Quitar aviso">
        <X className="h-5 w-5" />
      </button>
    </div>
  );
}

/** Avisos abajo, por encima de las fichas (y del aviso de reserva nueva, si está). */
export function Toasts({ avisos, onQuitar, masArriba }: { avisos: Aviso[]; onQuitar: (id: number) => void; masArriba: boolean }) {
  return (
    <div className={`fixed inset-x-0 ${masArriba ? "bottom-64" : "bottom-20"} z-[75] mx-auto flex w-[min(94vw,560px)] flex-col gap-2 print:hidden`}>
      {avisos.map((a) => (
        <Toast key={a.id} a={a} onQuitar={onQuitar} />
      ))}
    </div>
  );
}
