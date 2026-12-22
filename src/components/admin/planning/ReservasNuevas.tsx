"use client";

// Aviso de reservas nuevas: grande y sonando hasta que alguien toca «Visto». Y la pantalla encendida.
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { reservasNuevas } from "@/lib/sala";
import { FUENTE } from "./comun";
import { esPropia } from "./propias";
import { desbloquearSonido, pitar, sonidoListo } from "./sonido";

type SinVer = { id: string; fecha: string; texto: string };

const leer = <T,>(k: string, def: T): T => {
  try {
    const v = window.localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : def;
  } catch {
    return def;
  }
};
const guardar = (k: string, v: unknown) => {
  try {
    window.localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* sin almacenamiento */
  }
};

// En memoria además de en el iPad, para que cambiar de día no las pierda
let marcas: Record<string, string> | null = null;
let memoria: SinVer[] | null = null;

export function useReservasNuevas(data: PlanningData) {
  const [sinVer, setSinVer] = useState<SinVer[]>([]);
  const [sonido, setSonido] = useState(true);
  const [bloqueado, setBloqueado] = useState(false);

  useEffect(() => {
    setSonido(leer("cdm-sonido", true));
    memoria ??= leer<SinVer[]>("cdm-sin-ver", []);
    setSinVer(memoria);
  }, []);

  // En cada refresco: lo apuntado después de la última vista de ese día
  useEffect(() => {
    marcas ??= leer<Record<string, string>>("cdm-vistas", {});
    memoria ??= leer<SinVer[]>("cdm-sin-ver", []);
    const todas: PlanningReserva[] = [...data.reservas, ...data.grandes];
    const ultima = todas.reduce((m, r) => (r.creada && Date.parse(r.creada) > Date.parse(m) ? r.creada : m), "1970-01-01T00:00:00Z");
    const marca = marcas[data.fecha];
    if (marca) {
      const nuevas = reservasNuevas(todas, marca)
        .filter((r) => !esPropia(r, data.fecha) && !memoria!.some((x) => x.id === r.id))
        .map((r) => ({ id: r.id, fecha: data.fecha, texto: `${r.hora} · ${r.nombre} · ${r.personas} p · ${FUENTE[r.fuente]}` }));
      if (nuevas.length) {
        memoria = [...memoria, ...nuevas];
        guardar("cdm-sin-ver", memoria);
        setSinVer(memoria);
      }
    }
    // La primera vez que se ve un día no avisa de lo que ya había
    const vista = !marca ? (todas.length ? ultima : new Date().toISOString()) : Date.parse(ultima) > Date.parse(marca) ? ultima : marca;
    marcas = Object.fromEntries([...Object.entries(marcas).filter(([f]) => f !== data.fecha).slice(-30), [data.fecha, vista]]);
    guardar("cdm-vistas", marcas);
  }, [data]);

  // El iPad no deja sonar nada hasta que se toca la pantalla una vez
  useEffect(() => {
    const tocar = () => {
      desbloquearSonido();
      setTimeout(() => setBloqueado(!sonidoListo()), 200);
    };
    const eventos = ["pointerdown", "pointerup", "keydown"] as const;
    eventos.forEach((e) => window.addEventListener(e, tocar, true));
    setBloqueado(!sonidoListo());
    const t = setInterval(() => setBloqueado(!sonidoListo()), 2000);
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, tocar, true));
      clearInterval(t);
    };
  }, []);

  const suena = sonido && sinVer.length > 0;
  useEffect(() => {
    if (!suena) return;
    pitar();
    const t = setInterval(pitar, 4000);
    return () => clearInterval(t);
  }, [suena, sinVer.length]);

  usePantallaEncendida();

  return {
    sinVer,
    sonido,
    bloqueado: sonido && bloqueado,
    cambiarSonido: () =>
      setSonido((v) => {
        guardar("cdm-sonido", !v);
        return !v;
      }),
    visto: () => {
      memoria = [];
      guardar("cdm-sin-ver", memoria);
      setSinVer(memoria);
    },
  };
}

/** Que el iPad de la barra no se apague (si el navegador lo permite). */
function usePantallaEncendida() {
  useEffect(() => {
    let bloqueo: { release: () => Promise<void> } | null = null;
    let vivo = true;
    const pedir = async () => {
      if (document.hidden || !("wakeLock" in navigator)) return;
      try {
        const b = await navigator.wakeLock.request("screen");
        if (vivo) bloqueo = b;
        else void b.release();
      } catch {
        /* batería baja o no permitido */
      }
    };
    void pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => {
      vivo = false;
      document.removeEventListener("visibilitychange", pedir);
      void bloqueo?.release().catch(() => {});
    };
  }, []);
}

/** El aviso grande. Abajo, para no tapar nunca el día, el buscador ni las pestañas hasta que se toque «Visto». */
export function AvisoNuevas({ sinVer, fecha, onVisto, onAbrir }: { sinVer: SinVer[]; fecha: string; onVisto: () => void; onAbrir: (fecha: string, id: string) => void }) {
  if (!sinVer.length) return null;
  return (
    <div className="fixed bottom-3 left-1/2 z-[72] w-[min(94vw,620px)] -translate-x-1/2 rounded-3xl border-4 border-white bg-fuchsia-700 p-3 text-white shadow-2xl print:hidden" role="alert" data-nuevas>
      <div className="flex items-center gap-3">
        <p className="flex min-w-0 flex-1 items-center gap-3 text-2xl font-bold">
          <Bell className="h-8 w-8 shrink-0 motion-safe:animate-bounce" aria-hidden="true" />
          {sinVer.length === 1 ? "Reserva nueva" : `${sinVer.length} reservas nuevas`}
        </p>
        <button type="button" onClick={onVisto} className="min-h-14 shrink-0 rounded-2xl bg-white px-8 text-2xl font-bold text-fuchsia-800">
          Visto
        </button>
      </div>
      <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto">
        {sinVer.map((x) => (
          <li key={x.id}>
            <button type="button" onClick={() => onAbrir(x.fecha, x.id)} className="min-h-11 w-full rounded-xl bg-white/15 px-3 text-left text-lg font-bold">
              {x.fecha !== fecha ? `${x.fecha.split("-").reverse().slice(0, 2).join("/")} · ` : ""}
              {x.texto}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
