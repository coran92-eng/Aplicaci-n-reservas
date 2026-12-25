"use client";

// Mover una reserva arrastrándola de una mesa a otra en el planning. En el iPad, manteniendo el dedo
// un momento (así se puede seguir deslizando la pantalla); con ratón, arrastrando. La hora no cambia.
import { createContext, useContext, useMemo, useRef, useState } from "react";
import { DndContext, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type Modifier } from "@dnd-kit/core";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { destinoAlSoltar, type Destino } from "@/lib/sala";
import { Ventana } from "./piezas";
import { BOTON_OK, BOTON_SECUNDARIO } from "./ui";
import type { Acciones } from "./useAcciones";

type D = Destino<PlanningReserva>;
type EnMano = { r: PlanningReserva; destino: D } | null;

const EnManoCtx = createContext<EnMano>(null);
const soloVertical: Modifier = ({ transform }) => ({ ...transform, x: 0 });

// El aviso en español sale abajo (Toasts): sin los mensajes en inglés de la librería
const nada = () => undefined;
const CALLADO = { onDragStart: nada, onDragOver: nada, onDragEnd: nada, onDragCancel: nada };

const bien = (d: D) => d.tipo === "libre" || d.tipo === "cambio";
const laMesa = (nombre: string) => nombre.replace(/^Mesas/, "las mesas").replace(/^Mesa/, "la mesa").replace(/^7/, "la 7");

function texto(d: D): string {
  switch (d.tipo) {
    case "igual":
      return "· llévala a otra mesa, o suéltala para estirarla";
    case "libre":
      return `→ ${d.nombre}`;
    case "cambio":
      return `→ ${d.nombre}, y ${d.con.nombre} a ${laMesa(d.suyo)}`;
    case "sentados":
      return `En ${laMesa(d.nombre)} aún están los de ${d.con.nombre}`;
    case "ocupada":
      return `Ocupada: ${d.quienes.map((x) => `${x.nombre} (${x.hora})`).join(" y ")}`;
    default:
      return "No caben en esa mesa";
  }
}

