"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Plus, Armchair, AlertTriangle, Type, Clock, Map as MapaIcono, LayoutGrid, ClipboardList, ClipboardCheck, StickyNote, Undo2, Volume2, VolumeX, WifiOff } from "lucide-react";
import { addDaysToDate, nowBarcelona } from "@/lib/utils";
import { minutos, numerosMesas } from "@/lib/motor";
import {
  aplicarCola,
  avisosDe,
  diaAlQueSaltar,
  eur,
  menuCorto,
  mesasPilladas,
  minutosTarde,
  paisDe,
  ponerAlDia,
  senalADescontar,
  siguienteLlegada,
  sinAvisosSistema,
  type AccionCola,
  type AvisoTurno,
  type Ocupante,
} from "@/lib/sala";
import { sentarSinReserva, terminarReserva } from "@/actions/motor";
import { BotonConfirmar, FUENTE, etiquetaMesa, notasDe } from "@/components/admin/planning/comun";
import { VistaAhora } from "@/components/admin/planning/VistaAhora";
import { VistaPlano } from "@/components/admin/planning/VistaPlano";
import { HojaServicio } from "@/components/admin/planning/HojaServicio";
import { Buscador } from "@/components/admin/planning/Buscador";
import { DondeSentar } from "@/components/admin/planning/DondeSentar";
import { AltaExterna } from "@/components/admin/planning/AltaExterna";
import { Ficha } from "@/components/admin/planning/Ficha";
import { Llegada } from "@/components/admin/planning/Llegada";
import { CerrarServicio } from "@/components/admin/planning/CerrarServicio";
import { GruposGrandes } from "@/components/admin/planning/GruposGrandes";
import { NotaDia } from "@/components/admin/planning/NotaDia";
import { SelectorDia } from "@/components/admin/planning/SelectorDia";
import { AvisoNuevas, useReservasNuevas } from "@/components/admin/planning/ReservasNuevas";
import { Toasts } from "@/components/admin/planning/Toasts";
import { Ventana } from "@/components/admin/planning/piezas";
import { BarraReserva, FilaMesa, ZonaArrastrar } from "@/components/admin/planning/Arrastrar";
import { Estirar, huecoEn, type Hueco } from "@/components/admin/planning/Estirar";
import { useAcciones } from "@/components/admin/planning/useAcciones";
import { MesaOcupada } from "@/components/admin/planning/MesaOcupada";
import { NoCabe } from "@/components/admin/planning/NoCabe";
import { datosRecibidos, useConexion } from "@/components/admin/planning/conexion";
import { descartarDeCola, desbloquear, useCola } from "@/components/admin/planning/cola";
import { esPropia } from "@/components/admin/planning/propias";
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, PROCEDENCIA, TARJETA } from "@/components/admin/planning/ui";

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
  /** Solo en el iPad: un toque que aún no se ha podido enviar */
  pendiente?: AccionCola;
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

function fechaCorta(fecha: string) {
  const [y, m, d] = fecha.split("-").map(Number);
  const s = new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
  return s.charAt(0).toUpperCase() + s.slice(1).replace(",", "");
}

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

// ── Componente ───────────────────────────────────────────────────────────────

