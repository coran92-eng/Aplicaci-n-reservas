"use client";

import { useState, type FormEvent } from "react";
import { Pencil, StickyNote } from "lucide-react";
import { guardarNotaDia } from "@/actions/motor";
import { CAMPO } from "./CambiarReserva";
import { llamar } from "./conexion";
import { BOTON_PRINCIPAL, BOTON_SUAVE } from "./ui";
import { SIN_RED } from "./useAcciones";

/** La nota del día, a la vista de todo el turno. Se edita tocándola. */
export function NotaDia({ fecha, nota, editando, onEditar, onCerrar }: { fecha: string; nota: string; editando: boolean; onEditar: () => void; onCerrar: () => void }) {
  if (editando) return <Editor fecha={fecha} nota={nota} onCerrar={onCerrar} />;
  if (!nota) return null;
  return (
    <button type="button" onClick={onEditar} className="mb-2 flex min-h-11 w-full items-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-100 px-3 py-1.5 text-left text-lg font-bold text-amber-950 print:hidden">
      <StickyNote className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{nota}</span>
      <Pencil className="h-5 w-5 shrink-0" aria-label="Cambiar la nota" />
    </button>
  );
}

function Editor({ fecha, nota, onCerrar }: { fecha: string; nota: string; onCerrar: () => void }) {
  const [texto, setTexto] = useState(nota);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    const l = await llamar(() => guardarNotaDia(fecha, texto));
    setGuardando(false);
    if (l.tipo === "ok" && l.res.ok) onCerrar();
    else if (l.tipo === "sin_red") setError(SIN_RED);
    else if (l.tipo !== "sesion") setError("No se ha podido guardar. Prueba otra vez.");
  }

  return (
    <form onSubmit={guardar} className="mb-2 rounded-xl border-2 border-amber-400 bg-amber-50 p-2 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <input autoFocus value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} placeholder="Nota del día para todo el turno (p. ej. terraza cerrada)" aria-label="Nota del día" className={`${CAMPO} min-w-0 flex-1 basis-64`} />
        <button type="submit" className={BOTON_PRINCIPAL} disabled={guardando}>Guardar nota</button>
        <button type="button" className={BOTON_SUAVE} onClick={onCerrar}>Cancelar</button>
      </div>
      {error && <p className="mt-1 text-base font-bold text-tarde-fuerte" role="alert">{error}</p>}
    </form>
  );
}
