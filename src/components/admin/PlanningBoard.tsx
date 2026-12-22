"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, X, Plus, Armchair, AlertTriangle, Phone, Type, Clock, Map as MapaIcono, LayoutGrid, ClipboardList, Users, Check, Undo2 } from "lucide-react";
import { addDaysToDate, nowBarcelona } from "@/lib/utils";
import { duracionPorHora } from "@/lib/motor";
import { avisosDe, eur, menuCorto, minutosTarde, paisDe, senalADescontar, sinAvisosSistema } from "@/lib/sala";
import {
  apuntarReservaRapida,
  buscarDondeSentar,
  cambiarEstadoExterna,
  crearReservaExterna,
  deshacerApunte,
  devolverMesa,
  fijarMesas,
  guardarDetalles,
  marcarEstado,
  nombrarApunte,
  sentarSinReserva,
  terminarReserva,
  type SitioLibre,
} from "@/actions/motor";
import { BotonConfirmar, ChipsAvisos, FUENTE, etiquetaMesa, notasDe } from "@/components/admin/planning/comun";
import { VistaAhora } from "@/components/admin/planning/VistaAhora";
import { VistaPlano } from "@/components/admin/planning/VistaPlano";
import { HojaServicio } from "@/components/admin/planning/HojaServicio";
import { Buscador } from "@/components/admin/planning/Buscador";
import { BOTON_OK, BOTON_PELIGRO, BOTON_PRINCIPAL, BOTON_SECUNDARIO, BOTON_SUAVE, PROCEDENCIA, TARJETA } from "@/components/admin/planning/ui";

// ── Tipos que manda la página (todo serializable) ─────────────────────────────

export interface PlanningReserva {
  id: string;
  tipo: "app" | "externa";
  fuente: "app" | "thefork" | "walkin" | "telefono" | "whatsapp" | "otra";
  nombre: string;
  hora: string;
  inicio: number;
  duracion: number;
  personas: number;
  estado: string;
  notas: string | null;
  telefono: string | null;
  fijada: boolean;
  /** Grupo grande: va aparte, se valida y las mesas se ponen a mano */
  grande: boolean;
  /** Menú (p. ej. «Menú Navidad con bebida») */
  menu: string | null;
  /** Señal: sin_senal | pendiente | pagado */
  pago: "sin_senal" | "pendiente" | "pagado" | null;
  /** Importe de la señal en € */
  senal: number | null;
  /** Notas del bar (reservas de la web) */
  notasInternas: string | null;
  /** Idioma en que reservó en la web (es, ca, en) */
  idioma: string | null;
  opcion: { id: string; nombre: string; mesas: string[] } | null;
  /** Hora prevista de salida (minutos del servicio). `inicio + duracion` es lo que ocupa de verdad */
  finPrevisto: number;
  /** Minutos que se pasan de su hora los que siguen sentados (0 si no) */
  sobre: number;
  /** Ya se ha tocado «Se han ido» */
  terminada: boolean;
  /** El email de confirmación no le llegó al cliente */
  sinEmail: boolean;
  /** Cuándo se apuntó (ISO), para avisar de las nuevas */
  creada: string | null;
  /** Lo que sabemos de un cliente de la web que ya ha venido (null si es nuevo o no se sabe) */
  ficha: { visitas: number; noShows: number; notas: string | null; ultimaNota: string | null } | null;
  /** Grupo grande sin mesas: las que se proponen (la 7 entera si está libre) */
  sugerencia: { id: string; nombre: string; mesas: string[] } | null;
}

/** Reserva que ya no está en pie ese día (no vino o cancelada): se puede recuperar */
export interface PlanningCerrada {
  id: string;
  tipo: "app" | "externa";
  fuente: PlanningReserva["fuente"];
  nombre: string;
  hora: string;
  personas: number;
  estado: "cancelada" | "no_show";
  telefono: string | null;
}

export interface PlanningData {
  fecha: string;
  /** Día de servicio de ahora (hasta las 6:00 sigue siendo el de la noche anterior) */
  hoy: string;
  /** admin = panel completo; sala = camareros con PIN */
  rol: "admin" | "sala";
  arriba: boolean;
  bloqueoActivo: boolean;
  duraciones: { desayuno: number; comida: number; tarde: number; cena: number; noche: number };
  mesas: string[];
  opciones: { id: string; nombre: string; mesas: string[]; max: number; zona: "baja" | "arriba" }[];
  reservas: PlanningReserva[];
  /** Grupos grandes sin mesas puestas todavía */
  grandes: PlanningReserva[];
  /** Más de estas personas es grupo grande (Ajustes) */
  limiteGrupo: number;
  sinMesa: { personas: number; tramos: string[] }[];
  slots: string[];
  /** No vinieron y canceladas de ese día */
  cerradas: PlanningCerrada[];
  /** Nota del día para todo el turno («» si no hay) */
  nota: string;
  /** Hora de cierre de ese día, «HH:MM» */
  cierre: string;
}

// ── Utilidades ───────────────────────────────────────────────────────────────

// Botones: ver components/admin/planning/ui.ts (mismo aspecto en todo el panel de sala)
const BTN = BOTON_SECUNDARIO;
const BTN_MAIN = BOTON_PRINCIPAL;
const BTN_GHOST = BOTON_SUAVE;
const CAMPO =
  "rounded-xl border-2 border-cdm-linea bg-white px-3 py-2.5 text-base text-cdm-tinta placeholder:text-cdm-gris/70 focus:border-cdm-verde focus:outline-none";

const PX_MIN = 2; // 15 min = 30 px
const COL_MESA = 108; // ancho de la columna con el nombre de la mesa («Mesa 10» en una línea, también con letra grande)
const VISTAS = {
  manana: { label: "Mañana", ini: 8 * 60 + 30, fin: 16 * 60 + 30 },
  noche: { label: "Tarde y noche", ini: 16 * 60 + 30, fin: 25 * 60 + 45 },
  todo: { label: "Todo el día", ini: 8 * 60 + 30, fin: 25 * 60 + 45 },
} as const;
type Vista = keyof typeof VISTAS;

type Modo = "ahora" | "plano" | "planning" | "hoja";
const MODOS: { id: Modo; label: string; icono: typeof Clock; soloHoy?: boolean }[] = [
  { id: "ahora", label: "Ahora", icono: Clock, soloHoy: true },
  { id: "plano", label: "Plano", icono: MapaIcono },
  { id: "planning", label: "Planning", icono: LayoutGrid },
  { id: "hoja", label: "Hoja de servicio", icono: ClipboardList },
];

