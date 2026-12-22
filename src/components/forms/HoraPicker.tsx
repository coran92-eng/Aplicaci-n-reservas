"use client";

import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { avisoCierre, textoCierre, type Cierres } from "@/lib/horario";
import { duracionPorHora, type Duraciones } from "@/lib/motor";

/**
 * libre: se puede reservar · lleno: el motor no encuentra mesa para ese grupo ·
 * bloqueada: cerrada desde el panel · pasada: es hoy y ya no da tiempo
 */
export type EstadoHora = "libre" | "lleno" | "bloqueada" | "pasada";

/** Mañana, tarde y noche: solo agrupan las horas (decisión de Coran: nada de desayuno, comida o cena). */
export const MOMENTOS = ["manana", "tarde", "noche"] as const;
export type Momento = (typeof MOMENTOS)[number];

/** 08:30–12:45 mañana · 13:00–18:45 tarde · 19:00–00:45 noche (las 00:xx, después de la noche) */
export function momentoDeHora(hora: string): Momento {
  const [h, m] = hora.slice(0, 5).split(":").map(Number);
  const min = (h || 0) * 60 + (m || 0);
  if ((h || 0) < 6) return "noche";
  if (min < 13 * 60) return "manana";
  if (min < 19 * 60) return "tarde";
  return "noche";
}

// Si la persona aún no ha elegido, se abre la noche y, si no queda, el siguiente con hora.
const PREFERENCIA: Momento[] = ["noche", "tarde", "manana"];

interface Props {
  /** Las horas reservables de ese día, en orden (cada día cierra a una hora) */
  horas: string[];
  estado: (hora: string) => EstadoHora;
  seleccion: string | null;
  onSelect: (hora: string) => void;
  /** El momento que ha tocado la persona (lo guarda el formulario: se mantiene al cambiar de día) */
  momento: Momento | null;
  onMomento: (m: Momento) => void;
  /** id del título que nombra las horas */
  labelledBy: string;
}

/**
 * Las horas agrupadas en mañana, tarde y noche, una fila por hora. Las horas sin mesa se ven
 * tachadas (que se vea que está lleno, no que falla); las que ya han pasado no salen.
 */