export function PlanningBoard({ data: delServidor }: { data: PlanningData }) {
  const router = useRouter();
  const params = useSearchParams();
  const acciones = useAcciones();
  const conexion = useConexion();
  const { cola } = useCola();
  const nuevasSonando = useReservasNuevas(delServidor);
  const esHoy = delServidor.fecha === delServidor.hoy;
  // El reloj avanza aunque no haya refrescos (sin conexión también)
  const [, setTic] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTic((x) => x + 1), 20_000);
    return () => clearInterval(t);
  }, []);
  const ahoraMin = (() => {
    if (!esHoy) return null;
    const n = nowBarcelona();
    const m = n.getHours() * 60 + n.getMinutes();
    return n.getHours() < 6 ? m + 24 * 60 : m;
  })();

  // Recién arrastradas: se ven ya en su mesa nueva mientras se guarda
  const [movidas, setMovidas] = useState<Record<string, string[]> | null>(null);

  // Lo que se enseña: lo del servidor, puesto al minuto y con lo que aún está sin enviar
  const data = useMemo<PlanningData>(() => {
    const ver = (l: PlanningReserva[]) => aplicarCola(l.map((r) => ponerAlDia(r, ahoraMin)), cola, delServidor.opciones, ahoraMin);
    const enSuMesa = (r: PlanningReserva) => {
      const mesas = movidas?.[r.id];
      const o = mesas && delServidor.opciones.find((x) => x.mesas.length === mesas.length && x.mesas.every((m) => mesas.includes(m)));
      return o ? { ...r, opcion: o, fijada: true } : r;
    };
    return { ...delServidor, reservas: ver(delServidor.reservas).map(enSuMesa), grandes: ver(delServidor.grandes) };
  }, [delServidor, cola, ahoraMin, movidas]);
  useEffect(() => setMovidas(null), [delServidor]);

  // Franja con la que se abre: hoy, la del servicio en curso; otro día, la que tiene reservas
  // (si hay a mediodía y por la noche, el día entero, para que no se esconda ninguna).
  const CORTE = 16 * 60 + 30;
  const todas = [...data.reservas, ...data.grandes];
  const nMediodia = todas.filter((r) => r.inicio < CORTE).length;
  const nNoche = todas.length - nMediodia;
  const vistaInicial: Vista = (() => {
    if (ahoraMin !== null) return ahoraMin < 16 * 60 ? "manana" : "noche";
    if (nMediodia && nNoche) return "todo";
    return nMediodia ? "manana" : "noche";
  })();
  const [vista, setVista] = useState<Vista>(vistaInicial);
  const [modo, setModo] = useState<Modo>(esHoy ? "ahora" : "planning");
  const [grande, setGrande] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [llegadaId, setLlegadaId] = useState<string | null>(null);
  const [alta, setAlta] = useState(false);
  // En el cuadrante: una reserva nueva a medio poner, o una con las bolitas para estirarla
  const [hueco, setHueco] = useState<Hueco | null>(null);
  const [estiraId, setEstiraId] = useState<string | null>(null);
  const [donde, setDonde] = useState<null | "abierto" | "cerrado">(null);
  const [cerrando, setCerrando] = useState(false);
  const [elegirDia, setElegirDia] = useState(false);
  const [editaNota, setEditaNota] = useState(false);
  const [evitar, setEvitar] = useState<string[] | undefined>();
  const [ocupadaAlSentar, setOcupadaAlSentar] = useState<{ ocupante: Ocupante; mesas: string[]; personas: number } | null>(null);

  // Letra grande y la última pestaña, por iPad (si el navegador deja guardarlo)
  useEffect(() => {
    setGrande(leerLocal("cdm-letra-grande") === "1");
    const m = leerLocal("cdm-modo") as Modo | null;
    if (m && MODOS.some((x) => x.id === m) && (m !== "ahora" || esHoy)) setModo(m);
  }, [esHoy]);
  const dejarDeEstirar = useCallback(() => {
    setHueco(null);
    setEstiraId(null);
  }, []);
  const cambiarModo = (m: Modo) => {
    dejarDeEstirar();
    setModo(m);
    guardarLocal("cdm-modo", m);
  };
  const cambiarGrande = () => {
    setGrande((g) => {
      guardarLocal("cdm-letra-grande", g ? "0" : "1");
      return !g;
    });
  };

  // ── Conexión: hora de los datos, envío de la cola y nada de navegar sin red ──
  const { enviar, avisar, irA } = acciones;
  useEffect(() => datosRecibidos(), [delServidor]);
  useEffect(() => {
    if (conexion.online && cola.length) void enviar();
    // La cola no es dependencia: los toques nuevos ya se envían al apuntarlos
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conexion.online, delServidor, enviar]);
  const sinRed = useRef(false);
  sinRed.current = !conexion.online;
  useEffect(() => {
    // Un enlace o el botón de salir sin conexión acabarían en la página de error del navegador
    const parar = (e: Event) => {
      if (!sinRed.current && navigator.onLine !== false) return;
      const el = e.target as Element;
      if (e.type === "click" ? !el.closest?.('a[href^="/"]') : !el.closest?.("header")) return;
      e.preventDefault();
      e.stopPropagation();
      avisar("Sin conexión: espera a que vuelva.", { tono: "mal" });
    };
    window.addEventListener("click", parar, true);
    window.addEventListener("submit", parar, true);
    return () => {
      window.removeEventListener("click", parar, true);
      window.removeEventListener("submit", parar, true);
    };
  }, [avisar]);

  // Si la pantalla se queda en «hoy» y cambia el día de servicio, pasa sola al nuevo
  const hoyAlMontar = useRef(delServidor.hoy);
  useEffect(() => {
    const nuevo = diaAlQueSaltar(hoyAlMontar.current, delServidor.hoy, delServidor.fecha);
    if (nuevo) router.replace(`/admin/planning/${nuevo}`);
  }, [delServidor, router]);

  // ── Ficha abierta (también desde el buscador: ?reserva=ID) ──
  const pedida = params.get("reserva");
  useEffect(() => {
    if (pedida) setSelId(pedida);
  }, [pedida]);
  const cerrarFicha = useCallback(() => {
    setSelId(null);
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const sel = selId ? (todas.find((r) => r.id === selId) ?? null) : null;
  const selCerrada = selId && !sel ? (data.cerradas.find((c) => c.id === selId) ?? null) : null;
  useEffect(() => {
    if (!selId || sel || selCerrada) return;
    if (pedida === selId) avisar("Esa reserva ya no está en este día.");
    cerrarFicha();
  }, [selId, sel, selCerrada, pedida, avisar, cerrarFicha]);
  const abrir = (r: PlanningReserva) => setSelId(r.id);
  const estira = estiraId ? (data.reservas.find((r) => r.id === estiraId && r.opcion && !r.terminada) ?? null) : null;
  const estirar = (r: PlanningReserva) => {
    cerrarFicha();
    cambiarModo("planning");
    if (r.inicio < VISTAS[vista].ini || r.inicio >= VISTAS[vista].fin) setVista("todo");
    setEstiraId(r.id);
  };
  const abrirEn = (fecha: string, id: string) => {
    if (fecha === delServidor.fecha) setSelId(id);
    else void irA(`/admin/planning/${fecha}?reserva=${id}`);
  };

  /** «Ha llegado»: si la mesa ya estaba puesta a mano (u otro día), un toque; si no, se confirma la mesa. */
  const llegar = (r: PlanningReserva) => {
    cerrarFicha();
    setEvitar(undefined);
    if (!esHoy || (r.fijada && r.opcion)) acciones.llegado(r, r.opcion?.mesas);
    else setLlegadaId(r.id);
  };
  const llegada = llegadaId ? todas.find((r) => r.id === llegadaId && r.estado !== "llegado") : undefined;

  const sentar = async (mesas: string[], personas: number): Promise<boolean> => {
    if (ahoraMin === null) return false;
    const hora = hhmm(Math.floor(ahoraMin / 5) * 5);
    let parado = false; // hay que preguntar: se cierra el teclado de personas y sale el aviso
    const ok = await acciones.hacer(
      () => sentarSinReserva({ fecha: data.fecha, hora, personas, mesas }),
      (res) => {
        if (res.error !== "mesa_ocupada" || !res.ocupante) return false;
        setOcupadaAlSentar({ ocupante: res.ocupante, mesas, personas });
        return (parado = true);
      },
    );
    return ok || parado;
  };
  /** «Ya se han ido»: se libera su mesa y se repite lo que se estaba haciendo. */
  const liberar = (o: Ocupante) => acciones.hacer(() => terminarReserva({ tipo: o.tipo, id: o.id }));
  // Un «Ha llegado» que el servidor ha parado porque en la mesa sigue otra gente
  const parado = cola.find((x) => x.ocupante);

  // Quién espera la mesa de cada grupo sentado
  const turnos: Record<string, AvisoTurno | null> = {};
  if (ahoraMin !== null) {
    for (const r of todas) {
      if (r.estado === "llegado" && !r.terminada) turnos[r.id] = siguienteLlegada(r, todas, ahoraMin);
    }
  }

  // Durante el turno la app no mueve a nadie: si en su mesa siguen otros, se avisa y decide el bar
  const pilladas = ahoraMin !== null ? mesasPilladas(data.reservas, ahoraMin) : [];

  const sinSitio = data.reservas.filter((r) => !r.opcion);
  const { ini, fin } = VISTAS[vista];
  const ancho = (fin - ini) * PX_MIN;
  const horasEje = useMemo(() => {
    const out: number[] = [];
    for (let m = Math.ceil(ini / 60) * 60; m <= fin; m += 60) out.push(m);
    return out;
  }, [ini, fin]);

  const totalPersonas = todas.reduce((s, r) => s + r.personas, 0);
  const fueraDeFranja = todas.filter((r) => r.inicio + r.duracion <= ini || r.inicio >= fin);
  const pasado = data.fecha < data.hoy;
  // Cerrar servicio: desde una hora antes del cierre, o al mirar un día pasado
  const horaDeCerrar = pasado || (ahoraMin !== null && ahoraMin >= minutos(data.cierre) - 60);

  // ── Marca las reservas que entran y avisa de las que desaparecen entre un refresco y otro ──
  const conocidas = useRef<Map<string, PlanningReserva> | null>(null);
  const [nuevas, setNuevas] = useState<Record<string, number>>({});
  useEffect(() => {
    const actual = new Map([...delServidor.reservas, ...delServidor.grandes].map((r) => [r.id, r]));
    const prev = conocidas.current;
    conocidas.current = actual;
    if (!prev) return;
    const marcadas: Record<string, number> = {};
    for (const [id, r] of actual) {
      if (!prev.has(id) && r.fuente !== "walkin") marcadas[id] = Date.now();
    }
    for (const [id, r] of prev) {
      if (!actual.has(id) && r.fuente !== "walkin" && !esPropia(r, delServidor.fecha)) {
        avisar(`Ya no está: ${r.hora} · ${r.nombre} (${r.personas} p). Cancelada o cambiada de día.`, { ms: 90_000 });
      }
    }
    if (Object.keys(marcadas).length) setNuevas((n) => ({ ...n, ...marcadas }));
  }, [delServidor, avisar]);
  const esNueva = (id: string) => nuevas[id] !== undefined && Date.now() - nuevas[id] < 10 * 60 * 1000;

  const modos = MODOS.filter((m) => !m.soloHoy || esHoy);
  const flecha = "flex h-12 w-11 shrink-0 items-center justify-center rounded-xl border-2 border-cdm-linea bg-white text-cdm-tinta hover:border-cdm-gris";
  const horaDatos = conexion.datos ? new Date(conexion.datos).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" }) : null;

  return (
    <div className={`px-4 pb-28 pt-2 max-w-[1400px] mx-auto print:p-0 ${grande ? "text-[17px]" : ""}`}>
      {!conexion.online && (
        <>
          <p className="fixed inset-x-0 top-14 z-[55] flex min-h-11 items-center justify-center gap-2 bg-tarde-fuerte px-3 py-2 text-center text-base font-bold text-white print:hidden" role="alert" data-sin-red>
            <WifiOff className="h-5 w-5 shrink-0" aria-hidden="true" />
            Sin conexión{horaDatos ? ` · datos de las ${horaDatos}` : ""} · lo que toques se guardará al volver
          </p>
          <div className="h-11 print:hidden" />
        </>
      )}

      {/* Cabecera en una línea: día, buscar, apuntar y sonido */}
      <div className="mb-2 flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" onClick={() => void irA(`/admin/planning/${addDaysToDate(data.fecha, -1)}`)} className={flecha} aria-label="Día anterior">
          <ChevronLeft className="h-6 w-6" />
        </button>
        <button
          type="button"
          onClick={() => setElegirDia(true)}
          className={`-mx-1 h-12 shrink-0 rounded-xl border-2 px-3 text-center leading-tight ${esHoy ? "border-cdm-cobre bg-white" : "border-tarde-fuerte bg-tarde-fondo"}`}
          aria-label={`Cambiar de día: ${fechaLarga(data.fecha)}`}
        >
          <span className={`block text-xs font-bold ${esHoy ? "text-cdm-cobre" : "text-tarde-texto"}`}>{esHoy ? "Hoy" : "No es hoy"}</span>
          <span className="block text-lg font-bold text-cdm-tinta">{fechaCorta(data.fecha)}</span>
        </button>
        <button type="button" onClick={() => void irA(`/admin/planning/${addDaysToDate(data.fecha, 1)}`)} className={flecha} aria-label="Día siguiente">
          <ChevronRight className="h-6 w-6" />
        </button>
        <p className="shrink-0 text-sm leading-tight text-cdm-gris">
          <span className="block">
            <b className="text-base text-cdm-tinta">{todas.length}</b> res · <b className="text-base text-cdm-tinta">{totalPersonas}</b> pers
          </span>
          {nMediodia > 0 && nNoche > 0 && <span className="block">Mediodía {nMediodia} · noche {nNoche}</span>}
        </p>
        <Buscador data={data} onAbrir={abrirEn} />
        <button type="button" onClick={() => setAlta(true)} className={`${BOTON_PRINCIPAL} h-12 shrink-0`}>
          <Plus className="h-5 w-5" aria-hidden="true" /> Apuntar reserva
        </button>
        <button
          type="button"
          onClick={nuevasSonando.cambiarSonido}
          aria-pressed={nuevasSonando.sonido}
          className={`flex h-12 w-14 shrink-0 flex-col items-center justify-center rounded-xl border-2 text-xs font-bold ${nuevasSonando.sonido ? "border-cdm-linea bg-white text-cdm-tinta" : "border-tarde-borde bg-tarde-fondo text-tarde-texto"}`}
          aria-label={nuevasSonando.sonido ? "Sonido activado: tocar para desactivar" : "Sonido desactivado: tocar para activar"}
        >
          {nuevasSonando.sonido ? <Volume2 className="h-5 w-5" aria-hidden="true" /> : <VolumeX className="h-5 w-5" aria-hidden="true" />}
          {nuevasSonando.sonido ? "Sonido" : "Mudo"}
        </button>
      </div>

      {/* Pestañas y lo de cada turno */}
      <div className="mb-2 flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex flex-wrap rounded-xl border-2 border-cdm-linea bg-white" role="tablist" aria-label="Vista del planning">
          {modos.map((m) => {
            const Icono = m.icono;
            const activo = modo === m.id;
            return (
              <button
                key={m.id}
                role="tab"
                aria-selected={activo}
                onClick={() => cambiarModo(m.id)}
                className={`inline-flex h-11 items-center gap-1.5 rounded-lg px-3 font-bold ${grande ? "text-lg" : "text-base"} ${activo ? "bg-cdm-verde text-cdm-crema shadow-sm" : "text-cdm-tinta hover:bg-cdm-crema"}`}
              >
                <Icono className="h-5 w-5" aria-hidden="true" />
                {m.label}
              </button>
            );
          })}
        </div>
        <span className="flex-1" />
        {!data.nota && !editaNota && (
          <button type="button" className={`${BTN} !px-3`} onClick={() => setEditaNota(true)}>
            <StickyNote className="h-5 w-5" aria-hidden="true" /> Nota
          </button>
        )}
        {modo !== "hoja" && (modo === "ahora" || pasado) && horaDeCerrar && (
          <button type="button" className={`${BTN} !border-cdm-verde !px-3`} onClick={() => setCerrando(true)}>
            <ClipboardCheck className="h-5 w-5" aria-hidden="true" /> Cerrar servicio
          </button>
        )}
        <button type="button" className={`${BTN} !border-cdm-cobre !px-3 !text-cdm-cobre`} onClick={() => setDonde("abierto")}>
          <Armchair className="h-5 w-5" aria-hidden="true" /> {esHoy ? "¿Dónde siento a…?" : "¿Hay mesa?"}
        </button>
        <button
          type="button"
          onClick={cambiarGrande}
          aria-pressed={grande}
          className={`${BTN} !px-3 ${grande ? "!border-cdm-verde !bg-cdm-verde !text-cdm-crema" : ""}`}
          aria-label="Letra grande"
          title="Letra grande"
        >
          <Type className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <NotaDia fecha={data.fecha} nota={data.nota} editando={editaNota} onEditar={() => setEditaNota(true)} onCerrar={() => setEditaNota(false)} />

      {!data.bloqueoActivo && modo !== "hoja" && (
        <p className="mb-2 rounded-xl border-2 border-llega-borde bg-llega-fondo px-3 py-1.5 text-base text-llega-texto print:hidden">
          El bloqueo de la reserva online está apagado (Ajustes): la web acepta reservas aunque no haya mesa.
        </p>
      )}

      {modo !== "hoja" && <GruposGrandes data={data} acciones={acciones} onAbrir={abrir} />}

      {modo !== "hoja" && sinSitio.length > 0 && (
        <div className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border-2 border-tarde-borde bg-tarde-fondo px-3 py-1.5 print:hidden">
          <p className="flex items-center gap-2 text-lg font-bold text-tarde-texto">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" /> Sin mesa ({sinSitio.length}):
          </p>
          {sinSitio.map((r) => (
            <button key={r.id} onClick={() => setSelId(r.id)} className="min-h-11 rounded-xl border-2 border-tarde-borde bg-white px-3 text-base font-bold text-tarde-texto">
              {r.hora} · {r.nombre} · {r.personas}p · {FUENTE[r.fuente]}
            </button>
          ))}
        </div>
      )}

      {/* En «Ahora» ya lo dice la ficha de cada mesa */}
      {(modo === "planning" || modo === "plano") && pilladas.length > 0 && (
        <ul className="mb-2 divide-y-2 divide-tarde-borde rounded-xl border-2 border-tarde-borde bg-tarde-fondo px-3 print:hidden" role="alert">
          {pilladas.map(({ espera, sentados, mesa }) => (
            <li key={espera.id} data-pillada className="flex flex-wrap items-center gap-2 py-1">
              <p className="flex min-w-0 flex-1 basis-72 items-center gap-2 text-base text-tarde-texto">
                <AlertTriangle className="h-5 w-5 shrink-0" aria-hidden="true" />
                <span>
                  <b>{etiquetaMesa(mesa)}:</b> aún están los de {sentados.nombre}. {espera.inicio <= (ahoraMin ?? 0) ? "Ya es la hora de" : `A las ${espera.hora} llega`} <b>{espera.nombre}</b> ({espera.personas} p).
                </span>
              </p>
              <BotonConfirmar onConfirm={() => acciones.seHanIdo(sentados)} disabled={sentados.pendiente === "se_han_ido"} confirmar="¿Seguro? Toca otra vez" className={`${BTN} !px-3`}>
                Se han ido
              </BotonConfirmar>
              <button type="button" className={`${BTN} !border-tarde-fuerte !px-3 !text-tarde-fuerte`} onClick={() => setSelId(espera.id)}>
                Darle otra mesa
              </button>
            </li>
          ))}
        </ul>
      )}

      {modo === "ahora" && ahoraMin !== null && (
        <VistaAhora data={data} ahoraMin={ahoraMin} grande={grande} nuevas={nuevas} turnos={turnos} acciones={acciones} onAbrir={abrir} onLlegar={llegar} onSentar={sentar} />
      )}

      {modo === "plano" && (
        <VistaPlano
          data={data}
          ahoraMin={ahoraMin}
          horaInicial={nMediodia > nNoche ? "13:30" : "20:30"}
          grande={grande}
          acciones={acciones}
          onAbrir={abrir}
          onSentar={sentar}
        />
      )}

      {modo === "hoja" && (
        <HojaServicio
          data={data}
          fechaTexto={fechaLarga(data.fecha)}
          turnoInicial={ahoraMin !== null ? (ahoraMin < CORTE ? "mediodia" : "noche") : nMediodia && nNoche ? "todo" : nMediodia ? "mediodia" : "noche"}
          acciones={acciones}
          onCerrarServicio={() => setCerrando(true)}
        />
      )}

      {modo === "planning" && (
        <>
      {/* Franja y leyenda, en poco sitio para que el cuadrante se vea sin bajar */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex gap-2">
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
        {/* Leyenda: el color dice de dónde viene la reserva; el borde, cómo está */}
        <div className="flex min-w-0 flex-1 basis-96 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-cdm-tinta">
          {LEYENDA_PROCEDENCIA.map(([f, texto]) => (
            <span key={f} className="inline-flex items-center gap-1">
              <span className={`h-3.5 w-5 rounded border-2 ${PROCEDENCIA[f].fondo} ${PROCEDENCIA[f].borde}`} />
              {texto}
            </span>
          ))}
          <span className="inline-flex items-center gap-1"><span className="h-3.5 w-5 rounded border-[3px] border-tarde-fuerte bg-white" />Va tarde</span>
          <span className="inline-flex items-center gap-1"><span className="h-3.5 w-5 rounded border-[3px] border-sentado-fuerte bg-white" />Sentados</span>
          <span className="inline-flex items-center gap-1"><span className="h-3.5 w-5 rounded border-2 border-dashed border-llega-borde bg-white" />Por validar</span>
          {esHoy && <span className="inline-flex items-center gap-1"><span className="h-3.5 w-1 rounded bg-cdm-cobre" />Ahora</span>}
        </div>
      </div>

      {vista !== "todo" && fueraDeFranja.length > 0 && (
        <p className="mt-2 flex flex-wrap items-center gap-3 rounded-xl border-2 border-cdm-cobre bg-white px-3 py-1 text-base text-cdm-tinta" role="status">
          <span>
            <span className="font-bold">
              {fueraDeFranja.length} {fueraDeFranja.length === 1 ? "reserva" : "reservas"} {vista === "noche" ? "de mediodía" : "de la tarde y la noche"}
            </span>{" "}
            no {fueraDeFranja.length === 1 ? "sale" : "salen"} en esta franja.
          </span>
          <button type="button" className={BTN} onClick={() => setVista("todo")}>Ver todo el día</button>
        </p>
      )}

      {!pasado && (
        <p className="mt-2 text-base text-cdm-gris print:hidden">
          <b className="text-cdm-tinta">Para cambiar de mesa:</b> mantén el dedo sobre la reserva y arrástrala. Si la sueltas en su sitio, salen las bolitas para darle más tiempo o más mesas. <b className="text-cdm-tinta">Para apuntar una:</b> toca un hueco.{esHoy && " Durante el turno, la app no mueve a nadie."}
        </p>
      )}

      {/* Cuadrante: mesas × horas */}
      <ZonaArrastrar
        data={data}
        acciones={acciones}
        onMovida={setMovidas}
        onCoger={dejarDeEstirar}
        onQuieta={(r) => setEstiraId(r.id)}
      >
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

          {(hueco || estira) && (
            <Estirar
              key={estira?.id ?? "nueva"}
              data={data}
              ahoraMin={ahoraMin}
              editando={estira ? { tipo: "reserva", r: estira } : { tipo: "nueva", h: hueco! }}
              ini={ini}
              fin={fin}
              pxMin={PX_MIN}
              acciones={acciones}
              onHueco={setHueco}
              onCerrar={dejarDeEstirar}
            />
          )}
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
                  <FilaMesa
                    mesa={mesa}
                    className={`relative ${grande ? "h-16" : "h-12"}`}
                    style={{ width: ancho }}
                    onHueco={
                      pasado
                        ? undefined
                        : (x) => {
                            if (estira) return setEstiraId(null); // tocar fuera deja de estirar
                            const h = huecoEn(mesa, ini + x / PX_MIN, data, ahoraMin);
                            setHueco((antes) => (antes ? { ...antes, mesas: h.mesas, inicio: h.inicio, duracion: h.duracion } : h));
                          }
                    }
                  >
                    {horasEje.map((m) => (
                      <span key={m} className="pointer-events-none absolute top-0 bottom-0 w-px bg-cdm-linea/70" style={{ left: (m - ini) * PX_MIN }} />
                    ))}
                    {ahoraMin !== null && ahoraMin >= ini && ahoraMin <= fin && (
                      <span className="pointer-events-none absolute top-0 bottom-0 w-1 -translate-x-1/2 rounded-full bg-cdm-cobre z-[2]" style={{ left: (ahoraMin - ini) * PX_MIN }} />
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
                        varias ? `Mesas ${numerosMesas(r.opcion!.mesas)}` : null,
                        r.menu ? menuCorto(r.menu) : null,
                        av.vegetariano ? "🌱" : null,
                        av.celebracion ? "🎂" : null,
                        pais,
                        filas === 1 && notasTxt ? `📝 ${notasTxt}` : null,
                        r.fuente === "thefork" || r.fuente === "whatsapp" || r.fuente === "telefono" || r.fuente === "otra" ? FUENTE[r.fuente] : null,
                      ].filter(Boolean).join(" · ");
                      return (
                        <BarraReserva
                          key={r.id}
                          r={r}
                          fija={pasado || r.terminada || Boolean(r.pendiente)}
                          onClick={() => setSelId(r.id)}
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
                        </BarraReserva>
                      );
                    })}
                  </FilaMesa>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      </ZonaArrastrar>

      {/* Lo que la web ya no ofrece */}
      <div className={`mt-4 p-4 ${TARJETA}`}>
        <p className="mb-2 text-lg font-bold text-cdm-tinta">Horas que la web ya no ofrece</p>
        <ul className="space-y-1 text-base text-cdm-tinta">
          {data.sinMesa.map((s) => (
            <li key={s.personas}>
              <span className="font-bold">{s.personas} personas:</span>{" "}
              {s.tramos.length ? s.tramos.join(" · ") : <span className="text-libre-texto">{esHoy ? "ninguna: hay mesa el resto del día" : "ninguna, hay mesa todo el día"}</span>}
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

      {/* Ventanas */}
      {donde && (
        <Ventana titulo={esHoy ? "¿Dónde siento a…?" : "¿Hay mesa?"} onCerrar={() => setDonde("cerrado")} oculta={donde === "cerrado"} ancho="sm:max-w-2xl" fija>
          <DondeSentar data={data} esHoy={esHoy} abierto={donde === "abierto"} />
        </Ventana>
      )}
      {alta && (
        <Ventana titulo="Apuntar reserva" onCerrar={() => setAlta(false)} ancho="sm:max-w-3xl" fija>
          <AltaExterna
            data={data}
            onCancelar={() => setAlta(false)}
            onDone={(texto) => {
              setAlta(false);
              avisar(texto, { tono: "bien" });
            }}
          />
        </Ventana>
      )}
      {elegirDia && (
        <SelectorDia
          fecha={data.fecha}
          hoy={data.hoy}
          onCerrar={() => setElegirDia(false)}
          onElegir={async (f) => {
            if (await irA(`/admin/planning/${f}`)) setElegirDia(false);
          }}
        />
      )}
      {sel && <Ficha key={sel.id} r={sel} data={data} ahoraMin={ahoraMin} turno={turnos[sel.id] ?? null} acciones={acciones} onLlegar={llegar} onCerrar={cerrarFicha} onEstirar={!pasado && sel.opcion && !sel.terminada && !sel.grande ? () => estirar(sel) : undefined} />}
      {selCerrada && (
        <Ventana titulo={selCerrada.nombre} onCerrar={cerrarFicha}>
          <p className="text-lg text-cdm-tinta">
            {selCerrada.hora} · {selCerrada.personas} personas · {FUENTE[selCerrada.fuente]} ·{" "}
            <span className="font-bold">{selCerrada.estado === "no_show" ? "No vino" : "Cancelada"}</span>
          </p>
          {selCerrada.telefono && <p className="mt-1 text-lg text-cdm-tinta">{selCerrada.telefono}</p>}
          <button
            type="button"
            className={`${BOTON_PRINCIPAL} mt-4 min-h-12`}
            disabled={acciones.ocupado}
            onClick={() => void acciones.recuperar(selCerrada)}
          >
            <Undo2 className="h-5 w-5" aria-hidden="true" /> Recuperar
          </button>
        </Ventana>
      )}
      {llegada && ahoraMin !== null && (
        <Llegada
          key={llegada.id}
          evitar={evitar}
          r={llegada}
          data={data}
          ahoraMin={ahoraMin}
          onCerrar={() => setLlegadaId(null)}
          onLlegado={(mesas) => {
            acciones.llegado(llegada, mesas);
            setLlegadaId(null);
          }}
        />
      )}
      {cerrando && <CerrarServicio data={data} ahoraMin={ahoraMin} acciones={acciones} onCerrar={() => setCerrando(false)} />}

      {parado?.ocupante && (
        <MesaOcupada
          ocupante={parado.ocupante}
          disabled={acciones.ocupado}
          onSeHanIdo={async () => {
            if (!(await liberar(parado.ocupante!))) return;
            desbloquear(parado.id);
            void enviar();
          }}
          onOtra={() => {
            setEvitar(parado.ocupante!.mesas);
            descartarDeCola(parado.id);
            setLlegadaId(parado.id);
          }}
          onCerrar={() => {
            descartarDeCola(parado.id);
            avisar(`${parado.nombre}: no se ha marcado que ha llegado.`, { tono: "mal" });
          }}
        />
      )}
      {ocupadaAlSentar && (
        <MesaOcupada
          ocupante={ocupadaAlSentar.ocupante}
          disabled={acciones.ocupado}
          onSeHanIdo={async () => {
            const { ocupante, mesas, personas } = ocupadaAlSentar;
            if (!(await liberar(ocupante))) return;
            setOcupadaAlSentar(null);
            void sentar(mesas, personas);
          }}
          onOtra={() => {
            setOcupadaAlSentar(null);
            setDonde("abierto");
          }}
          onCerrar={() => setOcupadaAlSentar(null)}
        />
      )}
      {acciones.choque && (
        <MesaOcupada
          ocupante={acciones.choque.ocupante}
          disabled={acciones.ocupado}
          onSeHanIdo={async () => {
            const { r, mesas, ocupante } = acciones.choque!;
            if (!(await liberar(ocupante))) return;
            acciones.dejarChoque();
            if (await acciones.fijar(r, mesas)) cerrarFicha();
          }}
          onOtra={acciones.dejarChoque}
          onCerrar={acciones.dejarChoque}
        />
      )}
      {acciones.sinHueco && (
        <Ventana titulo={`Recuperar a ${acciones.sinHueco.r.nombre}`} onCerrar={acciones.dejarSinRecuperar} fija>
          <NoCabe
            alternativas={acciones.sinHueco.alternativas}
            texto="Recuperarla igual"
            disabled={acciones.ocupado}
            onHora={(h) => void acciones.recuperarA(acciones.sinHueco!.r, h)}
            onForzar={() => void acciones.recuperar(acciones.sinHueco!.r, true)}
          />
        </Ventana>
      )}

      <AvisoNuevas sinVer={nuevasSonando.sinVer} fecha={data.fecha} onVisto={nuevasSonando.visto} onAbrir={abrirEn} />
      {nuevasSonando.bloqueado && (
        <p className="pointer-events-none fixed bottom-20 left-3 z-[56] rounded-full bg-cdm-tinta px-3 py-1.5 text-sm font-bold text-white shadow-lg print:hidden">
          Toca la pantalla para activar el sonido
        </p>
      )}
      <Toasts avisos={acciones.avisos} onQuitar={acciones.quitarAviso} masArriba={nuevasSonando.sinVer.length > 0} />
    </div>
  );
}
