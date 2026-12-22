"use client";

import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { buscarReservas, type ReservaEncontrada } from "@/actions/motor";
import type { PlanningData } from "@/components/admin/PlanningBoard";
import { coincideBusqueda } from "@/lib/sala";
import { FUENTE } from "./comun";
import { llamar } from "./conexion";

const ESTADOS: Record<string, string> = {
  confirmada: "Confirmada",
  llegado: "Ha llegado",
  pendiente_aprobacion: "Por validar",
  cancelada: "Cancelada",
  no_show: "No vino",
};

const fechaCorta = (f: string) => {
  const [y, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
};

/** «Venimos a nombre de Kim»: busca en todos los días y canales, y al tocar abre ese día con su ficha. */
export function Buscador({ data, onAbrir }: { data: PlanningData; onAbrir: (fecha: string, id: string) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ q: string; lista: ReservaEncontrada[]; soloDia: boolean } | null>(null);
  const texto = q.trim();

  useEffect(() => {
    if (texto.length < 2) return setRes(null);
    let vigente = true;
    const t = setTimeout(async () => {
      const l = await llamar(() => buscarReservas(texto));
      if (!vigente || l.tipo === "sesion") return;
      if (l.tipo === "ok") return setRes({ q: texto, lista: l.res, soloDia: false });
      // Sin conexión se puede seguir buscando entre las de este día, que ya están en el iPad
      const delDia = [...data.reservas, ...data.grandes, ...data.cerradas]
        .filter((r) => coincideBusqueda(texto, r.nombre, r.telefono))
        .map((r) => ({ id: r.id, tipo: r.tipo, fuente: r.fuente, nombre: r.nombre, fecha: data.fecha, hora: r.hora, personas: r.personas, estado: r.estado, telefono: r.telefono }));
      setRes({ q: texto, lista: delDia, soloDia: true });
    }, 300);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
    // Solo al cambiar lo escrito: un refresco del día no tiene que relanzar la búsqueda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texto]);

  function abrir(r: ReservaEncontrada) {
    setQ("");
    onAbrir(r.fecha, r.id);
  }

  return (
    <div className="relative min-w-40 flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-cdm-gris" aria-hidden="true" />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setQ("")}
        placeholder="Buscar"
        aria-label="Buscar una reserva"
        autoComplete="off"
        className="h-12 w-full rounded-xl border-2 border-cdm-linea bg-white pl-10 pr-11 text-base text-cdm-tinta placeholder:text-cdm-gris/80 focus:border-cdm-verde focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      {q && (
        <button type="button" onClick={() => setQ("")} className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-cdm-gris" aria-label="Borrar búsqueda">
          <X className="h-5 w-5" />
        </button>
      )}
      {texto.length >= 2 && (
        <ul className="absolute right-0 top-14 z-40 max-h-[60vh] w-[min(92vw,460px)] overflow-y-auto rounded-2xl border-2 border-cdm-linea bg-white shadow-xl" data-resultados>
          {res?.soloDia && <li className="bg-llega-fondo px-4 py-2 text-base font-bold text-llega-texto">Sin conexión: solo busco en este día.</li>}
          {!res || res.q !== texto ? (
            <li className="px-4 py-4 text-base text-cdm-gris">Buscando…</li>
          ) : res.lista.length === 0 ? (
            <li className="px-4 py-4 text-base text-cdm-gris">No hay nadie con eso.</li>
          ) : (
            res.lista.map((r) => (
              <li key={r.id}>
                <button type="button" onClick={() => abrir(r)} className="flex min-h-14 w-full flex-col border-b border-cdm-linea/60 px-4 py-2 text-left hover:bg-cdm-crema">
                  <span className="w-full truncate text-base font-bold text-cdm-tinta">{r.nombre}</span>
                  <span className="text-base text-cdm-gris">
                    <span className={r.fecha === data.hoy ? "font-bold text-cdm-cobre" : ""}>{r.fecha === data.hoy ? "Hoy" : fechaCorta(r.fecha)}</span> · {r.hora} · {r.personas} p · {FUENTE[r.fuente]} · {ESTADOS[r.estado] ?? r.estado}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