function hhmm(min: number) {
  const h = Math.floor(min / 60) % 24;
  return `${String(h).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

const MESAS_ARRIBA_UI = ["8", "9", "10", "11", "12", "13"];
const esArriba = (m: string) => MESAS_ARRIBA_UI.includes(m);

function fechaLarga(fecha: string) {
  const [y, m, d] = fecha.split("-").map(Number);
  const s = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const MENUS_SUGERIDOS = ["Carta", "Menú Navidad", "Menú Navidad con bebida", "Menú infantil", "Menú vegetariano"];

/**
 * Barra del planning: el color dice de dónde viene la reserva (web, TheFork, WhatsApp…) y el borde,
 * cómo está: rojo si va tarde, azul si ya están sentados, a rayas si está pendiente de validar.
 */
function colorBarra(r: PlanningReserva, tarde: number) {
  if (r.estado === "pendiente_aprobacion") return "border-2 border-dashed border-llega-borde bg-white text-llega-texto";
  const p = PROCEDENCIA[r.fuente];
  const borde =
    tarde > 0 ? "border-[3px] border-tarde-fuerte" : r.estado === "llegado" ? "border-[3px] border-sentado-fuerte" : `border-2 ${p.borde}`;
  return `${p.fondo} ${p.texto} ${borde}`;
}

const LEYENDA_PROCEDENCIA: [PlanningReserva["fuente"], string][] = [
  ["app", "Web"],
  ["thefork", "TheFork"],
  ["whatsapp", "WhatsApp"],
  ["telefono", "Teléfono o en el bar"],
  ["walkin", "Sin reserva"],
];

/**
 * Una reserva en varias mesas seguidas del planning (1+2, la 7 entera, 10+11…) se dibuja una sola
 * vez. Devuelve cuántas filas ocupa el tramo si la fila i es la primera del tramo; 0 si no lo es
 * (entonces la dibuja la fila de arriba). Un tramo nunca pasa de una planta a otra.
 */
function tramoDeFilas(r: PlanningReserva, i: number, mesas: string[]): number {
  const filas = (r.opcion?.mesas ?? []).map((m) => mesas.indexOf(m)).filter((x) => x >= 0).sort((a, b) => a - b);
  if (!filas.includes(i)) return 0;
  const seguida = (a: number, b: number) => b === a + 1 && esArriba(mesas[a]) === esArriba(mesas[b]);
  const pos = filas.indexOf(i);
  if (pos > 0 && seguida(filas[pos - 1], i)) return 0;
  let n = 1;
  while (pos + n < filas.length && seguida(filas[pos + n - 1], filas[pos + n])) n++;
  return n;
}

const leerLocal = (k: string) => {
  try {
    return window.localStorage.getItem(k);
  } catch {
    return null;
  }
};
const guardarLocal = (k: string, v: string) => {
  try {
    window.localStorage.setItem(k, v);
  } catch {
    /* sin almacenamiento: no pasa nada */
  }
};

type Aviso = { id: string; texto: string; tipo: "nueva" | "fuera" };

// ── Componente ───────────────────────────────────────────────────────────────

export function PlanningBoard({ data }: { data: PlanningData }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const esHoy = data.fecha === data.hoy;
  const ahoraMin = (() => {
    if (!esHoy) return null;
    const n = nowBarcelona();
    const m = n.getHours() * 60 + n.getMinutes();
    return n.getHours() < 6 ? m + 24 * 60 : m;
  })();

  // Franja con la que se abre: hoy, la del servicio en curso; otro día, la que tiene reservas
  // (si hay a mediodía y por la noche, el día entero, para que no se esconda ninguna).
  const CORTE = 16 * 60 + 30;
  const delDia = [...data.reservas, ...data.grandes];
  const nMediodia = delDia.filter((r) => r.inicio < CORTE).length;
  const nNoche = delDia.length - nMediodia;
  const vistaInicial: Vista = (() => {
    if (ahoraMin !== null) return ahoraMin < 16 * 60 ? "manana" : "noche";
    if (nMediodia && nNoche) return "todo";
    return nMediodia ? "manana" : "noche";
  })();
  const [vista, setVista] = useState<Vista>(vistaInicial);
  const [modo, setModo] = useState<Modo>(esHoy ? "ahora" : "planning");
  const [grande, setGrande] = useState(false);
  const [sel, setSel] = useState<PlanningReserva | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verAlta, setVerAlta] = useState(false);

  // Letra grande y la última pestaña, por iPad (si el navegador deja guardarlo)
  useEffect(() => {
    setGrande(leerLocal("cdm-letra-grande") === "1");
    const m = leerLocal("cdm-modo") as Modo | null;
    if (m && MODOS.some((x) => x.id === m) && (m !== "ahora" || esHoy)) setModo(m);
  }, [esHoy]);
  const cambiarModo = (m: Modo) => {
    setModo(m);
    guardarLocal("cdm-modo", m);
  };
  const cambiarGrande = () => {
    setGrande((g) => {
      guardarLocal("cdm-letra-grande", g ? "0" : "1");
      return !g;
    });
  };

  const sinSitio = data.reservas.filter((r) => !r.opcion);
  const { ini, fin } = VISTAS[vista];
  const ancho = (fin - ini) * PX_MIN;
  const horasEje = useMemo(() => {
    const out: number[] = [];
    for (let m = Math.ceil(ini / 60) * 60; m <= fin; m += 60) out.push(m);
    return out;
  }, [ini, fin]);

  const todas = [...data.reservas, ...data.grandes];
  const totalPersonas = todas.reduce((s, r) => s + r.personas, 0);
  const fueraDeFranja = todas.filter((r) => r.inicio + r.duracion <= ini || r.inicio >= fin);

  // ── Reservas nuevas y las que desaparecen entre un refresco y otro ──
  const conocidas = useRef<Map<string, PlanningReserva> | null>(null);
  const propias = useRef<Set<string>>(new Set());
  const [avisos, setAvisos] = useState<Aviso[]>([]);
  const [nuevas, setNuevas] = useState<Record<string, number>>({});
  const claveIds = todas.map((r) => r.id).join(",");
  useEffect(() => {
    const actual = new Map(todas.map((r) => [r.id, r]));
    const prev = conocidas.current;
    conocidas.current = actual;
    if (!prev) return;
    const nuevosAvisos: Aviso[] = [];
    const marcadas: Record<string, number> = {};
    for (const [id, r] of actual) {
      if (!prev.has(id) && r.fuente !== "walkin") {
        // Las que se acaban de apuntar en este iPad no avisan (ya se sabe), pero sí salen marcadas
        if (!propias.current.has(id)) {
          nuevosAvisos.push({ id: `n-${id}`, texto: `Nueva reserva · ${r.hora} · ${r.nombre} · ${r.personas} p · ${FUENTE[r.fuente]}`, tipo: "nueva" });
        }
        marcadas[id] = Date.now();
      }
    }
    for (const [id, r] of prev) {
      if (!actual.has(id) && !propias.current.has(id) && r.fuente !== "walkin") {
        nuevosAvisos.push({ id: `f-${id}`, texto: `Ya no está: ${r.hora} · ${r.nombre} (${r.personas} p). Cancelada o cambiada de día.`, tipo: "fuera" });
      }
    }
    if (nuevosAvisos.length) setAvisos((a) => [...a.filter((x) => !nuevosAvisos.some((n) => n.id === x.id)), ...nuevosAvisos].slice(-4));
    if (Object.keys(marcadas).length) setNuevas((n) => ({ ...n, ...marcadas }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [claveIds, data.fecha]);
  useEffect(() => {
    if (!avisos.length) return;
    const t = setTimeout(() => setAvisos((a) => a.slice(1)), 90 * 1000);
    return () => clearTimeout(t);
  }, [avisos]);
  const esNueva = (id: string) => nuevas[id] !== undefined && Date.now() - nuevas[id] < 10 * 60 * 1000;

  function hacer(fn: () => Promise<{ ok: boolean; error?: string }>, despues?: () => void) {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(
          res.error === "mesa_desconocida"
            ? "Esa mesa no existe."
            : res.error === "estado_cambiado"
              ? "Esa reserva ya había cambiado (cancelada o marcada desde otro sitio). Recargo."
              : res.error === "no_es_hoy"
                ? "Solo se puede liberar la mesa de una reserva de hoy."
                : `No se pudo guardar (${res.error ?? "error"}).`,
        );
        router.refresh();
        return;
      }
      despues?.();
      router.refresh();
    });
  }

  const estado = (r: PlanningReserva, e: "confirmada" | "llegado" | "no_show") => {
    if (e === "no_show") propias.current.add(r.id);
    hacer(() => marcarEstado({ tipo: r.tipo, id: r.id, estado: e }), () => setSel(null));
  };
  const terminar = (r: PlanningReserva) => hacer(() => terminarReserva({ tipo: r.tipo, id: r.id }), () => setSel(null));
  const sentar = (mesas: string[], personas: number) => {
    if (ahoraMin === null) return;
    const hora = hhmm(Math.floor(ahoraMin / 5) * 5);
    hacer(() => sentarSinReserva({ fecha: data.fecha, hora, personas, mesas }));
  };

  const modos = MODOS.filter((m) => !m.soloHoy || esHoy);

  return (
    <div className={`px-4 pb-28 pt-4 max-w-[1400px] mx-auto print:p-0 ${grande ? "text-[17px]" : ""}`}>
      {/* Cabecera: día y navegación */}
      <div className="mb-4 flex items-center justify-between gap-2 print:hidden">
        <Link
          href={`/admin/planning/${addDaysToDate(data.fecha, -1)}`}
          className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-cdm-linea bg-white text-cdm-tinta hover:border-cdm-gris"
          aria-label="Día anterior"
        >
          <ChevronLeft className="h-6 w-6" />
        </Link>
        <div className="text-center">
          {esHoy ? (
            <p className="mx-auto mb-1 w-fit rounded-full bg-cdm-cobre px-3 py-0.5 text-sm font-bold text-white">Hoy</p>
          ) : (
            <Link href="/admin/planning" className="mx-auto mb-1 block w-fit rounded-full border-2 border-cdm-cobre px-3 py-0.5 text-sm font-bold text-cdm-cobre hover:bg-cdm-cobre hover:text-white">
              Ir a hoy
            </Link>
          )}
          <h1 className="text-xl font-bold text-cdm-tinta sm:text-2xl">{fechaLarga(data.fecha)}</h1>
          <p className="mt-1 flex items-center justify-center gap-2 text-base text-cdm-gris">
            <span className="font-bold text-cdm-tinta">{todas.length}</span> {todas.length === 1 ? "reserva" : "reservas"}
            <span aria-hidden="true">·</span>
            <Users className="h-4 w-4" aria-hidden="true" />
            <span className="font-bold text-cdm-tinta">{totalPersonas}</span> personas
          </p>
          {nMediodia > 0 && nNoche > 0 && (
            <p className="mt-1 text-sm text-cdm-gris">
              Mediodía <span className="font-bold text-cdm-tinta">{nMediodia}</span> · Tarde y noche <span className="font-bold text-cdm-tinta">{nNoche}</span>
            </p>
          )}
        </div>
        <Link
          href={`/admin/planning/${addDaysToDate(data.fecha, 1)}`}
          className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-cdm-linea bg-white text-cdm-tinta hover:border-cdm-gris"
          aria-label="Día siguiente"
        >
          <ChevronRight className="h-6 w-6" />
        </Link>
      </div>

      {/* Pestañas, buscador y letra grande */}
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex flex-wrap gap-1 rounded-2xl border-2 border-cdm-linea bg-white p-1" role="tablist" aria-label="Vista del planning">
          {modos.map((m) => {
            const Icono = m.icono;
            const activo = modo === m.id;
            return (
              <button
                key={m.id}
                role="tab"
                aria-selected={activo}
                onClick={() => cambiarModo(m.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3 font-bold ${grande ? "h-14 text-lg" : "h-12 text-base"} ${activo ? "bg-cdm-verde text-cdm-crema shadow-sm" : "text-cdm-tinta hover:bg-cdm-crema"}`}
              >
                <Icono className="h-5 w-5" aria-hidden="true" />
                {m.label}
              </button>
            );
          })}
        </div>
        <Buscador reservas={todas} onAbrir={setSel} />
        <span className="flex-1" />
        <button
          type="button"
          onClick={cambiarGrande}
          aria-pressed={grande}
          className={`${BTN} ${grande ? "!border-cdm-verde !bg-cdm-verde !text-cdm-crema" : ""}`}
          title="Letra grande"
        >
          <Type className="h-5 w-5" aria-hidden="true" /> Letra grande
        </button>
        {(modo === "planning" || modo === "ahora") && (
          <button
            type="button"
            className={verAlta ? BTN : `${BTN} !border-cdm-cobre !text-cdm-cobre hover:!bg-cdm-crema`}
            onClick={() => setVerAlta((v) => !v)}
            aria-expanded={verAlta}
          >
            <Plus className="h-5 w-5" aria-hidden="true" /> {verAlta ? "Cerrar" : "Apuntar reserva"}
          </button>
        )}
      </div>

      {!data.bloqueoActivo && modo !== "hoja" && (
        <p className="mb-3 rounded-xl border-2 border-llega-borde bg-llega-fondo px-4 py-3 text-base text-llega-texto print:hidden">
          El bloqueo de la reserva online está apagado (Ajustes): la web acepta reservas aunque no haya mesa.
        </p>
      )}

      {modo !== "hoja" && data.grandes.length > 0 && (
        <div className="mb-4 rounded-2xl border-2 border-cdm-cobre bg-white p-4">
          <p className="flex items-center gap-2 text-lg font-bold text-cdm-tinta">
            <Users className="h-5 w-5 text-cdm-cobre" aria-hidden="true" /> Grupos grandes · mesas a mano
            <span className="rounded-full bg-cdm-cobre px-2 py-0.5 text-sm text-white">{data.grandes.length}</span>
          </p>
          <p className="mb-3 mt-1 text-base text-cdm-gris">
            Más de {data.limiteGrupo} personas: no los coloca el sistema. Valídalos y ponles las mesas tocándolos; hasta entonces no ocupan sitio.
          </p>
          <div className="flex flex-wrap gap-2">
            {data.grandes.map((r) => (
              <button key={r.id} onClick={() => setSel(r)} className="min-h-11 rounded-xl border-2 border-cdm-cobre/50 bg-cdm-crema px-3 py-2 text-base font-bold text-cdm-tinta hover:border-cdm-cobre">
                {r.hora} · {r.nombre} · {r.personas}p · {FUENTE[r.fuente]}
                {r.estado === "pendiente_aprobacion" ? " · por validar" : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {modo !== "hoja" && sinSitio.length > 0 && (
        <div className="mb-4 rounded-2xl border-2 border-tarde-borde bg-tarde-fondo p-4">
          <p className="flex items-center gap-2 text-lg font-bold text-tarde-texto">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" /> Sin mesa
            <span className="rounded-full bg-tarde-fuerte px-2 py-0.5 text-sm text-white">{sinSitio.length}</span>
          </p>
          <p className="mb-3 mt-1 text-base text-tarde-texto">
            Con las mesas de hoy no caben. Tócala para sentarla a mano (silla extra, barra…) o cambia la hora con el cliente.
          </p>
          <div className="flex flex-wrap gap-2">
            {sinSitio.map((r) => (
              <button key={r.id} onClick={() => setSel(r)} className="min-h-11 rounded-xl border-2 border-tarde-borde bg-white px-3 py-2 text-base font-bold text-tarde-texto">
                {r.hora} · {r.nombre} · {r.personas}p · {FUENTE[r.fuente]}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="mb-3 rounded-xl border-2 border-tarde-borde bg-tarde-fondo px-4 py-3 text-base font-bold text-tarde-texto print:hidden" role="alert">{error}</p>}

      {verAlta && (modo === "planning" || modo === "ahora") && <AltaExterna data={data} onDone={() => { setVerAlta(false); router.refresh(); }} />}

      {modo === "ahora" && ahoraMin !== null && (
        <>
          <VistaAhora
            data={data}
            ahoraMin={ahoraMin}
            grande={grande}
            nuevas={nuevas}
            pending={pending}
            onAbrir={setSel}
            onEstado={(r, e) => estado(r, e)}
            onTerminar={terminar}
            onSentar={sentar}
            extra={<DondeSentar data={data} esHoy={esHoy} onPropia={(id) => propias.current.add(id)} />}
          />
        </>
      )}

      {modo === "plano" && (
        <VistaPlano
          data={data}
          ahoraMin={ahoraMin}
          horaInicial={nMediodia > nNoche ? "13:30" : "20:30"}
          grande={grande}
          pending={pending}
          onAbrir={setSel}
          onSentar={sentar}
        />
      )}

      {modo === "hoja" && (
        <HojaServicio
          data={data}
          fechaTexto={fechaLarga(data.fecha)}
          turnoInicial={ahoraMin !== null ? (ahoraMin < CORTE ? "mediodia" : "noche") : nMediodia && nNoche ? "todo" : nMediodia ? "mediodia" : "noche"}
        />
      )}

      {modo === "planning" && (
        <>
      {/* Controles */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(Object.keys(VISTAS) as Vista[]).map((v) => (
          <button
            key={v}
            onClick={() => setVista(v)}
            aria-pressed={vista === v}
            className={`min-h-11 rounded-full border-2 px-4 text-base font-bold ${vista === v ? "border-cdm-verde bg-cdm-verde text-cdm-crema" : "border-cdm-linea bg-white text-cdm-tinta hover:border-cdm-gris"}`}
          >
            {VISTAS[v].label}
          </button>
        ))}
      </div>

      {vista !== "todo" && fueraDeFranja.length > 0 && (
        <p className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border-2 border-cdm-cobre bg-white px-4 py-3 text-base text-cdm-tinta" role="status">
          <span>
            <span className="font-bold">
              {fueraDeFranja.length} {fueraDeFranja.length === 1 ? "reserva" : "reservas"} {vista === "noche" ? "de mediodía" : "de la tarde y la noche"}
            </span>{" "}
            no {fueraDeFranja.length === 1 ? "sale" : "salen"} en esta franja.
          </span>
          <button type="button" className={BTN} onClick={() => setVista("todo")}>Ver todo el día</button>
        </p>
      )}

      <DondeSentar data={data} esHoy={esHoy} onPropia={(id) => propias.current.add(id)} />

      {/* Leyenda: el color dice de dónde viene la reserva; el borde, cómo está */}
      <div className="mt-4 space-y-2 text-sm text-cdm-tinta">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-bold">De dónde viene:</span>
          {LEYENDA_PROCEDENCIA.map(([f, texto]) => (
            <span key={f} className="inline-flex items-center gap-1.5">
              <span className={`h-4 w-6 rounded border-2 ${PROCEDENCIA[f].fondo} ${PROCEDENCIA[f].borde}`} />
              {texto}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-bold">Cómo está:</span>
          <span className="inline-flex items-center gap-1.5"><span className="h-4 w-6 rounded border-[3px] border-tarde-fuerte bg-white" />⏰ Va tarde</span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-4 w-6 rounded border-[3px] border-sentado-fuerte bg-white" />
            <Armchair className="h-4 w-4 text-sentado-fuerte" aria-hidden="true" /> Sentados
          </span>
          <span className="inline-flex items-center gap-1.5"><span className="h-4 w-6 rounded border-2 border-dashed border-llega-borde bg-white" />Pendiente de validar</span>
          {esHoy && <span className="inline-flex items-center gap-1.5"><span className="h-4 w-1 rounded bg-cdm-cobre" />Ahora</span>}
        </div>
      </div>

      {/* Cuadrante: mesas × horas */}
      <div className={`mt-2 overflow-x-auto ${TARJETA}`}>
        <div style={{ width: ancho + COL_MESA }} className="relative">
          {/* Eje de horas */}
          <div className="sticky top-0 z-10 flex border-b-2 border-cdm-linea bg-white">
            <div className="shrink-0" style={{ width: COL_MESA }} />
            <div className="relative h-9" style={{ width: ancho }}>
              {horasEje.map((m) => (
                <span key={m} className="absolute top-2 -translate-x-1/2 text-sm font-bold text-cdm-gris" style={{ left: (m - ini) * PX_MIN }}>
                  {hhmm(m)}
                </span>
              ))}
            </div>
          </div>

          {data.mesas.map((mesa, i) => {
            const arriba = esArriba(mesa);
            const primeraDeZona = i === 0 || esArriba(data.mesas[i - 1]) !== arriba;
            const alto = grande ? 64 : 48; // alto de la fila (h-16 / h-12), más 1 px de borde
            // Una reserva en varias mesas seguidas se dibuja una sola vez: en la primera fila, ocupando todas.
            const barras = data.reservas
              .filter((r) => r.opcion?.mesas.includes(mesa) && r.inicio + r.duracion > ini && r.inicio < fin)
              .map((r) => ({ r, filas: tramoDeFilas(r, i, data.mesas) }))
              .filter((b) => b.filas > 0);
            return (
              <div key={mesa}>
                {primeraDeZona && (
                  arriba ? (
                    <div className="border-y-2 border-cdm-arribaFuerte bg-cdm-arribaFuerte/70 px-3 py-2" style={{ width: COL_MESA + ancho }}>
                      <span className="sticky left-3">
                        <span className="text-base font-bold text-cdm-tinta">Planta de arriba</span>
                        <span className="ml-2 text-sm text-cdm-gris">se usa cuando abajo no hay sitio</span>
                      </span>
                    </div>
                  ) : (
                    <div className="border-b-2 border-cdm-linea bg-cdm-crema px-3 py-2" style={{ width: COL_MESA + ancho }}>
                      <span className="sticky left-3 text-base font-bold text-cdm-tinta">Planta baja</span>
                    </div>
                  )
                )}
                <div className={`flex border-b ${arriba ? "border-cdm-arribaFuerte bg-cdm-arriba" : "border-cdm-linea/70 bg-white"}`}>
                  <div
                    className={`shrink-0 whitespace-nowrap px-3 py-2 font-bold sticky left-0 z-[5] border-r-2 ${grande ? "text-lg" : "text-base"} ${arriba ? "bg-cdm-arriba border-cdm-arribaFuerte text-cdm-tinta" : "bg-white border-cdm-linea text-cdm-tinta"}`}
                    style={{ width: COL_MESA }}
                  >
                    {etiquetaMesa(mesa)}
                  </div>
                  <div className={`relative ${grande ? "h-16" : "h-12"}`} style={{ width: ancho }}>
                    {horasEje.map((m) => (
                      <span key={m} className="absolute top-0 bottom-0 w-px bg-cdm-linea/70" style={{ left: (m - ini) * PX_MIN }} />
                    ))}
                    {ahoraMin !== null && ahoraMin >= ini && ahoraMin <= fin && (
                      <span className="absolute top-0 bottom-0 w-1 -translate-x-1/2 rounded-full bg-cdm-cobre z-[2]" style={{ left: (ahoraMin - ini) * PX_MIN }} />
                    )}
                    {barras.map(({ r, filas }) => {
                      const left = (Math.max(r.inicio, ini) - ini) * PX_MIN;
                      const right = (Math.min(r.inicio + r.duracion, fin) - ini) * PX_MIN;
                      const w = Math.max(right - left - 2, 24);
                      const corta = w < 190;
                      const notasTxt = notasDe(r);
                      const av = avisosDe([r.notas, sinAvisosSistema(r.notasInternas), r.menu]);
                      const pais = paisDe(r.telefono, r.idioma);
                      const descontar = senalADescontar(r.pago, r.senal);
                      const tarde = minutosTarde(r.estado, r.inicio, ahoraMin);
                      const varias = r.opcion && r.opcion.mesas.length > 1;
                      const linea2 = [
                        `${r.personas} p`,
                        varias ? `Mesas ${r.opcion!.mesas.join("+")}` : null,
                        r.menu ? menuCorto(r.menu) : null,
                        av.vegetariano ? "🌱" : null,
                        av.celebracion ? "🎂" : null,
                        pais,
                        filas === 1 && notasTxt ? `📝 ${notasTxt}` : null,
                        r.fuente === "thefork" || r.fuente === "whatsapp" || r.fuente === "telefono" || r.fuente === "otra" ? FUENTE[r.fuente] : null,
                      ].filter(Boolean).join(" · ");
                      return (
                        <button
                          key={r.id}
                          onClick={() => setSel(r)}
                          className={`absolute top-1 z-[3] flex flex-col justify-center rounded-lg px-2 text-left leading-tight overflow-hidden shadow-sm ${grande ? "text-base" : "text-sm"} ${colorBarra(r, tarde)} ${esNueva(r.id) ? "ring-2 ring-fuchsia-500 ring-offset-1" : ""}`}
                          style={{ left: left + 1, width: w, height: filas * (alto + 1) - 9 }}
                          title={[
                            `${r.hora} · ${r.nombre} · ${r.personas}p`,
                            r.menu,
                            av.alergia ? `ALERGIA: ${av.alergia}` : null,
                            r.pago === "pendiente" ? `Señal sin pagar${r.senal != null ? ` (${eur(r.senal)} €)` : ""}` : descontar !== null ? `Señal pagada: descontar ${eur(descontar)} €` : null,
                            notasTxt || null,
                          ].filter(Boolean).join(" · ")}
                        >
                          <span className="flex items-center gap-1">
                            {tarde > 0 && <span className="shrink-0 rounded bg-tarde-fuerte px-1 font-bold text-white">⏰ {tarde}′</span>}
                            {r.estado === "llegado" && (
                              <span className="shrink-0 rounded bg-sentado-fuerte p-0.5 text-white" title="Sentados">
                                <Armchair className="h-3.5 w-3.5" aria-label="Sentados" />
                              </span>
                            )}
                            <span className="min-w-0 truncate"><span className="font-bold">{r.hora}</span> <span className="font-bold">{r.nombre}</span></span>
                            <span className="flex-1" />
                            {av.alergia && <span className="shrink-0 rounded bg-tarde-fuerte px-1 font-bold text-white">{corta ? "⚠️" : "⚠️ alergia"}</span>}
                            {r.fijada && r.estado !== "llegado" && <span className="shrink-0">📌</span>}
                            {r.pago === "pendiente" && (
                              <span className="shrink-0 rounded bg-white px-1 font-bold text-tarde-fuerte">
                                {corta ? "💶" : `💶 ${r.senal != null ? `${eur(r.senal)} € ` : ""}sin pagar`}
                              </span>
                            )}
                            {descontar !== null && (
                              <span className="shrink-0 rounded bg-white px-1 font-bold text-libre-texto">{corta ? "✓" : `✓ −${eur(descontar)} €`}</span>
                            )}
                            {r.pago === "pagado" && descontar === null && (
                              <span className="shrink-0 rounded bg-white px-1 font-bold text-libre-texto">✓</span>
                            )}
                          </span>
                          <span className="block truncate">{linea2}</span>
                          {filas > 1 && notasTxt && <span className="mt-0.5 block truncate">📝 {notasTxt}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Lo que la web ya no ofrece */}
      <div className={`mt-4 p-4 ${TARJETA}`}>
        <p className="mb-2 text-lg font-bold text-cdm-tinta">Horas que la web ya no ofrece</p>
        <ul className="space-y-1 text-base text-cdm-tinta">
          {data.sinMesa.map((s) => (
            <li key={s.personas}>
              <span className="font-bold">{s.personas} personas:</span>{" "}
              {s.tramos.length ? s.tramos.join(" · ") : <span className="text-libre-texto">ninguna, hay mesa todo el día</span>}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-cdm-gris">
          Duraciones: desayuno {data.duraciones.desayuno} min, comida {data.duraciones.comida}, tarde {data.duraciones.tarde}, cena {data.duraciones.cena}, madrugada {data.duraciones.noche} (se cambian en Ajustes). La terraza no entra en el planning.
        </p>
      </div>

      <p className="mt-3 text-sm text-cdm-gris">
        ⏰ va tarde · ⚠️ alergia · 🌱 vegetariano · 🎂 celebración · 💶 señal sin pagar · ✓ −24 € señal pagada: descontar al cobrar · 📝 peculiaridades · 📌 mesa puesta a mano ·{" "}
        <span className="inline-block h-3 w-3 rounded ring-2 ring-fuchsia-500 align-middle" /> nueva
      </p>
        </>
      )}

      {/* Avisos de reservas nuevas o que desaparecen */}
      {avisos.length > 0 && (
        <div className="fixed bottom-20 right-4 z-[55] flex w-[min(92vw,380px)] flex-col gap-2 print:hidden" aria-live="polite">
          {avisos.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => setAvisos((x) => x.filter((y) => y.id !== a.id))}
              className={`rounded-2xl px-4 py-3 text-left text-base font-bold shadow-xl ${a.tipo === "nueva" ? "bg-fuchsia-700 text-white" : "bg-cdm-tinta text-white"}`}
            >
              {a.texto}
              <span className="block text-sm font-normal opacity-90">Toca para quitar</span>
            </button>
          ))}
        </div>
      )}

      {sel && (
        <Detalle
          r={sel}
          data={data}
          pending={pending}
          ahoraMin={ahoraMin}
          onClose={() => setSel(null)}
          onFijar={(mesas) => hacer(() => fijarMesas({ tipo: sel.tipo, id: sel.id, mesas }), () => setSel(null))}
          onEstado={(e) => estado(sel, e)}
          onCancelarExterna={() => {
            propias.current.add(sel.id);
            hacer(() => cambiarEstadoExterna(sel.id, "cancelada"), () => setSel(null));
          }}
          onTerminar={() => terminar(sel)}
          onDevolver={() => hacer(() => devolverMesa({ tipo: sel.tipo, id: sel.id }), () => setSel(null))}
          onGuardarDetalles={(d) => hacer(() => guardarDetalles({ tipo: sel.tipo, id: sel.id, ...d }), () => setSel(null))}
        />
      )}
    </div>
  );
}

// ── ¿Dónde siento a…? ────────────────────────────────────────────────────────

type Busqueda = { hora: string; sitios: SitioLibre[]; personas: number; ahora: boolean; cabe: boolean; alternativas: string[] };
/** Lo último que se ha hecho desde «¿Dónde siento a…?», para ponerle nombre o deshacerlo. */
type Apunte = { tipo: "app" | "externa"; id: string; texto: string; sentados: boolean; conNombre: boolean };

function DondeSentar({ data, esHoy, onPropia }: { data: PlanningData; esHoy: boolean; onPropia?: (id: string) => void }) {
  const router = useRouter();
  const [personas, setPersonas] = useState(2);
  const [hora, setHora] = useState("20:00"); // solo para otros días; hoy se busca «ahora» o a la hora elegida
  // ahora: la búsqueda es para quien está en la puerta (entonces se sienta tocando la mesa)
  const [res, setRes] = useState<Busqueda | null>(null);
  const [ocupado, setOcupado] = useState<null | "Buscando…" | "Guardando…">(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [hecho, setHecho] = useState<Apunte | null>(null);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");

  async function buscar(p: number, h: string | null) {
    setOcupado("Buscando…");
    setMsg(null);
    setRes(null);
    setHecho(null);
    try {
      const r = await buscarDondeSentar(data.fecha, p, h ?? undefined);
      if (r.ok) setRes({ hora: r.hora, sitios: r.sitios, personas: p, ahora: h === null, cabe: r.cabe, alternativas: r.alternativas });
      else setMsg("No se pudo buscar.");
    } catch {
      setMsg("No se pudo buscar. Prueba otra vez.");
    } finally {
      setOcupado(null);
    }
  }

  /** Hoy, tocar el número ya busca mesa para ahora: entran por la puerta, dos toques y sentados. */
  function elegir(p: number) {
    setPersonas(p);
    if (esHoy) buscar(p, null);
    else setRes(null);
  }

  /** Con − y + (grupos de más de 6) solo cambia el número; se busca con «Ahora · buscar mesa». */
  function cambiar(d: number) {
    setPersonas((p) => Math.min(18, Math.max(1, p + d)));
    setRes(null);
  }

  /** Una de las horas que sí tienen sitio: se mira esa hora (y desde ahí se apunta). */
  function probarHora(h: string) {
    if (!res) return;
    setHora(h);
    buscar(res.personas, h);
  }

  /** Ahora: tocar la mesa los sienta ya (sin reserva, llegados y con la mesa fija). */
  async function sentar(s: SitioLibre) {
    if (!res || ocupado) return;
    setOcupado("Guardando…");
    setMsg(null);
    try {
      const r = await sentarSinReserva({ fecha: data.fecha, hora: res.hora, personas: res.personas, mesas: s.mesas });
      if (r.ok && r.id) {
        setHecho({ tipo: "app", id: r.id, texto: `Sentados en ${s.nombre} · ${res.personas} p`, sentados: true, conNombre: false });
        setRes(null);
        setNombre("");
        router.refresh();
      } else setMsg("No se pudo guardar. Prueba otra vez.");
    } catch {
      setMsg("No se pudo guardar. Prueba otra vez.");
    } finally {
      setOcupado(null);
    }
  }

  /** Más tarde u otro día: se apunta la reserva aquí mismo y el planning le da mesa. */
  async function apuntar(e: FormEvent) {
    e.preventDefault();
    if (!res || ocupado) return;
    const { hora: h, personas: p } = res;
    const quien = nombre.trim();
    setOcupado("Guardando…");
    setMsg(null);
    try {
      const r = await apuntarReservaRapida({ fecha: data.fecha, hora: h, personas: p, nombre, telefono });
      if (r.ok) {
        onPropia?.(r.id); // apuntada aquí: sin aviso de «Nueva reserva» en este iPad
        setHecho({ tipo: "externa", id: r.id, texto: `Apuntada: ${h} · ${p} p · ${quien || "sin nombre"}`, sentados: false, conNombre: true });
        setRes(null);
        setNombre("");
        setTelefono("");
        router.refresh();
      } else if (r.error === "no_cabe") {
        await buscar(p, h); // enseña las horas que aún tienen sitio
        setMsg("Ya no cabe a esa hora: acaban de coger el sitio. Mira las otras horas.");
      } else setMsg("No se pudo guardar. Prueba otra vez.");
    } catch {
      setMsg("No se pudo guardar. Prueba otra vez.");
    } finally {
      setOcupado(null);
    }
  }

  async function guardarNombre(e: FormEvent) {
    e.preventDefault();
    const n = nombre.trim();
    if (!hecho || !n || ocupado) return;
    setOcupado("Guardando…");
    setMsg(null);
    try {
      const r = await nombrarApunte({ tipo: hecho.tipo, id: hecho.id, nombre: n });
      if (r.ok) {
        setHecho({ ...hecho, texto: `${hecho.texto} · ${n}`, conNombre: true });
        setNombre("");
        router.refresh();
      } else setMsg("No se pudo guardar el nombre.");
    } catch {
      setMsg("No se pudo guardar el nombre.");
    } finally {
      setOcupado(null);
    }
  }

  async function deshacer() {
    if (!hecho || ocupado) return;
    const a = hecho;
    setOcupado("Guardando…");
    setMsg(null);
    try {
      onPropia?.(a.id); // que no salte el aviso de «Ya no está»
      const r = await deshacerApunte({ tipo: a.tipo, id: a.id });
      if (r.ok) {
        setHecho(null);
        setMsg(a.sentados ? "Deshecho: la mesa vuelve a estar libre." : "Deshecho: la reserva ya no está apuntada.");
        router.refresh();
      } else {
        setMsg(r.error === "tarde" ? "Ya no se puede deshacer desde aquí (han pasado 15 min): ábrela en el planning." : "No se pudo deshacer. Prueba otra vez.");
      }
    } catch {
      setMsg("No se pudo deshacer. Prueba otra vez.");
    } finally {
      setOcupado(null);
    }
  }

  const sinMesa = (texto: string, alternativas: string[]) => (
    <div className="rounded-xl border-2 border-tarde-borde bg-tarde-fondo px-4 py-3">
      <p className="text-base font-bold text-tarde-texto">{texto}</p>
      {alternativas.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="text-base text-tarde-texto">Sí hay sitio a las</span>
          {alternativas.map((h) => (
            <button key={h} type="button" className={BTN} onClick={() => probarHora(h)} disabled={!!ocupado}>
              {h}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 text-base text-tarde-texto">Tampoco hay en las horas de alrededor.</p>
      )}
    </div>
  );

  return (
    <div className={`p-4 ${TARJETA}`}>
      <p className="mb-1 flex items-center gap-2 text-xl font-bold text-cdm-tinta">
        <Armchair className="h-6 w-6 text-libre-fuerte" aria-hidden="true" /> ¿Dónde siento a…?
      </p>
      <p className="mb-3 text-base text-cdm-gris">
        {esHoy ? "Para quien entra sin reserva: toca cuántos son." : "Cuántos son y a qué hora: si hay sitio, se apunta aquí mismo."}
      </p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cuántas personas son">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => elegir(n)}
            disabled={!!ocupado}
            aria-pressed={personas === n}
            className={`h-14 min-w-14 rounded-xl border-2 px-3 text-2xl font-bold ${
              personas === n ? "border-cdm-verde bg-cdm-verde text-cdm-crema" : "border-cdm-linea bg-white text-cdm-tinta hover:border-cdm-gris"
            }`}
          >
            {n}
          </button>
        ))}
        <div className="flex items-center rounded-xl border-2 border-cdm-linea bg-white">
          <button type="button" className="h-14 px-4 text-2xl font-bold text-cdm-tinta" onClick={() => cambiar(-1)} aria-label="Una persona menos">−</button>
          <span className="w-20 text-center text-base font-bold text-cdm-tinta">{personas} pers.</span>
          <button type="button" className="h-14 px-4 text-2xl font-bold text-cdm-tinta" onClick={() => cambiar(1)} aria-label="Una persona más">+</button>
        </div>
      </div>
      {esHoy ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className={`${BTN_MAIN} min-h-14 px-6 text-lg`} onClick={() => buscar(personas, null)} disabled={!!ocupado}>
            <Clock className="h-5 w-5" aria-hidden="true" /> Ahora · buscar mesa
          </button>
          <label className="flex items-center gap-2 text-base text-cdm-gris">
            o para más tarde
            <select
              value=""
              onChange={(e) => e.target.value && buscar(personas, e.target.value)}
              disabled={!!ocupado}
              className={CAMPO}
            >
              <option value="">elegir hora…</option>
              {data.slots.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select value={hora} onChange={(e) => setHora(e.target.value)} className={CAMPO} aria-label="Hora">
            {data.slots.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button type="button" className={BTN_MAIN} onClick={() => buscar(personas, hora)} disabled={!!ocupado}>Buscar mesa</button>
        </div>
      )}
      {ocupado && <p className="mt-3 text-base text-cdm-gris">{ocupado}</p>}
      {msg && <p className="mt-3 text-base font-bold text-cdm-tinta" role="status">{msg}</p>}

      {/* Hecho: se puede poner nombre después (a los que acaban de sentarse) o deshacer el toque */}
      {hecho && (
        <div className="mt-4 rounded-xl border-2 border-libre-borde bg-libre-fondo p-4" role="status">
          <p className="flex items-start gap-2 text-lg font-bold text-libre-texto">
            <Check className="mt-0.5 h-6 w-6 shrink-0" aria-hidden="true" /> {hecho.texto}
          </p>
          {hecho.sentados && !hecho.conNombre && (
            <form onSubmit={guardarNombre} className="mt-3 flex flex-wrap gap-2">
              <input
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="Nombre (opcional)"
                aria-label="Nombre (opcional)"
                maxLength={80}
                autoComplete="off"
                className={`${CAMPO} min-w-0 flex-1 basis-48`}
              />
              <button type="submit" className={BTN} disabled={!!ocupado || !nombre.trim()}>Guardar nombre</button>
            </form>
          )}
          <button type="button" className={`${BTN_GHOST} mt-2 -ml-2`} onClick={deshacer} disabled={!!ocupado}>
            <Undo2 className="h-5 w-5" aria-hidden="true" /> Deshacer
          </button>
        </div>
      )}

      {res && !ocupado && (
        <div className="mt-4">
          <p className="mb-2 text-base font-bold text-cdm-tinta">
            {res.ahora ? `Ahora (${res.hora}), para ${res.personas}` : `A las ${res.hora}, para ${res.personas}`}
            {res.ahora && res.sitios.length > 0 && <span className="font-normal text-cdm-gris"> · toca la mesa y quedan sentados</span>}
          </p>
          {res.ahora ? (
            res.sitios.length === 0 ? (
              sinMesa(`Ahora no hay mesa para ${res.personas}.`, res.alternativas)
            ) : (
              <ul className="space-y-2">
                {res.sitios.map((s) => (
                  <li key={s.opcionId}>
                    <button
                      type="button"
                      onClick={() => sentar(s)}
                      disabled={!!ocupado}
                      aria-label={`Sentar aquí: ${s.nombre}`}
                      className={`flex w-full items-center justify-between gap-3 rounded-xl border-2 px-4 py-3 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cdm-cobre disabled:opacity-50 ${
                        s.completo ? "border-libre-borde bg-libre-fondo hover:border-libre-fuerte" : "border-llega-borde bg-llega-fondo hover:border-llega-fuerte"
                      }`}
                    >
                      <span>
                        <span className="block text-lg font-bold text-cdm-tinta">{s.nombre}</span>
                        <span className={`text-base ${s.completo ? "text-libre-texto" : "font-bold text-llega-texto"}`}>
                          {s.libreHasta ? `libre hasta las ${s.libreHasta}` : "libre el resto del día"}
                          {!s.completo && " · poco rato"}
                        </span>
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-libre-fuerte px-4 py-2.5 text-base font-bold text-white">
                        <Check className="h-5 w-5" aria-hidden="true" /> Sentar aquí
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : res.cabe ? (
            <form onSubmit={apuntar} className="rounded-xl border-2 border-libre-borde bg-libre-fondo p-4">
              <p className="flex items-center gap-2 text-lg font-bold text-libre-texto">
                <Check className="h-6 w-6" aria-hidden="true" /> Hay mesa.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <input
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Nombre (opcional)"
                  aria-label="Nombre (opcional)"
                  maxLength={80}
                  autoComplete="off"
                  className={CAMPO}
                />
                <input
                  value={telefono}
                  onChange={(e) => setTelefono(e.target.value)}
                  placeholder="Teléfono (opcional)"
                  aria-label="Teléfono (opcional)"
                  type="tel"
                  inputMode="tel"
                  maxLength={40}
                  autoComplete="off"
                  className={CAMPO}
                />
              </div>
              <button type="submit" className={`${BOTON_OK} mt-3 min-h-14 px-6 text-lg`} disabled={!!ocupado}>
                <Check className="h-5 w-5" aria-hidden="true" /> Apuntar reserva a las {res.hora}
              </button>
              <p className="mt-2 text-sm text-libre-texto">El planning le pone la mesa que mejor encaja.</p>
            </form>
          ) : (
            sinMesa(`A las ${res.hora} no hay mesa para ${res.personas}.`, res.alternativas)
          )}
        </div>
      )}
    </div>
  );
}

// ── Alta de una reserva de TheFork (o de teléfono) ───────────────────────────

function AltaExterna({ data, onDone }: { data: PlanningData; onDone: () => void }) {
  const [hora, setHora] = useState("20:00");
  const [personas, setPersonas] = useState(2);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [notas, setNotas] = useState("");
  const [fuente, setFuente] = useState<"thefork" | "telefono" | "whatsapp">("whatsapp");
  const [menu, setMenu] = useState("");
  const [pago, setPago] = useState<"" | "sin_senal" | "pendiente" | "pagado">("");
  const [senal, setSenal] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function guardar() {
    if (!nombre.trim()) { setErr("Pon el nombre."); return; }
    const senalNum = senal.trim() === "" ? null : Number(senal.replace(",", "."));
    if (senalNum !== null && (!Number.isFinite(senalNum) || senalNum < 0)) { setErr("La señal tiene que ser un importe en euros."); return; }
    setGuardando(true);
    setErr(null);
    const r = await crearReservaExterna({
      fecha: data.fecha, hora, personas, nombre, telefono, notas, fuente,
      menu, pago: pago || null, senal: senalNum,
    });
    setGuardando(false);
    if (r.ok) onDone();
    else setErr(`No se pudo guardar (${r.error}).`);
  }

  return (
    <div className={`mb-4 border-2 !border-cdm-cobre p-4 ${TARJETA}`}>
      <p className="mb-1 flex items-center gap-2 text-xl font-bold text-cdm-tinta">
        <Plus className="h-6 w-6 text-cdm-cobre" aria-hidden="true" /> Apuntar reserva
      </p>
      <p className="mb-3 text-base text-cdm-gris">Las que no entran por la web: WhatsApp, TheFork o teléfono.</p>
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        <select value={fuente} onChange={(e) => setFuente(e.target.value as "thefork" | "telefono" | "whatsapp")} className={CAMPO} aria-label="Canal">
          <option value="whatsapp">WhatsApp</option>
          <option value="thefork">TheFork</option>
          <option value="telefono">Teléfono</option>
        </select>
        <select value={hora} onChange={(e) => setHora(e.target.value)} className={CAMPO} aria-label="Hora">
          {data.slots.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input type="number" min={1} max={60} value={personas} onChange={(e) => setPersonas(Number(e.target.value) || 1)} className={CAMPO} aria-label="Personas" />
        <input placeholder="Nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} className={`${CAMPO} col-span-2`} />
        <input placeholder="Teléfono (opcional)" value={telefono} onChange={(e) => setTelefono(e.target.value)} className={`${CAMPO} col-span-2 sm:col-span-1`} />
        <input placeholder="Menú (opcional)" list="menus-alta" value={menu} onChange={(e) => setMenu(e.target.value)} className={`${CAMPO} col-span-2`} />
        <datalist id="menus-alta">{MENUS_SUGERIDOS.map((m) => <option key={m} value={m} />)}</datalist>
        <select value={pago} onChange={(e) => setPago(e.target.value as "" | "sin_senal" | "pendiente" | "pagado")} className={`${CAMPO} col-span-2 sm:col-span-2`} aria-label="Pago">
          <option value="">Pago: sin indicar</option>
          <option value="sin_senal">Sin señal</option>
          <option value="pendiente">Señal pendiente</option>
          <option value="pagado">Pagado (comprobante recibido)</option>
        </select>
        <input placeholder="Señal €" inputMode="decimal" value={senal} onChange={(e) => setSenal(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} className={CAMPO} aria-label="Señal en euros" />
        <input placeholder="Peculiaridades: alergias, vegetarianos, trona, cumpleaños… (opcional)" value={notas} onChange={(e) => setNotas(e.target.value)} className={`${CAMPO} col-span-2 sm:col-span-6`} />
      </div>
      {err && <p className="mt-3 rounded-xl border-2 border-tarde-borde bg-tarde-fondo px-4 py-2 text-base font-bold text-tarde-texto" role="alert">{err}</p>}
      <div className="mt-3 flex gap-2">
        <button type="button" className={BTN_MAIN} onClick={guardar} disabled={guardando}>Guardar reserva</button>
        <button type="button" className={BTN_GHOST} onClick={onDone}>Cancelar</button>
      </div>
    </div>
  );
}

// ── Detalle de una reserva: cambiar de mesa ──────────────────────────────────

function Detalle({
  r,
  data,
  pending,
  ahoraMin,
  onClose,
  onFijar,
  onEstado,
  onCancelarExterna,
  onTerminar,
  onDevolver,
  onGuardarDetalles,
}: {
  r: PlanningReserva;
  data: PlanningData;
  pending: boolean;
  ahoraMin: number | null;
  onClose: () => void;
  onFijar: (mesas: string[] | null) => void;
  onEstado: (estado: "confirmada" | "llegado" | "no_show") => void;
  onCancelarExterna: () => void;
  onTerminar: () => void;
  onDevolver: () => void;
  onGuardarDetalles: (d: { menu: string; pago: PlanningReserva["pago"]; senal: number | null; notas: string }) => void;
}) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  // Quién ocupa cada opción en la franja de esta reserva (según lo que ha colocado el motor)
  const fin = r.inicio + r.duracion;
  const quienOcupa = (mesas: string[]) =>
    data.reservas.find(
      (x) =>
        x.id !== r.id &&
        x.opcion &&
        x.opcion.mesas.some((m) => mesas.includes(m)) &&
        x.inicio < fin &&
        r.inicio < x.inicio + x.duracion,
    );
  const opciones = data.opciones
    .filter((o) => o.max >= r.personas)
    .map((o) => ({ ...o, ocupa: quienOcupa(o.mesas) }))
    .sort((a, b) => Number(Boolean(a.ocupa)) - Number(Boolean(b.ocupa)) || a.max - b.max || a.mesas.length - b.mesas.length);
  const libres = opciones.filter((o) => !o.ocupa);
  const ocupadas = opciones.filter((o) => o.ocupa);
  const ninguna = opciones.length === 0; // grupo más grande que cualquier mesa: se juntan a mano
  const [manual, setManual] = useState<string[]>(r.opcion?.mesas ?? []);
  const [menu, setMenu] = useState(r.menu ?? "");
  const [pago, setPago] = useState<PlanningReserva["pago"]>(r.pago);
  const [senal, setSenal] = useState(r.senal !== null ? String(r.senal) : "");
  const [notasEd, setNotasEd] = useState((r.tipo === "app" ? r.notasInternas : r.notas) ?? "");
  const alternar = (m: string) => setManual((v) => (v.includes(m) ? v.filter((x) => x !== m) : [...v, m]));
  const av = avisosDe([r.notas, sinAvisosSistema(r.notasInternas), r.menu]);
  const tarde = minutosTarde(r.estado, r.inicio, ahoraMin);
  const esHoyR = ahoraMin !== null;
  const porDefecto = duracionPorHora(r.hora, data.duraciones);
  const enCurso = esHoyR && ahoraMin! >= r.inicio && ahoraMin! < r.inicio + r.duracion;
  return (
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-cdm-tinta/50" onClick={onClose}>
      <div className="w-full sm:max-w-xl max-h-[88vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        {/* Cabecera de color según el estado: se ve de un vistazo si está sentada, llega o va tarde */}
        <div className={`flex items-start justify-between gap-3 rounded-t-3xl border-b-2 px-5 py-4 ${tarde > 0 ? "border-tarde-borde bg-tarde-fondo" : r.estado === "llegado" ? "border-sentado-borde bg-sentado-fondo" : "border-llega-borde bg-llega-fondo"}`}>
          <div className="min-w-0">
            <p className={`mb-1 w-fit rounded-full px-2.5 py-0.5 text-sm font-bold text-white ${tarde > 0 ? "bg-tarde-fuerte" : r.estado === "llegado" ? "bg-sentado-fuerte" : "bg-llega-fuerte"}`}>
              {tarde > 0 ? `Va ${tarde} min tarde` : r.estado === "llegado" ? "Sentados" : r.estado === "pendiente_aprobacion" ? "Pendiente de validar" : "Aún no ha llegado"}
            </p>
            <p className="text-2xl font-bold text-cdm-tinta">{r.nombre}</p>
            <p className="mt-0.5 text-base text-cdm-tinta">
              <span className="font-bold">{r.hora}–{hhmm(r.inicio + r.duracion)}</span> · {r.personas} personas ·{" "}
              <span className={`rounded px-1.5 py-0.5 text-sm font-bold ${PROCEDENCIA[r.fuente].pastilla}`}>{FUENTE[r.fuente]}</span>
              {r.opcion ? <> · <span className="font-bold">{r.opcion.nombre}</span></> : null}
            </p>
            {r.telefono && (
              <a href={`tel:${r.telefono.replace(/[^\d+]/g, "")}`} className="mt-1 inline-flex min-h-11 items-center gap-2 text-lg font-bold text-cdm-verde underline">
                <Phone className="h-5 w-5" aria-hidden="true" /> {r.telefono}
              </a>
            )}
          </div>
          <button onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/80 text-cdm-tinta hover:bg-white" aria-label="Cerrar">
            <X className="h-6 w-6" />
          </button>
        </div>
        <div className="p-5">
        <ChipsAvisos r={r} grande />
        {av.alergia && (
          <p className="mt-3 rounded-xl bg-tarde-fuerte px-4 py-3 text-base font-bold text-white">⚠️ {notasDe(r) || av.alergia}</p>
        )}
        {r.tipo === "app" && r.notas && !av.alergia && <p className="mt-2 text-base text-cdm-tinta">Nota del cliente: “{r.notas}”</p>}

        <div className="flex flex-wrap gap-2 [&:not(:first-child)]:mt-4">
          {r.fuente !== "walkin" && r.estado !== "llegado" && (
            <button type="button" className={`${BOTON_OK} min-h-12 px-6 text-lg`} disabled={pending} onClick={() => onEstado("llegado")}>
              <Check className="h-5 w-5" aria-hidden="true" /> Ha llegado
            </button>
          )}
          {r.estado === "llegado" && r.fuente !== "walkin" && (
            <button type="button" className={BTN} disabled={pending} onClick={() => onEstado("confirmada")}>No ha llegado aún</button>
          )}
          {esHoyR && r.estado === "llegado" && enCurso && (
            <BotonConfirmar className={BTN} disabled={pending} onConfirm={onTerminar} confirmar="¿Seguro? Toca otra vez">Se han ido · liberar mesa</BotonConfirmar>
          )}
          {r.estado === "llegado" && r.duracion < porDefecto && (
            <button type="button" className={BTN} disabled={pending} onClick={onDevolver}>Aún no se han ido (devolver la mesa)</button>
          )}
          {r.fuente !== "walkin" && r.estado !== "llegado" && (
            <BotonConfirmar className={BOTON_PELIGRO} disabled={pending} onConfirm={() => onEstado("no_show")}>No vino</BotonConfirmar>
          )}
          {r.tipo === "externa" && (
            <BotonConfirmar className={BOTON_PELIGRO} disabled={pending} onConfirm={onCancelarExterna}>Cancelada</BotonConfirmar>
          )}
          {r.tipo === "app" && data.rol === "admin" && (
            <Link href={`/admin/dia/${data.fecha}`} className={BTN}>
              Ver en el día
            </Link>
          )}
        </div>

        <div className="mt-5 rounded-2xl border-2 border-cdm-linea bg-cdm-fondo/60 p-4">
          <p className="mb-3 text-lg font-bold text-cdm-tinta">Menú, pago y peculiaridades</p>
          <div className="grid grid-cols-2 gap-2">
            <input
              list="menus-sugeridos"
              placeholder="Menú (p. ej. Menú Navidad con bebida)"
              value={menu}
              onChange={(e) => setMenu(e.target.value)}
              className={`col-span-2 ${CAMPO}`}
            />
            <datalist id="menus-sugeridos">
              {MENUS_SUGERIDOS.map((m) => <option key={m} value={m} />)}
            </datalist>
            <select
              value={pago ?? ""}
              onChange={(e) => setPago((e.target.value || null) as PlanningReserva["pago"])}
              className={`${CAMPO} ${pago === "pendiente" ? "!border-tarde-borde !bg-tarde-fondo !text-tarde-texto font-bold" : pago === "pagado" ? "!border-libre-borde !bg-libre-fondo !text-libre-texto font-bold" : ""}`}
            >
              <option value="">Pago: sin indicar</option>
              <option value="sin_senal">Sin señal</option>
              <option value="pendiente">Señal pendiente</option>
              <option value="pagado">Pagado (comprobante recibido)</option>
            </select>
            <input
              inputMode="decimal"
              placeholder="Señal €"
              value={senal}
              onChange={(e) => setSenal(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))}
              className={CAMPO}
            />
            <textarea
              placeholder="Peculiaridades: alergias, vegetarianos, trona, celebración…"
              value={notasEd}
              onChange={(e) => setNotasEd(e.target.value)}
              rows={2}
              className={`col-span-2 ${CAMPO}`}
            />
          </div>
          <button
            type="button"
            className={`${BTN_MAIN} mt-3`}
            disabled={pending}
            onClick={() => {
              const n = senal.trim() === "" ? null : Number(senal);
              onGuardarDetalles({ menu, pago, senal: n !== null && Number.isFinite(n) ? n : null, notas: notasEd });
            }}
          >
            Guardar menú y pago
          </button>
        </div>

        <p className="mt-5 text-lg font-bold text-cdm-tinta">Mesa</p>
        <p className="mt-1 text-base text-cdm-tinta">
          <span className="font-bold">{r.opcion ? r.opcion.nombre : "sin mesa"}</span>
          {r.fijada && r.estado === "llegado"
            ? " (ya están sentados: no se mueve)"
            : r.fijada
              ? " (puesta a mano)"
              : r.opcion
                ? " (la ha elegido el motor)"
                : ""}
        </p>

        {r.grande && (
          <p className="mt-3 rounded-xl border-2 border-cdm-cobre bg-cdm-crema px-4 py-3 text-base text-cdm-tinta">
            Grupo grande: las mesas se ponen a mano.
            {r.tipo === "app" && r.estado === "pendiente_aprobacion" && data.rol === "admin" && (
              <>
                {" "}Está por validar:{" "}
                <Link href="/admin/pendientes" className="font-medium underline">acéptalo o recházalo en Pendientes</Link>.
              </>
            )}
          </p>
        )}

        {!ninguna && !(r.grande && libres.length === 0) && (
          <p className="mb-2 mt-3 text-base font-bold text-cdm-tinta">
            {libres.length ? `Cambiar a una libre de ${r.hora} a ${hhmm(fin)}:` : `No queda ninguna mesa libre de ${r.hora} a ${hhmm(fin)}.`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {libres.map((o) => (
            <button
              key={o.id}
              disabled={pending}
              onClick={() => onFijar(o.mesas)}
              className={`min-h-11 rounded-xl border-2 px-3 py-1.5 text-base font-bold ${r.opcion?.id === o.id ? "border-cdm-verde bg-cdm-verde text-cdm-crema" : "border-libre-borde bg-libre-fondo text-libre-texto hover:border-libre-fuerte"}`}
            >
              {o.nombre} <span className="text-sm font-normal opacity-80">({o.max})</span>
            </button>
          ))}
        </div>
        {ocupadas.length > 0 && (
          <details className="mt-3">
            <summary className="min-h-11 cursor-pointer py-2 text-base font-bold text-cdm-gris">Ocupadas a esa hora ({ocupadas.length})</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {ocupadas.map((o) => (
                <button
                  key={o.id}
                  disabled={pending}
                  onClick={() => onFijar(o.mesas)}
                  className={`min-h-11 rounded-xl border-2 px-3 py-1.5 text-base ${r.opcion?.id === o.id ? "border-cdm-verde bg-cdm-verde text-cdm-crema" : "border-cdm-linea bg-white text-cdm-gris"}`}
                >
                  {o.nombre} <span className="text-sm opacity-80">· {o.ocupa!.nombre}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-cdm-gris">
              Si la pones en una ocupada, el motor recoloca a los demás; si no hay forma, salen arriba en «Sin mesa».
            </p>
          </details>
        )}

        <details className="mt-3" open={ninguna || r.grande}>
          <summary className="min-h-11 cursor-pointer py-2 text-base font-bold text-cdm-gris">
            {ninguna ? `Juntar mesas a mano (${r.personas} personas no caben en ninguna mesa sola)` : "Juntar mesas a mano"}
          </summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {data.mesas.map((m) => {
              const ocupa = quienOcupa([m]);
              const on = manual.includes(m);
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => alternar(m)}
                  className={`min-h-11 rounded-xl border-2 px-3 py-1.5 text-base font-bold ${on ? "border-cdm-verde bg-cdm-verde text-cdm-crema" : ocupa ? "border-cdm-linea bg-white text-cdm-gris" : "border-libre-borde bg-libre-fondo text-libre-texto"}`}
                >
                  {etiquetaMesa(m)}{ocupa && !on ? " · ocupada" : ""}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className={`${BTN_MAIN} mt-2`}
            disabled={pending || manual.length === 0}
            onClick={() => onFijar(manual)}
          >
            Guardar {manual.length ? manual.length : ""} {manual.length === 1 ? "mesa" : "mesas"}
          </button>
        </details>

        {r.fijada && (
          <div className="mt-4">
            <button type="button" className={BTN} disabled={pending} onClick={() => onFijar(null)}>
              {r.grande ? "Quitar las mesas" : "Que la coloque el motor"}
            </button>
          </div>
        )}
        </div>
      </div>
    </div>
  );
}