export function HoraPicker({ horas, estado, seleccion, onSelect, momento, onMomento, labelledBy }: Props) {
  const t = useTranslations("form");
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  const momentos = MOMENTOS.map((m) => {
    const quedan = horas
      .filter((h) => momentoDeHora(h) === m)
      .map((h) => ({ h, e: estado(h) }))
      .filter((x) => x.e !== "pasada");
    const libres = quedan.filter((x) => x.e === "libre").map((x) => x.h);
    let resumen: ReactNode;
    let completo = false;
    // de la primera a la última hora con mesa; en pantallas muy estrechas parte la línea tras el guion
    if (libres.length) resumen = libres.length === 1 ? libres[0] : <>{libres[0]}–<wbr />{libres[libres.length - 1]}</>;
    else if (!quedan.length) resumen = "—";
    else if (quedan.some((x) => x.e === "lleno")) {
      resumen = t("momento_completo");
      completo = true;
    } else resumen = t("momento_no_disponible");
    return { m, quedan, libres, resumen, completo };
  });

  const conHora = momentos.filter((x) => x.libres.length > 0).map((x) => x.m);
  const activo = (momento && conHora.includes(momento) ? momento : null) ?? PREFERENCIA.find((m) => conHora.includes(m)) ?? null;
  const actual = momentos.find((x) => x.m === activo);

  // Una fila por hora, cuatro columnas (:00 :15 :30 :45): las 21:15 siempre caen bajo las 20:15.
  // Las filas sin ninguna hora libre se ven más bajas: dicen «esto está lleno» sin ocupar media pantalla.
  const filas: { clave: string; celdas: ({ h: string; e: EstadoHora } | null)[] }[] = [];
  for (const x of actual?.quedan ?? []) {
    const clave = x.h.slice(0, 2);
    let fila = filas[filas.length - 1];
    if (!fila || fila.clave !== clave) {
      fila = { clave, celdas: [null, null, null, null] };
      filas.push(fila);
    }
    fila.celdas[Math.min(3, Math.floor(Number(x.h.slice(3, 5)) / 15))] = x;
  }
  const filaLlena = (f: (typeof filas)[number]) => !f.celdas.some((c) => c?.e === "libre");

  // Flechas, Inicio y Fin entre los momentos que tienen hora (pestañas accesibles con teclado)
  function teclas(e: KeyboardEvent<HTMLButtonElement>, m: Momento) {
    const i = conHora.indexOf(m);
    let j = -1;
    if (e.key === "ArrowRight") j = (i + 1) % conHora.length;
    else if (e.key === "ArrowLeft") j = (i - 1 + conHora.length) % conHora.length;
    else if (e.key === "Home") j = 0;
    else if (e.key === "End") j = conHora.length - 1;
    if (j < 0 || i < 0) return;
    e.preventDefault();
    const sig = conHora[j];
    onMomento(sig);
    tabs.current[MOMENTOS.indexOf(sig)]?.focus();
  }

  const panel = `${labelledBy}-panel`;

  return (
    <div>
      <div className="cdm-moments" role="tablist" aria-label={t("momento_grupo")}>
        {momentos.map((x, i) => {
          const on = x.m === activo;
          return (
            <button
              key={x.m}
              ref={(el) => { tabs.current[i] = el; }}
              type="button"
              role="tab"
              id={`${panel}-${x.m}`}
              aria-selected={on}
              aria-controls={panel}
              tabIndex={on ? 0 : -1}
              disabled={!x.libres.length}
              onClick={() => onMomento(x.m)}
              onKeyDown={(e) => teclas(e, x.m)}
              className={["cdm-moment", on ? "is-on" : "", x.completo ? "is-full" : ""].filter(Boolean).join(" ")}
            >
              <b>{t(`momento_${x.m}`)}</b>
              <small>{x.resumen}</small>
            </button>
          );
        })}
      </div>

      {actual && (
        <div id={panel} role="tabpanel" aria-labelledby={`${panel}-${actual.m}`}>
          <div className="cdm-slots" role="group" aria-labelledby={labelledBy}>
            {filas.flatMap((fila) => {
              const baja = filaLlena(fila) ? " is-low" : "";
              return fila.celdas.map((c, k) => {
                if (!c) return <span key={`${fila.clave}-${k}`} className={`cdm-gap${baja}`} aria-hidden="true" />;
                if (c.e !== "libre") {
                  return (
                    <span key={c.h} className={`cdm-pick is-off${baja}`} aria-hidden="true">
                      {c.h}
                    </span>
                  );
                }
                return (
                  <button
                    key={c.h}
                    type="button"
                    onClick={() => onSelect(c.h)}
                    aria-pressed={seleccion === c.h}
                    className={`cdm-pick ${seleccion === c.h ? "is-on" : ""}`}
                  >
                    {c.h}
                  </button>
                );
              });
            })}
          </div>
          {actual.libres.some((h) => h.startsWith("00:")) && (
            <p className="cdm-hint" style={{ marginTop: 10 }}>{t("midnight_note")}</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Si la mesa no puede estar el rato normal antes de cerrar, se dice al elegir la hora. */
export function AvisoCierre({ fecha, hora, cierres, duraciones }: { fecha: string; hora: string; cierres: Cierres; duraciones: Duraciones }) {
  const t = useTranslations("form");
  const cierre = avisoCierre(fecha, hora, duracionPorHora(hora, duraciones), cierres);
  if (!cierre) return null;
  const { hora: cuando, una } = textoCierre(cierre);
  return (
    <p className="cdm-note" role="status" style={{ marginTop: 12 }}>
      {t("aviso_cierre", { hora: cuando, una: una ? "si" : "no" })}
    </p>
  );
}
