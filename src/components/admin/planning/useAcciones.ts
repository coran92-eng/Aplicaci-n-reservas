"use client";

// Todo lo que se hace desde el planning pasa por aquí: comprueba la conexión, no rompe la pantalla si
// falla y saca el aviso de abajo (con «Deshacer» cuando se puede).
import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { alargarMesa, cambiarReserva, devolverMesa, estirarReserva, fijarMesas, intercambiarMesas, marcarEstado, recuperarReserva } from "@/actions/motor";
import type { AccionCola, Ocupante } from "@/lib/sala";
import { hayConexion, llamar } from "./conexion";
import { apuntarEnCola, enCola, enviarCola, quitarDeCola } from "./cola";
import { marcarPropia } from "./propias";

export type Aviso = {
  id: number;
  texto: string;
  tono?: "bien" | "mal";
  boton?: { texto: string; hacer: () => void };
  ms: number;
};
export type Avisar = (texto: string, opciones?: { tono?: "bien" | "mal"; boton?: Aviso["boton"]; ms?: number }) => void;

export const SIN_RED = "Sin conexión: no se ha guardado";

type Quien = { id: string; tipo: "app" | "externa"; nombre: string };

/** Lo que pueden contestar las acciones además de ok/error */
export type Respuesta = { ok: boolean; error?: string; ocupante?: Ocupante; alternativas?: string[]; pendiente?: boolean; mesasAMano?: boolean };
export const GRUPO_A_MANO = "Es un grupo grande: ponle mesas en Grupos grandes";

const MENSAJES: Record<string, string> = {
  mesa_desconocida: "Esa mesa no existe.",
  hueco_ocupado: "Ahí ya hay otra reserva: no se ha cambiado nada.",
  estado_cambiado: "Esa reserva ya había cambiado desde otro sitio. La recargo.",
  no_es_hoy: "Eso solo se puede hacer con las reservas de hoy.",
  por_aprobar: "Aún está por aprobar: eso lo hace el administrador.",
  aun_no_es_hoy: "Esa reserva es para otro día.",
  aun_no_ha_empezado: "Aún no ha llegado su hora.",
  falta_migracion_018: "Esto funcionará cuando se active la actualización de la base de datos.",
};

/** router.refresh solo si hay conexión. */
export function useRefrescar() {
  const router = useRouter();
  return useCallback(async () => {
    if (await hayConexion()) router.refresh();
  }, [router]);
}