export function ZonaArrastrar({
  data,
  acciones,
  onCoger,
  onQuieta,
  onMovida,
  children,
}: {
  data: PlanningData;
  acciones: Acciones;
  /** Se empieza a mover una (fuera lo que hubiera a medias) */
  onCoger: () => void;
  /** Se ha levantado y soltado en su sitio: salen las bolitas para estirarla */
  onQuieta: (r: PlanningReserva) => void;
  /** Dónde se ven ya mientras se guarda (null = como estaban) */
  onMovida: (cambios: Record<string, string[]> | null) => void;
  children: React.ReactNode;
}) {
  const sensores = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
  );
  const [enMano, setEnMano] = useState<EnMano>(null);
  const [pregunta, setPregunta] = useState<{ r: PlanningReserva; d: Extract<D, { tipo: "cambio" }> } | null>(null);
  const datos = useRef(data);
  datos.current = data;

  const destino = (id: string, mesa: string | null): EnMano => {
    const { reservas, opciones, mesas } = datos.current;
    const r = reservas.find((x) => x.id === id);
    if (!r) return null;
    return { r, destino: mesa ? destinoAlSoltar(r, mesa, reservas, opciones, mesas) : { tipo: "igual" } };
  };

  const mover = async (r: PlanningReserva, mesas: string[], nombre: string) => {
    const antes = r.opcion?.mesas;
    onMovida({ [r.id]: mesas });
    if (!(await acciones.fijar(r, mesas))) return onMovida(null);
    acciones.avisar(`${r.nombre}: a ${laMesa(nombre)}.`, {
      tono: "bien",
      ms: 12000,
      boton: antes ? { texto: "Deshacer", hacer: () => void acciones.fijar(r, antes) } : undefined,
    });
  };

  const cambiar = async (r: PlanningReserva, d: Extract<D, { tipo: "cambio" }>) => {
    setPregunta(null);
    const [a, b] = [{ tipo: r.tipo, id: r.id }, { tipo: d.con.tipo, id: d.con.id }];
    onMovida({ [r.id]: d.mesas, [d.con.id]: d.suyas });
    if (!(await acciones.intercambiar({ ...a, mesas: d.mesas }, { ...b, mesas: d.suyas }))) return onMovida(null);
    acciones.avisar(`${r.nombre}: a ${laMesa(d.nombre)}. ${d.con.nombre}: a ${laMesa(d.suyo)}.`, {
      tono: "bien",
      ms: 12000,
      boton: { texto: "Deshacer", hacer: () => void acciones.intercambiar({ ...a, mesas: r.opcion!.mesas }, { ...b, mesas: d.con.opcion!.mesas }) },
    });
  };

  const soltar = (m: EnMano) => {
    setEnMano(null);
    if (!m) return;
    const { r, destino: d } = m;
    if (d.tipo === "igual") onQuieta(r);
    else if (d.tipo === "libre") void mover(r, d.mesas, d.nombre);
    else if (d.tipo === "cambio") setPregunta({ r, d });
    else acciones.avisar(`${r.nombre} se queda donde estaba. ${texto(d)}.`, { tono: "mal" });
  };

  return (
    <EnManoCtx.Provider value={enMano}>
      <DndContext
        sensors={sensores}
        collisionDetection={pointerWithin}
        modifiers={[soloVertical]}
        accessibility={{ announcements: CALLADO, screenReaderInstructions: { draggable: "Para cambiarla de mesa, mantén pulsado y arrastra." } }}
        // Cerca del borde de la pantalla, baja o sube despacio para llegar a la otra planta (solo la página, no el cuadrante)
        autoScroll={{ threshold: { x: 0, y: 0.1 }, acceleration: 6, canScroll: (el) => el === document.scrollingElement }}
        onDragStart={(e) => {
          navigator.vibrate?.(15);
          onCoger();
          setEnMano(destino(String(e.active.id), null));
        }}
        onDragOver={(e) => setEnMano(destino(String(e.active.id), e.over ? String(e.over.id) : null))}
        onDragCancel={() => setEnMano(null)}
        onDragEnd={(e) => soltar(destino(String(e.active.id), e.over ? String(e.over.id) : null))}
      >
        {children}
      </DndContext>

      {enMano && (
        <p
          data-arrastrando
          className={`pointer-events-none fixed inset-x-0 top-16 z-[70] mx-auto w-fit max-w-[92vw] rounded-2xl px-5 py-3 text-center text-xl font-bold text-white shadow-2xl ${
            enMano.destino.tipo === "libre" ? "bg-libre-texto" : enMano.destino.tipo === "cambio" ? "bg-cdm-cobre" : enMano.destino.tipo === "igual" ? "bg-cdm-tinta" : "bg-tarde-fuerte"
          }`}
        >
          {enMano.r.hora} · {enMano.r.nombre} ({enMano.r.personas}) <span className="whitespace-nowrap">{texto(enMano.destino)}</span>
        </p>
      )}

      {pregunta && (
        <Ventana titulo="¿Las cambio una por otra?" onCerrar={() => setPregunta(null)} ancho="sm:max-w-lg" fija>
          <ul className="space-y-1 text-lg text-cdm-tinta">
            {[
              { x: pregunta.r, a: pregunta.d.nombre },
              { x: pregunta.d.con, a: pregunta.d.suyo },
            ].map(({ x, a }) => (
              <li key={x.id}>
                <b>{x.nombre}</b> ({x.hora}, {x.personas} p): de {laMesa(x.opcion!.nombre)} a <b>{laMesa(a)}</b>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => void cambiar(pregunta.r, pregunta.d)} className={`${BOTON_OK} mt-4 min-h-14 w-full text-lg`}>
            Sí, cambiarlas
          </button>
          <button type="button" onClick={() => setPregunta(null)} className={`${BOTON_SECUNDARIO} mt-3 min-h-14 w-full text-lg`}>
            Dejarlas como están
          </button>
        </Ventana>
      )}
    </EnManoCtx.Provider>
  );
}

/** La fila de una mesa: aquí se puede soltar. Se ilumina con todas las mesas que ocuparía la reserva. */
export function FilaMesa({
  mesa,
  className,
  style,
  onHueco,
  children,
}: {
  mesa: string;
  className: string;
  style: React.CSSProperties;
  /** Se ha tocado un sitio vacío, a tantos píxeles del principio de la fila */
  onHueco?: (x: number) => void;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: mesa });
  const enMano = useContext(EnManoCtx);
  const d = enMano?.destino;
  const marca = !d || d.tipo === "igual" ? "" : bien(d) && "mesas" in d && d.mesas.includes(mesa) ? (d.tipo === "libre" ? "bg-libre-fondo" : "bg-llega-fondo") : isOver && !bien(d) ? "bg-tarde-fondo" : "";
  return (
    <div
      ref={setNodeRef}
      data-fila={mesa}
      className={`${className} ${marca} ${onHueco ? "cursor-cell" : ""}`}
      style={style}
      onClick={(e) => e.target === e.currentTarget && onHueco?.(e.clientX - e.currentTarget.getBoundingClientRect().left)}
    >
      {children}
    </div>
  );
}

/** La barra de una reserva: se toca para abrirla y se mantiene para moverla. */
export function BarraReserva({
  r,
  fija,
  className,
  style,
  ...resto
}: { r: PlanningReserva; /** No se puede mover (día pasado, ya se han ido…) */ fija: boolean } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const { setNodeRef, listeners, transform, isDragging } = useDraggable({ id: r.id, disabled: fija });
  const estilo = useMemo(
    () => ({ ...style, WebkitTouchCallout: "none" as const, ...(transform ? { transform: `translate3d(0, ${transform.y}px, 0)` } : {}) }),
    [style, transform],
  );
  return (
    <button
      ref={setNodeRef}
      type="button"
      data-reserva={r.id}
      className={`${className} touch-manipulation select-none ${isDragging ? "!z-30 cursor-grabbing opacity-90 !shadow-2xl ring-4 ring-cdm-cobre" : fija ? "" : "cursor-grab"}`}
      style={estilo}
      onContextMenu={(e) => e.preventDefault()}
      {...(fija ? {} : listeners)}
      {...resto}
    />
  );
}
