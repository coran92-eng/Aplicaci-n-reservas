"use client";

// Crear tocando un hueco del planning y estirar con las bolitas, como en el calendario del móvil:
// a la derecha, más tiempo; arriba y abajo, más mesas. La hora de llegada de una reserva no se toca
// aquí (hay que avisar al cliente): se cambia desde su ficha.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Armchair, Check, Minus, Plus, X } from "lucide-react";
import { crearEnHueco, sentarSinReserva } from "@/actions/motor";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { duracionPorHora, hhmm, minutos, numerosMesas } from "@/lib/motor";
import { alCuarto, destinoAlSoltar, duracionTexto, estirarMesas, quienesHay, type Trozo } from "@/lib/sala";
import { CAMPO } from "./CambiarReserva";
import { esperarPropia, marcarPropia } from "./propias";
import { BOTON_OK, BOTON_SUAVE } from "./ui";
import type { Acciones } from "./useAcciones";

/** Con menos de esto por delante, los de un hueco tocado «ahora» ya están en la puerta. */
const YA_ESTAN = 10;
const MIN_DURACION = 30;
/** Con menos arrastre que esto (en minutos) la bolita no cambia nada: ha sido un temblor del dedo */
const TEMBLOR = 6;
/** Lo que tapa el panel de arriba: la reserva se baja hasta que se vea entera */
const TAPADO = 250;

export type Hueco = Trozo & { personas: number };
type Editando = { tipo: "nueva"; h: Hueco } | { tipo: "reserva"; r: PlanningReserva };
type Lado = "derecha" | "arriba" | "abajo" | "todo";

const nombreMesas = (mesas: string[]) =>
  mesas.join() === "7A,7B" ? "7 entera" : mesas[0] === "7A" ? "7 · A" : mesas[0] === "7B" ? "7 · B" : `${mesas.length > 1 ? "Mesas" : "Mesa"} ${numerosMesas(mesas)}`;

/** Dónde cae un hueco tocado: su cuarto de hora, sin pasarse del horario; hoy, nunca antes de ahora. */
export function huecoEn(mesa: string, minuto: number, data: PlanningData, ahoraMin: number | null): Hueco {
  const primero = 8 * 60 + 30;
  const ultimo = 24 * 60 + 45;
  let inicio = Math.min(ultimo, Math.max(primero, alCuarto(minuto, "antes")));
  if (ahoraMin !== null && inicio < ahoraMin + YA_ESTAN) inicio = Math.floor(ahoraMin / 5) * 5;
  return { mesas: [mesa], inicio, duracion: duracionPorHora(hhmm(inicio), data.duraciones), personas: 2 };
}

