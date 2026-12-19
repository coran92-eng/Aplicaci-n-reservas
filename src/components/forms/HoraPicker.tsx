"use client";

import { useTranslations } from "next-intl";

/**
 * libre: se puede reservar · lleno: el motor no encuentra mesa para ese grupo ·
 * bloqueada: cerrada desde el panel · pasada: es hoy y ya no da tiempo
 */
export type EstadoHora = "libre" | "lleno" | "bloqueada" | "pasada";

interface Props {
  /** Todas las horas del día, en orden (generateTimeSlots): 08:30 … 23:45, 00:00 … 00:45 */
  horas: string[];
  estado: (hora: string) => EstadoHora;
  seleccion: string | null;
  onSelect: (hora: string) => void;
  /** La hora en punto que se está mirando ("21"); la guarda el formulario para mantenerla al cambiar de día */
  horaVista: string | null;
  onHoraVista: (h: string) => void;
  /** id del título que nombra las horas */
  labelledBy: string;
}

/** "08" → "8 h"; "21" → "21 h"; "00" → "00 h" */
export function etiquetaHora(h: string): string {
  return h === "00" ? "00 h" : `${Number(h)} h`;
}

/**
 * Primero las horas del día de un vistazo (las llenas, tachadas) y, al tocar una, sus cuartos.
 * Sin desayuno, comida, tarde ni cena: en Corte de Manga se come a cualquier hora.
 */
export function HoraPicker({ horas, estado, seleccion, onSelect, horaVista, onHoraVista, labelledBy }: Props) {
  const t = useTranslations("form");

  // Agrupa por hora en punto, en el orden del día (las 00 van al final). Las que ya han pasado no salen.
  const grupos: { h: string; cuartos: ({ hora: string; e: EstadoHora } | null)[]; libre: boolean }[] = [];
  for (const hora of horas) {
    const e = estado(hora);
    if (e === "pasada") continue;
    const h = hora.slice(0, 2);
    let g = grupos[grupos.length - 1];
    if (!g || g.h !== h) {
      g = { h, cuartos: [null, null, null, null], libre: false };
      grupos.push(g);
    }
    g.cuartos[Math.min(3, Math.floor(Number(hora.slice(3, 5)) / 15))] = { hora, e };
    if (e === "libre") g.libre = true;
  }

  const vista = grupos.find((g) => g.h === horaVista && g.libre) ?? null;

  return (
    <div>
      <div className="cdm-hours" role="group" aria-labelledby={labelledBy}>
        {grupos.map((g) =>
          g.libre ? (
            <button
              key={g.h}
              type="button"
              onClick={() => onHoraVista(g.h)}
              aria-pressed={vista?.h === g.h}
              aria-controls={`${labelledBy}-cuartos`}
              className={`cdm-pick ${vista?.h === g.h ? "is-open" : ""}`}
            >
              {etiquetaHora(g.h)}
            </button>
          ) : (
            // sin ninguna mesa libre en toda la hora: tachada, para que se vea que está lleno (no es un error)
            <span key={g.h} className="cdm-pick is-off" aria-hidden="true">
              {etiquetaHora(g.h)}
            </span>
          ),
        )}
      </div>

      <div id={`${labelledBy}-cuartos`} className="cdm-quarters" aria-live="polite">
        {vista ? (
          <div className="cdm-slots" role="group" aria-label={`${t("cuartos")}, ${etiquetaHora(vista.h)}`}>
            {vista.cuartos.map((c, k) => {
              if (!c) return <span key={k} className="cdm-gap" aria-hidden="true" />;
              if (c.e !== "libre") {
                return (
                  <span key={c.hora} className="cdm-pick is-off" aria-hidden="true">
                    {c.hora}
                  </span>
                );
              }
              return (
                <button
                  key={c.hora}
                  type="button"
                  onClick={() => onSelect(c.hora)}
                  aria-pressed={seleccion === c.hora}
                  className={`cdm-pick ${seleccion === c.hora ? "is-on" : ""}`}
                >
                  {c.hora}
                </button>
              );
            })}
          </div>
        ) : (
          <p className="cdm-hint cdm-quarters-hint">{t("elige_hora")}</p>
        )}
        {vista?.h === "00" && <p className="cdm-hint" style={{ marginTop: 8 }}>{t("midnight_note")}</p>}
      </div>
    </div>
  );
}
