"use client";

import { numerosMesas } from "@/lib/motor";
import type { Ocupante } from "@/lib/sala";
import { etiquetaMesa } from "./comun";
import { Ventana } from "./piezas";
import { BOTON_OK, BOTON_SECUNDARIO } from "./ui";

/** «En la mesa 3 siguen Laura»: o ya se han ido (y se sienta ahí) o se elige otra. */
export function MesaOcupada({
  ocupante,
  disabled = false,
  onSeHanIdo,
  onOtra,
  onCerrar,
}: {
  ocupante: Ocupante;
  disabled?: boolean;
  onSeHanIdo: () => void;
  onOtra: () => void;
  onCerrar: () => void;
}) {
  const mesas = ocupante.mesas.length === 1 ? etiquetaMesa(ocupante.mesas[0]).replace("Mesa", "la mesa") : `las mesas ${numerosMesas(ocupante.mesas)}`;
  return (
    <Ventana titulo={`En ${mesas} siguen ${ocupante.nombre}`} onCerrar={onCerrar} ancho="sm:max-w-lg" fija>
      <button type="button" disabled={disabled} onClick={onSeHanIdo} className={`${BOTON_OK} min-h-16 w-full text-xl`}>
        Ya se han ido: sentar aquí
      </button>
      <button type="button" disabled={disabled} onClick={onOtra} className={`${BOTON_SECUNDARIO} mt-3 min-h-14 w-full text-lg`}>
        Elegir otra mesa
      </button>
    </Ventana>
  );
}