export function Estirar({
  data,
  ahoraMin,
  editando,
  ini,
  fin,
  pxMin,
  acciones,
  onHueco,
  onCerrar,
}: {
  data: PlanningData;
  ahoraMin: number | null;
  editando: Editando;
  /** Lo que se ve del día, en minutos, y píxeles por minuto */
  ini: number;
  fin: number;
  pxMin: number;
  acciones: Acciones;
  onHueco: (h: Hueco) => void;
  onCerrar: () => void;
}) {
  const nueva = editando.tipo === "nueva";
  const r = editando.tipo === "reserva" ? editando.r : null;
  const personas = editando.tipo === "nueva" ? editando.h.personas : editando.r.personas;
  const { mesas: suyas, inicio: desde, duracion: dura } = editando.tipo === "nueva" ? editando.h : { ...editando.r, mesas: editando.r.opcion?.mesas ?? [] };
  const juntas = suyas.join();
  const base = useMemo<Trozo>(() => ({ mesas: juntas.split(","), inicio: desde, duracion: dura }), [juntas, desde, dura]);
  const [t, setT] = useState<Trozo>(base);
  const tRef = useRef(t);
  const poner = useCallback((x: Trozo) => {
    tRef.current = x;
    setT(x);
  }, []);
  const [moviendo, setMoviendo] = useState<Lado | null>(null);
  const agarre = useRef<{ lado: Lado; de: Trozo; dx: number; dy: number; fila: number } | null>(null);
  // Si cambia por otro lado (se guarda, la mueve otro iPad…), se pinta donde está de verdad
  useEffect(() => {
    if (!agarre.current) poner(base);
  }, [base, poner]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => e.key === "Escape" && onCerrar();
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);

  // ── Sitio en la pantalla: se mide en las filas del cuadrante ──
  const marco = useRef<HTMLDivElement>(null);
  const [caja, setCaja] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const filas = useCallback(() => {
    const lienzo = marco.current?.parentElement;
    return data.mesas.map((m) => lienzo?.querySelector<HTMLElement>(`[data-fila="${m}"]`)?.getBoundingClientRect() ?? null);
  }, [data.mesas]);
  useLayoutEffect(() => {
    const medir = () => {
      const lienzo = marco.current?.parentElement?.getBoundingClientRect();
      const fs = filas();
      const a = fs[data.mesas.indexOf(t.mesas[0])];
      const b = fs[data.mesas.indexOf(t.mesas[t.mesas.length - 1])];
      if (!lienzo || !a || !b) return setCaja(null);
      const x0 = Math.max(t.inicio, ini), x1 = Math.min(t.inicio + t.duracion, fin);
      setCaja({ left: a.left - lienzo.left + (x0 - ini) * pxMin + 1, top: a.top - lienzo.top + 4, width: Math.max((x1 - x0) * pxMin - 2, 24), height: b.bottom - a.top - 8 });
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [t, ini, fin, pxMin, data.mesas, filas]);

  const colocada = useRef(false);
  useEffect(() => {
    if (!caja || colocada.current) return;
    colocada.current = true;
    const arriba = marco.current?.getBoundingClientRect().top ?? TAPADO;
    if (arriba < TAPADO) window.scrollBy({ top: arriba - TAPADO, behavior: "smooth" });
  }, [caja]);

  // ── ¿Se puede? ──
  const antes = useMemo(() => new Set(r ? quienesHay(base, data.reservas, r.id).map((x) => x.id) : []), [r, base, data.reservas]);
  const estorban = quienesHay(t, data.reservas, r?.id).filter((x) => !antes.has(x.id));
  const max = data.opciones.find((o) => o.mesas.length === t.mesas.length && o.mesas.every((m) => t.mesas.includes(m)))?.max ?? 99;
  const justos = personas > max;
  const otra = estorban[0];
  const problema = otra ? (otra.estado === "llegado" ? `Ahí están sentados los de ${otra.nombre}, hasta las ${hhmm(otra.inicio + otra.duracion)}` : `Choca con ${otra.nombre} (${otra.hora}–${hhmm(otra.inicio + otra.duracion)})`) : null;
  const seguidas = t.mesas.every((m, i) => i === 0 || data.mesas.indexOf(m) === data.mesas.indexOf(t.mesas[i - 1]) + 1);
  const resumen = `${nombreMesas(t.mesas)} · ${hhmm(t.inicio)}–${hhmm(t.inicio + t.duracion)} (${duracionTexto(t.duracion)})`;

  // ── Bolitas ──
  const filaDe = (y: number) => {
    let mejor = -1, dist = Infinity;
    filas().forEach((f, i) => {
      if (!f) return;
      const d = y < f.top ? f.top - y : y > f.bottom ? y - f.bottom : 0;
      if (d < dist) [mejor, dist] = [i, d];
    });
    return mejor;
  };
  const minutoDe = (x: number) => {
    const f = filas().find(Boolean);
    return f ? ini + (x - f.left) / pxMin : ini;
  };
  const coger = (lado: Lado) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    // El dedo casi nunca cae en el centro de la bolita: cuenta lo que se mueve, no dónde está
    const de = tRef.current;
    const borde = filas()[data.mesas.indexOf(de.mesas[lado === "abajo" ? de.mesas.length - 1 : 0])];
    agarre.current = {
      lado,
      de,
      dx: minutoDe(e.clientX) - (lado === "derecha" ? de.inicio + de.duracion : de.inicio),
      dy: borde ? e.clientY - (borde.top + borde.bottom) / 2 : 0,
      fila: filaDe(e.clientY),
    };
    setMoviendo(lado);
  };
  const mover = (e: React.PointerEvent) => {
    const g = agarre.current;
    if (!g) return;
    const { de } = g;
    const orden = data.mesas;
    if (g.lado === "derecha") {
      const salia = de.inicio + de.duracion;
      const minuto = minutoDe(e.clientX) - g.dx;
      if (Math.abs(minuto - salia) < TEMBLOR) return poner(de);
      // Quien ya está sentado no puede haberse ido antes de ahora
      const minimo = Math.max((r ? minutos(r.hora) : de.inicio) + MIN_DURACION, r?.estado === "llegado" && ahoraMin !== null ? alCuarto(ahoraMin, "antes") + 15 : 0);
      const hasta = Math.max(minimo, Math.min(Math.max(fin, salia), alCuarto(minuto)));
      poner({ ...de, duracion: Math.min(600, hasta - de.inicio) });
    } else if (g.lado === "todo") {
      const h = huecoEn(de.mesas[0], minutoDe(e.clientX) - g.dx + 7, data, ahoraMin);
      const normal = de.duracion === duracionPorHora(hhmm(de.inicio), data.duraciones);
      const primera = Math.max(0, orden.indexOf(de.mesas[0]) + filaDe(e.clientY) - g.fila);
      const mesas = orden.slice(primera, primera + de.mesas.length);
      const vale = data.opciones.some((o) => o.mesas.join() === mesas.join());
      poner({ mesas: vale ? mesas : tRef.current.mesas, inicio: h.inicio, duracion: normal ? h.duracion : de.duracion });
    } else {
      const fija = orden.indexOf(g.lado === "abajo" ? de.mesas[0] : de.mesas[de.mesas.length - 1]);
      const i = filaDe(e.clientY - g.dy);
      poner({ ...de, mesas: estirarMesas(fija, g.lado === "abajo" ? Math.max(fija, i) : Math.min(fija, i), orden, data.opciones) });
    }
  };
  const soltar = () => {
    const g = agarre.current;
    agarre.current = null;
    if (!g) return;
    const x = tRef.current;
    const igual = x.inicio === g.de.inicio && x.duracion === g.de.duracion && x.mesas.join() === g.de.mesas.join();
    if (editando.tipo === "nueva") {
      setMoviendo(null);
      onHueco({ ...editando.h, ...x });
      return;
    }
    const quien = editando.r;
    if (igual || problema) {
      if (!igual) acciones.avisar(`${quien.nombre} se queda como estaba. ${problema}.`, { tono: "mal" });
      poner(g.de);
      setMoviendo(null);
      return;
    }
    // La duración se cuenta desde la hora de la reserva, aunque hayan llegado antes. Si solo se tocan
    // las mesas, el tiempo se queda como estaba (también si se están pasando de hora).
    const cita = minutos(quien.hora);
    const guardada = (salida: number) => (salida - cita === duracionPorHora(quien.hora, data.duraciones) ? null : salida - cita);
    const salida = g.lado === "derecha" ? x.inicio + x.duracion : quien.finPrevisto;
    void acciones.estirar(quien, x.mesas, guardada(salida)).then((ok) => {
      setMoviendo(null);
      if (!ok) return poner(g.de);
      acciones.avisar(`${quien.nombre}: ${nombreMesas(x.mesas)}, hasta las ${hhmm(salida)}.`, {
        tono: "bien",
        ms: 12000,
        boton: { texto: "Deshacer", hacer: () => void acciones.estirar(quien, g.de.mesas, guardada(quien.finPrevisto)) },
      });
    });
  };
  const deGesto = (lado: Lado) => ({ onPointerDown: coger(lado), onPointerMove: mover, onPointerUp: soltar, onPointerCancel: soltar });
  const bola = (lado: Lado, sitio: string, nombre: string) => (
    <span
      role="slider"
      aria-label={nombre}
      aria-valuenow={lado === "derecha" ? t.duracion : t.mesas.length}
      tabIndex={-1}
      data-bola={lado}
      className={`pointer-events-auto absolute flex h-11 w-11 cursor-grab touch-none items-center justify-center ${sitio}`}
      {...deGesto(lado)}
    >
      <span className={`h-5 w-5 rounded-full border-[3px] border-white shadow-md ${problema ? "bg-tarde-fuerte" : "bg-cdm-cobre"}`} />
    </span>
  );

  return (
    <>
      <div
        ref={marco}
        data-marco
        className={`absolute z-[4] rounded-lg ${caja ? "" : "invisible"} ${
          problema ? "border-[3px] border-tarde-fuerte bg-tarde-fondo/70" : nueva ? "border-[3px] border-dashed border-libre-fuerte bg-libre-fondo" : `border-[3px] border-cdm-cobre ${moviendo ? "bg-llega-fondo/60" : ""}`
        } ${nueva ? "cursor-move touch-none select-none" : "pointer-events-none"}`}
        style={caja ?? undefined}
        {...(nueva ? deGesto("todo") : {})}
      >
        {nueva && (
          <span className="pointer-events-none block truncate px-2 pt-0.5 text-sm font-bold leading-tight text-libre-texto">
            {hhmm(t.inicio)} Nueva
            <span className="block font-normal">{personas} p</span>
          </span>
        )}
        {/* Si acaba después de lo que se ve, la bolita se queda dentro para poder cogerla */}
        {bola("derecha", `${t.inicio + t.duracion >= fin ? "-right-[3px]" : "-right-[22px]"} top-1/2 -translate-y-1/2`, "Más o menos tiempo")}
        {seguidas && bola("arriba", "-top-[22px] left-1/2 -translate-x-1/2", "Más mesas hacia arriba")}
        {seguidas && bola("abajo", "-bottom-[22px] left-1/2 -translate-x-1/2", "Más mesas hacia abajo")}
      </div>

      {editando.tipo === "nueva" ? (
        <PanelNueva key="nueva" data={data} ahoraMin={ahoraMin} h={{ ...editando.h, ...t }} resumen={resumen} problema={problema} max={max} acciones={acciones} onHueco={onHueco} onCerrar={onCerrar} />
      ) : (
        <div data-panel className={`fixed inset-x-0 top-16 z-[55] mx-auto flex w-fit max-w-[94vw] items-center gap-3 rounded-2xl py-2 pl-5 pr-2 text-white shadow-2xl ${problema ? "bg-tarde-fuerte" : "bg-cdm-tinta"}`}>
          <p className="min-w-0 text-lg leading-tight">
            <b>{editando.r.nombre}</b> · {resumen}
            <span className="block text-base">{problema ?? (justos ? `Son ${personas} y ahí caben ${max}` : "Arrastra una bolita: a la derecha, más tiempo; arriba o abajo, más mesas.")}</span>
          </p>
          <button type="button" onClick={onCerrar} className="flex min-h-12 shrink-0 items-center gap-2 rounded-xl bg-white px-4 text-lg font-bold text-cdm-tinta">
            <Check className="h-5 w-5" aria-hidden="true" /> Listo
          </button>
        </div>
      )}
    </>
  );
}

/** Lo que falta para guardar una reserva creada en un hueco: cuántos son y, si se quiere, quién. */
function PanelNueva({
  data,
  ahoraMin,
  h,
  resumen,
  problema,
  max,
  acciones,
  onHueco,
  onCerrar,
}: {
  data: PlanningData;
  ahoraMin: number | null;
  h: Hueco;
  resumen: string;
  problema: string | null;
  max: number;
  acciones: Acciones;
  onHueco: (h: Hueco) => void;
  onCerrar: () => void;
}) {
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [notas, setNotas] = useState("");
  const [guardando, setGuardando] = useState(false);
  const yaEstan = ahoraMin !== null && h.inicio < ahoraMin + YA_ESTAN;

  /** Si con uno más ya no caben, se les junta la mesa de al lado (si está libre). */
  const cambiar = (personas: number) => {
    const p = Math.min(60, Math.max(1, personas));
    if (p <= max) return onHueco({ ...h, personas: p });
    const d = destinoAlSoltar({ id: "__nueva__", nombre: "", personas: p, estado: "confirmada", hora: "", inicio: h.inicio, duracion: h.duracion, opcion: null } as unknown as PlanningReserva, h.mesas[0], data.reservas, data.opciones, data.mesas);
    onHueco({ ...h, personas: p, ...(d.tipo === "libre" ? { mesas: d.mesas } : {}) });
  };

  const guardar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (problema || guardando) return;
    setGuardando(true);
    const hora = hhmm(h.inicio);
    const normal = duracionPorHora(hora, data.duraciones);
    esperarPropia(data.fecha, hora, h.personas); // apuntada aquí: que no suene como nueva
    let id: string | undefined;
    const ok = await acciones.hacer(async () => {
      const res = yaEstan
        ? await sentarSinReserva({ fecha: data.fecha, hora, personas: h.personas, mesas: h.mesas, nombre, duracion: h.duracion === normal ? undefined : h.duracion })
        : await crearEnHueco({ fecha: data.fecha, hora, personas: h.personas, mesas: h.mesas, duracion: h.duracion, nombre, telefono, notas });
      id = res.id;
      return res;
    }, (res) => {
      if (res.error !== "mesa_ocupada" || !res.ocupante) return false;
      acciones.avisar(`Ahí siguen sentados los de ${res.ocupante.nombre}. Si ya se han ido, márcalo en su reserva.`, { tono: "mal", ms: 12000 });
      return true;
    });
    setGuardando(false);
    if (!ok) return;
    if (id) marcarPropia(id);
    acciones.avisar(`${yaEstan ? "Sentados" : "Apuntada"}: ${nombre.trim() || (yaEstan ? "sin reserva" : "sin nombre")}, ${h.personas} p, ${resumen}.`, { tono: "bien", ms: 8000 });
    onCerrar();
  };

  const boton = "flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-cdm-linea bg-white text-cdm-tinta disabled:opacity-40";
  return (
    <form data-panel onSubmit={guardar} className={`fixed inset-x-0 top-16 z-[55] mx-auto w-[min(94vw,980px)] rounded-2xl border-2 bg-white p-3 shadow-2xl ${problema ? "border-tarde-fuerte" : "border-libre-fuerte"}`}>
      <div className="flex items-start gap-3">
        <p className="min-w-0 flex-1 text-lg leading-tight text-cdm-tinta">
          <b>{yaEstan ? "Sentar ahora" : "Reserva nueva"}</b> · {resumen}
          <span className={`block text-base ${problema ? "font-bold text-tarde-fuerte" : h.personas > max ? "font-bold text-llega-texto" : "text-cdm-gris"}`}>
            {problema ?? (h.personas > max ? `Son ${h.personas} y ahí caben ${max}: junta otra mesa con las bolitas o llévala a una más grande.` : "Arrástrala para cambiarla de sitio, o tira de las bolitas.")}
          </span>
        </p>
        <button type="button" onClick={onCerrar} className={`${BOTON_SUAVE} !px-3`} aria-label="Descartar">
          <X className="h-6 w-6" />
        </button>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" className={boton} onClick={() => cambiar(h.personas - 1)} disabled={h.personas <= 1} aria-label="Uno menos"><Minus className="h-6 w-6" /></button>
        <span className="min-w-20 text-center text-xl font-bold text-cdm-tinta" aria-live="polite">{h.personas} {h.personas === 1 ? "persona" : "personas"}</span>
        <button type="button" className={boton} onClick={() => cambiar(h.personas + 1)} aria-label="Uno más"><Plus className="h-6 w-6" /></button>
        <input value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder={yaEstan ? "Nombre (si quieres)" : "Nombre"} className={`${CAMPO} min-w-0 flex-1 basis-40`} aria-label="Nombre" />
        {!yaEstan && <input value={telefono} onChange={(e) => setTelefono(e.target.value)} type="tel" placeholder="Teléfono" className={`${CAMPO} min-w-0 flex-1 basis-36`} aria-label="Teléfono" />}
        {!yaEstan && <input value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Alergias, trona…" className={`${CAMPO} min-w-0 flex-1 basis-36`} aria-label="Notas" />}
        <button type="submit" disabled={Boolean(problema) || guardando} className={`${BOTON_OK} min-h-12 px-6 text-lg`}>
          {yaEstan ? <Armchair className="h-5 w-5" aria-hidden="true" /> : <Check className="h-5 w-5" aria-hidden="true" />} {yaEstan ? "Sentar" : "Guardar"}
        </button>
      </div>
    </form>
  );
}