export function useAcciones() {
  const router = useRouter();
  const [ocupadas, setOcupadas] = useState(0);
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const n = useRef(0);

  const quitarAviso = useCallback((id: number) => setAvisos((a) => a.filter((x) => x.id !== id)), []);
  const avisar = useCallback<Avisar>((texto, o = {}) => {
    const id = ++n.current;
    setAvisos((a) => [...a.filter((x) => x.texto !== texto), { id, texto, tono: o.tono, boton: o.boton, ms: o.ms ?? (o.boton ? 8000 : 6000) }].slice(-3));
  }, []);

  const refrescarSeguro = useRefrescar();

  /** Otro día o la misma pantalla con una ficha abierta. Sin conexión no se navega. */
  const irA = useCallback(
    async (href: string, reemplazar = false) => {
      if (!(await hayConexion())) {
        avisar("Sin conexión: ahora no se puede cambiar de día.", { tono: "mal" });
        return false;
      }
      if (reemplazar) router.replace(href);
      else router.push(href);
      return true;
    },
    [router, avisar],
  );

  /** Una acción de servidor con {ok,error}. Devuelve true si se ha guardado. */
  const hacer = useCallback(
    async (accion: () => Promise<Respuesta>, alFallar?: (res: Respuesta) => boolean) => {
      setOcupadas((x) => x + 1);
      try {
        const l = await llamar(accion);
        if (l.tipo === "sin_red") avisar(SIN_RED, { tono: "mal" });
        else if (l.tipo === "error") avisar("No se ha podido guardar. Prueba otra vez.", { tono: "mal" });
        else if (l.tipo === "ok") {
          if (l.res.ok) return true;
          if (alFallar?.(l.res)) return false;
          avisar(MENSAJES[l.res.error ?? ""] ?? "No se ha podido guardar. Prueba otra vez.", { tono: "mal" });
          void refrescarSeguro();
        }
        return false;
      } finally {
        setOcupadas((x) => x - 1);
      }
    },
    [avisar, refrescarSeguro],
  );

  const [sinHueco, setSinHueco] = useState<{ r: Quien; alternativas: string[] } | null>(null);
  const recuperar = useCallback(
    async (r: Quien, forzar = false) => {
      marcarPropia(r.id);
      let grupo = false;
      const ok = await hacer(
        async () => {
          const res: Respuesta = await recuperarReserva({ tipo: r.tipo, id: r.id, forzar });
          grupo = Boolean(res.pendiente);
          return res;
        },
        (res) => {
          if (res.error !== "no_cabe") return false;
          setSinHueco({ r, alternativas: res.alternativas ?? [] });
          return true;
        },
      );
      if (ok) {
        setSinHueco(null);
        avisar(grupo ? `${r.nombre}: es un grupo grande, vuelve a estar pendiente de aprobar.` : `${r.nombre}: recuperada.`, { tono: "bien", ms: grupo ? 15000 : 6000 });
      }
      return ok;
    },
    [hacer, avisar],
  );
  /** Recuperarla a otra hora: vuelve y se le cambia (sin email: hay que habérselo dicho al cliente) */
  const recuperarA = useCallback(
    async (r: Quien, hora: string) => {
      if (!(await recuperar(r, true))) return;
      if (await hacer(() => cambiarReserva({ tipo: r.tipo, id: r.id, hora, avisar: false }))) {
        avisar(`${r.nombre}: recuperada a las ${hora}. No se le ha avisado por email.`, { tono: "bien", ms: 15000 });
      }
    },
    [recuperar, hacer, avisar],
  );

  const enviar = useCallback(() => enviarCola((t) => avisar(t, { tono: "mal", ms: 20000 })), [avisar]);

  /** Deshace un toque: si aún no ha salido del iPad se quita de la cola; si ya está guardado, se revierte. */
  const deshacer = useCallback(
    async (quien: Quien, accion: AccionCola) => {
      await enviar(); // que termine lo que se esté enviando
      if (enCola(quien.id, accion)) {
        quitarDeCola(quien.id, accion);
        return true;
      }
      marcarPropia(quien.id);
      if (accion === "se_han_ido") await hacer(() => devolverMesa({ tipo: quien.tipo, id: quien.id }));
      else if (accion === "llegado") return hacer(() => marcarEstado({ tipo: quien.tipo, id: quien.id, estado: "confirmada" }));
      else await recuperar(quien);
      return true;
    },
    [enviar, hacer, recuperar],
  );

  const [choque, setChoque] = useState<{ r: Quien; mesas: string[]; ocupante: Ocupante } | null>(null);
  const fijar = useCallback(
    (r: Quien, mesas: string[] | null) =>
      hacer(
        () => fijarMesas({ tipo: r.tipo, id: r.id, mesas }),
        (res) => {
          if (res.error !== "mesa_ocupada" || !res.ocupante || !mesas) return false;
          setChoque({ r, mesas, ocupante: res.ocupante });
          return true;
        },
      ),
    [hacer],
  );

  const tocar = useCallback(
    (r: Quien, accion: AccionCola, extra: { mesas?: string[]; seFueron?: boolean } = {}) => {
      apuntarEnCola({ id: r.id, tipo: r.tipo, nombre: r.nombre, accion, ...extra });
      void enviar();
    },
    [enviar],
  );

  return {
    ocupado: ocupadas > 0,
    avisos,
    avisar,
    quitarAviso,
    hacer,
    irA,
    refrescarSeguro,
    enviar,

    /** «Ha llegado» (con `mesas` si se sientan en otra distinta de la que tenían) */
    llegado: (r: Quien, mesas?: string[]) => {
      tocar(r, "llegado", { mesas });
      avisar(`${r.nombre}: ha llegado.`, { tono: "bien", boton: { texto: "Deshacer", hacer: () => void deshacer(r, "llegado") } });
    },
    /** Al cerrar el servicio: vinieron; si su hora ya pasó, además ya se han ido */
    vino: (r: Quien, seFueron: boolean) => tocar(r, "llegado", { seFueron }),
    noVino: (r: Quien) => {
      marcarPropia(r.id);
      tocar(r, "no_show");
      avisar(`${r.nombre}: no vino.`, { boton: { texto: "Deshacer", hacer: () => void deshacer(r, "no_show") } });
    },
    seHanIdo: (r: Quien) => {
      tocar(r, "se_han_ido");
      avisar(`${r.nombre}: mesa libre.`, { boton: { texto: "Deshacer", hacer: () => void deshacer(r, "se_han_ido") } });
    },
    devolver: (r: Quien) => hacer(() => devolverMesa({ tipo: r.tipo, id: r.id })),
    recuperar,
    recuperarA,
    /** Se quiso recuperar y no hay mesa a su hora */
    sinHueco,
    dejarSinRecuperar: () => setSinHueco(null),
    alargar: async (r: Quien, minutos: number) => {
      const ok = await hacer(() => alargarMesa({ tipo: r.tipo, id: r.id, minutos }));
      if (ok) avisar(`${r.nombre}: ${minutos} min más.`, { tono: "bien" });
      return ok;
    },
    fijar,
    /** Las bolitas del planning: más tiempo o más mesas (duración null = la normal) */
    estirar: (r: Quien, mesas: string[], duracion: number | null) => hacer(() => estirarReserva({ tipo: r.tipo, id: r.id, mesas, duracion })),
    /** Cambia de mesa dos reservas, una por otra */
    intercambiar: (a: Parameters<typeof intercambiarMesas>[0], b: Parameters<typeof intercambiarMesas>[1]) => hacer(() => intercambiarMesas(a, b)),
    /** Se quiso pasar a alguien ya sentado a una mesa donde siguen otros */
    choque,
    dejarChoque: () => setChoque(null),
    /** «No ha llegado aún»: vuelve a estar esperada (o, si aún no había salido del iPad, se olvida el toque) */
    esperada: (r: Quien) => deshacer(r, "llegado"),
  };
}

export type Acciones = ReturnType<typeof useAcciones>;
