"use client";

import { BOTON_PELIGRO, BOTON_SECUNDARIO } from "./ui";

/** «No hay mesa a esa hora»: las horas cercanas que sí, o guardarla igualmente (el bar manda). */
export function NoCabe({
  alternativas,
  onHora,
  onForzar,
  texto = "Guardar igualmente",
  disabled = false,
}: {
  alternativas: string[];
  onHora: (h: string) => void;
  onForzar: () => void;
  texto?: string;
  disabled?: boolean;
}) {
  return (
    <div className="mt-3 rounded-xl border-2 border-tarde-borde bg-tarde-fondo px-4 py-3" role="alert">
      <p className="text-lg font-bold text-tarde-texto">No hay mesa a esa hora</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {alternativas.length > 0 ? (
          <>
            <span className="text-base text-tarde-texto">Sí hay a las</span>
            {alternativas.map((h) => (
              <button key={h} type="button" className={`${BOTON_SECUNDARIO} min-h-12 text-lg`} onClick={() => onHora(h)} disabled={disabled}>
                {h}
              </button>
            ))}
          </>
        ) : (
          <span className="text-base text-tarde-texto">Tampoco en las horas de alrededor.</span>
        )}
        <span className="flex-1" />
        <button type="button" className={BOTON_PELIGRO} onClick={onForzar} disabled={disabled}>
          {texto}
        </button>
      </div>
    </div>
  );
}
