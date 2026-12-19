"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, X, Plus, Armchair, AlertTriangle, Phone, Type } from "lucide-react";
import { addDaysToDate, nowBarcelona } from "@/lib/utils";
import { duracionPorHora } from "@/lib/motor";
import { avisosDe, eur, menuCorto, minutosTarde, paisDe, senalADescontar, sinAvisosSistema } from "@/lib/sala";
import {
  buscarDondeSentar,
  cambiarEstadoExterna,
  crearReservaExterna,
  devolverMesa,
  fijarMesas,
  guardarDetalles,
  marcarEstado,
  sentarSinReserva,
  terminarReserva,
  type SitioLibre,
} from "@/actions/motor";
import { BotonConfirmar, ChipsAvisos, FUENTE, etiquetaMesa, notasDe } from "@/components/admin/planning/comun";
import { VistaAhora } from "@/components/admin/planning/VistaAhora";
import { VistaPlano } from "@/components/admin/planning/VistaPlano";
import { HojaServicio } from "@/components/admin/planning/HojaServicio";
import { Buscador } from "@/components/admin/planning/Buscador";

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
}

// ── Utilidades ───────────────────────────────────────────────────────────────

const BTN =
  "inline-flex items-center justify-center h-10 px-3 rounded-lg border border-gray-200 bg-white text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50";
const BTN_MAIN =
  "inline-flex items-center justify-center h-10 px-4 rounded-lg bg-gray-900 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-50";
const BTN_GHOST =
  "inline-flex items-center justify-center h-10 px-3 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100";

const PX_MIN = 2; // 15 min = 30 px
const VISTAS = {
  manana: { label: "Mañana", ini: 8 * 60 + 30, fin: 16 * 60 + 30 },
  noche: { label: "Tarde y noche", ini: 16 * 60 + 30, fin: 25 * 60 + 45 },
  todo: { label: "Todo el día", ini: 8 * 60 + 30, fin: 25 * 60 + 45 },
} as const;
type Vista = keyof typeof VISTAS;

type Modo = "ahora" | "plano" | "planning" | "hoja";
const MODOS: { id: Modo; label: string; soloHoy?: boolean }[] = [
  { id: "ahora", label: "Ahora", soloHoy: true },
  { id: "plano", label: "Plano" },
  { id: "planning", label: "Planning" },
  { id: "hoja", label: "Hoja de servicio" },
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

function colorBarra(r: PlanningReserva) {
  if (r.estado === "pendiente_aprobacion") return "bg-amber-100 border-amber-400 text-amber-900";
  if (r.estado === "llegado") return "bg-gray-200 border-gray-400 text-gray-800";
  if (r.fuente === "thefork") return "bg-orange-100 border-orange-400 text-orange-900";
  if (r.fuente === "whatsapp") return "bg-sky-100 border-sky-500 text-sky-900";
  if (r.fuente === "walkin") return "bg-slate-100 border-slate-400 text-slate-800";
  return "bg-emerald-100 border-emerald-500 text-emerald-900";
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

  const vistaInicial: Vista = (() => {
    if (ahoraMin !== null) return ahoraMin < 16 * 60 ? "manana" : "noche";
    return data.reservas.some((r) => r.inicio >= 16 * 60 + 30) ? "noche" : "todo";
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
        nuevosAvisos.push({ id: `n-${id}`, texto: `Nueva reserva · ${r.hora} · ${r.nombre} · ${r.personas} p · ${FUENTE[r.fuente]}`, tipo: "nueva" });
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
      <div className="flex items-center justify-between gap-2 mb-3 print:hidden">
        <Link href={`/admin/planning/${addDaysToDate(data.fecha, -1)}`} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Día anterior">
          <ChevronLeft className="h-5 w-5" />
        </Link>
        <div className="text-center">
          <p className="text-xs uppercase tracking-wide text-gray-400">{esHoy ? "Hoy" : "Planning"}</p>
          <h1 className="text-lg font-semibold">{fechaLarga(data.fecha)}</h1>
          <p className="text-sm text-gray-500">
            {todas.length} reservas · {totalPersonas} personas
            {!esHoy && (
              <>
                {" · "}
                <Link href="/admin/planning" className="underline">Ir a hoy</Link>
              </>
            )}
          </p>
        </div>
        <Link href={`/admin/planning/${addDaysToDate(data.fecha, 1)}`} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Día siguiente">
          <ChevronRight className="h-5 w-5" />
        </Link>
      </div>

      {/* Pestañas, buscador y letra grande */}
      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex rounded-xl border border-gray-200 bg-white p-1" role="tablist" aria-label="Vista del planning">
          {modos.map((m) => (
            <button
              key={m.id}
              role="tab"
              aria-selected={modo === m.id}
              onClick={() => cambiarModo(m.id)}
              className={`rounded-lg px-3 font-medium ${grande ? "h-11 text-base" : "h-9 text-sm"} ${modo === m.id ? "bg-gray-900 text-white" : "text-gray-700 hover:bg-gray-50"}`}
            >
              {m.label}
            </button>
          ))}
        </div>
        <Buscador reservas={todas} onAbrir={setSel} />
        <span className="flex-1" />
        <button
          type="button"
          onClick={cambiarGrande}
          aria-pressed={grande}
          className={`${BTN} ${grande ? "!border-gray-900 !bg-gray-900 !text-white" : ""}`}
          title="Letra grande"
        >
          <Type className="h-4 w-4 mr-1" /> Letra grande
        </button>
        {(modo === "planning" || modo === "ahora") && (
          <button type="button" className={BTN} onClick={() => setVerAlta((v) => !v)}>
            <Plus className="h-4 w-4 mr-1" /> Apuntar reserva
          </button>
        )}
      </div>

      {!data.bloqueoActivo && modo !== "hoja" && (
        <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 print:hidden">
          El bloqueo de la reserva online está apagado (Ajustes): la web acepta reservas aunque no haya mesa.
        </p>
      )}

      {modo !== "hoja" && data.grandes.length > 0 && (
        <div className="mb-4 rounded-xl border border-indigo-300 bg-indigo-50 p-3">
          <p className="font-semibold text-indigo-900">Grupos grandes · mesas a mano ({data.grandes.length})</p>
          <p className="text-sm text-indigo-900 mb-2">
            Más de {data.limiteGrupo} personas: no los coloca el sistema. Valídalos y ponles las mesas tocándolos; hasta entonces no ocupan sitio.
          </p>
          <div className="flex flex-wrap gap-2">
            {data.grandes.map((r) => (
              <button key={r.id} onClick={() => setSel(r)} className="rounded-lg border border-indigo-300 bg-white px-3 py-1.5 text-sm text-indigo-900">
                {r.hora} · {r.nombre} · {r.personas}p · {FUENTE[r.fuente]}
                {r.estado === "pendiente_aprobacion" ? " · por validar" : ""}
              </button>
            ))}
          </div>
        </div>
      )}

      {modo !== "hoja" && sinSitio.length > 0 && (
        <div className="mb-4 rounded-xl border border-red-300 bg-red-50 p-3">
          <p className="flex items-center gap-2 font-semibold text-red-800">
            <AlertTriangle className="h-4 w-4" /> Sin mesa ({sinSitio.length})
          </p>
          <p className="text-sm text-red-800 mb-2">
            Con las mesas de hoy no caben. Tócala para sentarla a mano (silla extra, barra…) o cambia la hora con el cliente.
          </p>
          <div className="flex flex-wrap gap-2">
            {sinSitio.map((r) => (
              <button key={r.id} onClick={() => setSel(r)} className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm text-red-900">
                {r.hora} · {r.nombre} · {r.personas}p · {FUENTE[r.fuente]}
              </button>
            ))}
          </div>
        </div>
      )}

      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 print:hidden">{error}</p>}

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
          />
          <div className="mt-5">
            <DondeSentar data={data} esHoy={esHoy} />
          </div>
        </>
      )}

      {modo === "plano" && (
        <VistaPlano data={data} ahoraMin={ahoraMin} grande={grande} pending={pending} onAbrir={setSel} onSentar={sentar} />
      )}

      {modo === "hoja" && <HojaServicio data={data} fechaTexto={fechaLarga(data.fecha)} />}

      {modo === "planning" && (
        <>
      {/* Controles */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {(Object.keys(VISTAS) as Vista[]).map((v) => (
          <button
            key={v}
            onClick={() => setVista(v)}
            className={`rounded-full border px-3 py-1.5 text-sm ${vista === v ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white"}`}
          >
            {VISTAS[v].label}
          </button>
        ))}
      </div>

      <DondeSentar data={data} esHoy={esHoy} />

      {/* Cuadrante: mesas × horas */}
      <div className="mt-4 rounded-xl border border-gray-200 bg-white overflow-x-auto">
        <div style={{ width: ancho + 88 }} className="relative">
          {/* Eje de horas */}
          <div className="flex border-b border-gray-100 sticky top-0 bg-white z-10">
            <div className="w-[88px] shrink-0" />
            <div className="relative h-7" style={{ width: ancho }}>
              {horasEje.map((m) => (
                <span key={m} className="absolute top-1 text-[11px] text-gray-500 -translate-x-1/2" style={{ left: (m - ini) * PX_MIN }}>
                  {hhmm(m)}
                </span>
              ))}
            </div>
          </div>

          {data.mesas.map((mesa, i) => {
            const arriba = esArriba(mesa);
            const primeraDeZona = i === 0 || esArriba(data.mesas[i - 1]) !== arriba;
            const barras = data.reservas.filter((r) => r.opcion?.mesas.includes(mesa) && r.inicio + r.duracion > ini && r.inicio < fin);
            return (
              <div key={mesa}>
                {primeraDeZona && (
                  arriba ? (
                    <div className="border-y border-indigo-200 bg-indigo-100 px-3 py-1.5 text-sm" style={{ width: 88 + ancho }}>
                      <span className="sticky left-3">
                        <span className="font-semibold text-indigo-900">Planta de arriba</span>
                        <span className="ml-2 text-xs text-indigo-700">se usa cuando abajo no hay sitio</span>
                      </span>
                    </div>
                  ) : (
                    <div className="border-b border-stone-200 bg-stone-100 px-3 py-1.5 text-sm" style={{ width: 88 + ancho }}>
                      <span className="sticky left-3 font-semibold text-stone-800">Planta baja</span>
                    </div>
                  )
                )}
                <div className={`flex border-b ${arriba ? "border-indigo-100 bg-indigo-50" : "border-gray-50 bg-white"}`}>
                  <div
                    className={`w-[88px] shrink-0 px-3 py-2 font-medium sticky left-0 z-[5] border-r ${grande ? "text-base" : "text-sm"} ${arriba ? "bg-indigo-50 border-indigo-100 text-indigo-900" : "bg-white border-gray-100 text-gray-700"}`}
                  >
                    {etiquetaMesa(mesa)}
                  </div>
                  <div className={`relative ${grande ? "h-16" : "h-12"}`} style={{ width: ancho }}>
                    {horasEje.map((m) => (
                      <span key={m} className="absolute top-0 bottom-0 w-px bg-gray-100" style={{ left: (m - ini) * PX_MIN }} />
                    ))}
                    {ahoraMin !== null && ahoraMin >= ini && ahoraMin <= fin && (
                      <span className="absolute top-0 bottom-0 w-0.5 bg-red-500/70 z-[4]" style={{ left: (ahoraMin - ini) * PX_MIN }} />
                    )}
                    {barras.map((r) => {
                      const left = (Math.max(r.inicio, ini) - ini) * PX_MIN;
                      const right = (Math.min(r.inicio + r.duracion, fin) - ini) * PX_MIN;
                      const w = Math.max(right - left - 2, 24);
                      const corta = w < 190;
                      const notasTxt = notasDe(r);
                      const av = avisosDe([r.notas, sinAvisosSistema(r.notasInternas), r.menu]);
                      const pais = paisDe(r.telefono, r.idioma);
                      const descontar = senalADescontar(r.pago, r.senal);
                      const tarde = minutosTarde(r.estado, r.inicio, ahoraMin);
                      const linea2 = [
                        `${r.personas}p`,
                        r.opcion && r.opcion.mesas.length > 1 ? r.opcion.mesas.join("+") : null,
                        r.menu ? menuCorto(r.menu) : null,
                        av.vegetariano ? "🌱" : null,
                        av.celebracion ? "🎂" : null,
                        pais,
                        notasTxt ? `📝 ${notasTxt}` : null,
                        r.fuente === "thefork" || r.fuente === "whatsapp" || r.fuente === "telefono" ? FUENTE[r.fuente] : null,
                      ].filter(Boolean).join(" · ");
                      return (
                        <button
                          key={r.id}
                          onClick={() => setSel(r)}
                          className={`absolute top-1 bottom-1 rounded-md px-2 text-left leading-tight overflow-hidden ${grande ? "text-sm" : "text-xs"} ${colorBarra(r)} ${tarde ? "border-2 !border-red-500" : "border"} ${esNueva(r.id) ? "ring-2 ring-fuchsia-500" : ""}`}
                          style={{ left: left + 1, width: w }}
                          title={[
                            `${r.hora} · ${r.nombre} · ${r.personas}p`,
                            r.menu,
                            av.alergia ? `ALERGIA: ${av.alergia}` : null,
                            r.pago === "pendiente" ? `Señal sin pagar${r.senal != null ? ` (${eur(r.senal)} €)` : ""}` : descontar !== null ? `Señal pagada: descontar ${eur(descontar)} €` : null,
                            notasTxt || null,
                          ].filter(Boolean).join(" · ")}
                        >
                          <span className={`flex items-center gap-1 ${grande ? "mt-1" : "mt-0.5"}`}>
                            {tarde > 0 && <span className="shrink-0 rounded bg-red-600 px-1 font-semibold text-white">⏰ {tarde}′</span>}
                            <span className="min-w-0 truncate"><span className="font-semibold">{r.hora}</span> {r.nombre}</span>
                            <span className="flex-1" />
                            {av.alergia && <span className="shrink-0 rounded bg-red-600 px-1 font-semibold text-white">{corta ? "⚠️" : "⚠️ alergia"}</span>}
                            {r.fijada && r.estado !== "llegado" && <span className="shrink-0">📌</span>}
                            {r.pago === "pendiente" && (
                              <span className="shrink-0 rounded bg-red-100 px-1 font-semibold text-red-700">
                                {corta ? "💶" : `💶 ${r.senal != null ? `${eur(r.senal)} € ` : ""}sin pagar`}
                              </span>
                            )}
                            {descontar !== null && (
                              <span className="shrink-0 rounded bg-white/70 px-1 font-semibold text-emerald-800">{corta ? "✓" : `✓ −${eur(descontar)} €`}</span>
                            )}
                            {r.pago === "pagado" && descontar === null && (
                              <span className="shrink-0 rounded bg-white/70 px-1 font-semibold text-emerald-800">✓</span>
                            )}
                          </span>
                          <span className="block truncate">{linea2}</span>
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
      <div className="mt-4 rounded-xl border border-gray-200 bg-white p-3">
        <p className="font-semibold mb-1">Horas que la web ya no ofrece</p>
        <ul className="text-sm text-gray-700 space-y-1">
          {data.sinMesa.map((s) => (
            <li key={s.personas}>
              <span className="font-medium">{s.personas} personas:</span>{" "}
              {s.tramos.length ? s.tramos.join(" · ") : "ninguna, hay mesa todo el día"}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-gray-500">
          Duraciones: desayuno {data.duraciones.desayuno} min, comida {data.duraciones.comida}, tarde {data.duraciones.tarde}, cena {data.duraciones.cena}, madrugada {data.duraciones.noche} (se cambian en Ajustes). La terraza no entra en el planning.
        </p>
      </div>

      <p className="mt-3 text-xs text-gray-500">
        <span className="inline-block w-3 h-3 rounded bg-emerald-100 border border-emerald-500 align-middle mr-1" /> Web
        <span className="inline-block w-3 h-3 rounded bg-orange-100 border border-orange-400 align-middle mx-1 ml-3" /> TheFork
        <span className="inline-block w-3 h-3 rounded bg-sky-100 border border-sky-500 align-middle mx-1 ml-3" /> WhatsApp
        <span className="inline-block w-3 h-3 rounded bg-amber-100 border border-amber-400 align-middle mx-1 ml-3" /> Pendiente
        <span className="inline-block w-3 h-3 rounded bg-gray-200 border border-gray-400 align-middle mx-1 ml-3" /> Ha llegado
        <span className="ml-3">⏰ va tarde</span>
        <span className="ml-3">⚠️ alergia</span>
        <span className="ml-3">🌱 vegetariano</span>
        <span className="ml-3">🎂 celebración</span>
        <span className="ml-3">💶 señal sin pagar</span>
        <span className="ml-3">✓ −24 € señal pagada: descontar al cobrar</span>
        <span className="ml-3">📝 peculiaridades</span>
        <span className="ml-3">📌 mesa puesta a mano</span>
        <span className="ml-3"><span className="inline-block w-3 h-3 rounded ring-2 ring-fuchsia-500 align-middle mr-1" />nueva</span>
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
              className={`rounded-xl px-4 py-3 text-left text-sm font-medium shadow-lg ${a.tipo === "nueva" ? "bg-fuchsia-600 text-white" : "bg-gray-900 text-white"}`}
            >
              {a.texto}
              <span className="block text-xs font-normal opacity-80">Toca para quitar</span>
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

function DondeSentar({ data, esHoy }: { data: PlanningData; esHoy: boolean }) {
  const router = useRouter();
  const [personas, setPersonas] = useState(2);
  const [hora, setHora] = useState("20:00"); // solo para otros días; hoy se busca «ahora» o a la hora elegida
  // ahora: la búsqueda es para quien está en la puerta (solo entonces se puede sentar desde aquí)
  const [res, setRes] = useState<{ hora: string; sitios: SitioLibre[]; personas: number; ahora: boolean } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function buscar(p: number, h: string | null) {
    setCargando(true);
    setMsg(null);
    setRes(null);
    try {
      const r = await buscarDondeSentar(data.fecha, p, h ?? undefined);
      if (r.ok) setRes({ hora: r.hora, sitios: r.sitios, personas: p, ahora: h === null });
      else setMsg("No se pudo buscar.");
    } catch {
      setMsg("No se pudo buscar. Prueba otra vez.");
    } finally {
      setCargando(false);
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

  async function sentar(s: SitioLibre) {
    if (!res) return;
    setCargando(true);
    try {
      const r = await sentarSinReserva({ fecha: data.fecha, hora: res.hora, personas: res.personas, mesas: s.mesas });
      if (r.ok) {
        setMsg(`Sentados en ${s.nombre}.`);
        setRes(null);
        router.refresh();
      } else setMsg("No se pudo guardar.");
    } catch {
      setMsg("No se pudo guardar. Prueba otra vez.");
    } finally {
      setCargando(false);
    }
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <p className="flex items-center gap-2 font-semibold mb-2">
        <Armchair className="h-4 w-4" /> ¿Dónde siento a…?
      </p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Cuántas personas son">
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => elegir(n)}
            disabled={cargando}
            aria-pressed={personas === n}
            className={`h-11 min-w-11 rounded-lg border px-3 text-base font-semibold ${
              personas === n ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-900"
            }`}
          >
            {n}
          </button>
        ))}
        <div className="flex items-center rounded-lg border border-gray-200">
          <button type="button" className="h-11 px-3 text-lg" onClick={() => cambiar(-1)} aria-label="Una persona menos">−</button>
          <span className="w-16 text-center text-sm">{personas} pers.</span>
          <button type="button" className="h-11 px-3 text-lg" onClick={() => cambiar(1)} aria-label="Una persona más">+</button>
        </div>
      </div>
      {esHoy ? (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button type="button" className={`${BTN_MAIN} text-base`} onClick={() => buscar(personas, null)} disabled={cargando}>
            Ahora · buscar mesa
          </button>
          <label className="flex items-center gap-2 text-sm text-gray-600">
            o para más tarde
            <select
              value=""
              onChange={(e) => e.target.value && buscar(personas, e.target.value)}
              disabled={cargando}
              className="rounded-lg border border-gray-200 bg-white px-2 py-2 text-sm"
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
          <select value={hora} onChange={(e) => setHora(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-2 text-sm">
            {data.slots.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button type="button" className={BTN_MAIN} onClick={() => buscar(personas, hora)} disabled={cargando}>Buscar mesa</button>
        </div>
      )}
      {cargando && <p className="mt-2 text-sm text-gray-500">Buscando…</p>}
      {msg && <p className="mt-2 text-sm text-gray-700">{msg}</p>}
      {res && !cargando && (
        <div className="mt-3">
          <p className="mb-2 text-sm font-medium text-gray-800">
            {res.ahora ? `Ahora (${res.hora}), para ${res.personas}:` : `A las ${res.hora}, para ${res.personas}:`}
          </p>
          {res.sitios.length === 0 ? (
            <p className="text-sm text-red-700">
              {res.ahora ? `Ahora no hay mesa para ${res.personas}.` : `A las ${res.hora} no hay mesa para ${res.personas}.`}
            </p>
          ) : (
            <ul className="space-y-2">
              {res.sitios.map((s) => (
                <li key={s.opcionId} className="flex items-center justify-between gap-2 rounded-lg border border-gray-100 px-3 py-2">
                  <span className="text-sm">
                    <span className="font-medium">{s.nombre}</span>{" "}
                    <span className="text-gray-500">
                      {s.libreHasta ? `libre hasta las ${s.libreHasta}` : "libre el resto del día"}
                      {!s.completo && " (poco rato)"}
                    </span>
                  </span>
                  {res.ahora && (
                    <button type="button" className={BTN} onClick={() => sentar(s)} disabled={cargando}>Sentar aquí</button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!res.ahora && res.sitios.length > 0 && (
            <p className="mt-2 text-xs text-gray-500">Es para ver el hueco. Para guardarla, «Apuntar reserva».</p>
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

  const CAMPO = "rounded-lg border border-gray-200 px-2 py-2 text-sm";
  return (
    <div className="mb-3 rounded-xl border border-orange-200 bg-orange-50/50 p-3">
      <p className="font-semibold mb-2">Añadir reserva que no entró por la web</p>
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
      {err && <p className="mt-2 text-sm text-red-700">{err}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" className={BTN_MAIN} onClick={guardar} disabled={guardando}>Guardar</button>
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
    <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/30" onClick={onClose}>
      <div className="w-full sm:max-w-lg max-h-[85vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-semibold">{r.nombre}</p>
            <p className="text-sm text-gray-600">
              {r.hora}–{hhmm(r.inicio + r.duracion)} · {r.personas} personas · {FUENTE[r.fuente]}
              {r.estado === "pendiente_aprobacion" ? " · pendiente" : r.estado === "llegado" ? " · ha llegado" : ""}
            </p>
            {tarde > 0 && <p className="mt-1 text-sm font-semibold text-red-700">⏰ Va {tarde} min tarde</p>}
            {r.telefono && (
              <a href={`tel:${r.telefono.replace(/[^\d+]/g, "")}`} className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-gray-900 underline">
                <Phone className="h-4 w-4" /> {r.telefono}
              </a>
            )}
            <div className="mt-2"><ChipsAvisos r={r} /></div>
            {av.alergia && (
              <p className="mt-2 rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white">⚠️ {notasDe(r) || av.alergia}</p>
            )}
            {r.tipo === "app" && r.notas && !av.alergia && <p className="mt-1 text-sm text-gray-700">Nota del cliente: “{r.notas}”</p>}
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100" aria-label="Cerrar"><X className="h-5 w-5" /></button>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          {r.fuente !== "walkin" && r.estado !== "llegado" && (
            <button type="button" className={`${BTN} !border-emerald-600 !bg-emerald-600 !text-white`} disabled={pending} onClick={() => onEstado("llegado")}>Ha llegado</button>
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
            <BotonConfirmar className={BTN} disabled={pending} onConfirm={() => onEstado("no_show")}>No vino</BotonConfirmar>
          )}
          {r.tipo === "externa" && (
            <BotonConfirmar className={BTN} disabled={pending} onConfirm={onCancelarExterna}>Cancelada</BotonConfirmar>
          )}
          {r.tipo === "app" && data.rol === "admin" && (
            <Link href={`/admin/dia/${data.fecha}`} className={BTN}>
              Ver en el día
            </Link>
          )}
        </div>

        <div className="mt-3 rounded-xl border border-gray-200 p-3">
          <p className="text-sm font-medium mb-2">Menú, pago y peculiaridades</p>
          <div className="grid grid-cols-2 gap-2">
            <input
              list="menus-sugeridos"
              placeholder="Menú (p. ej. Menú Navidad con bebida)"
              value={menu}
              onChange={(e) => setMenu(e.target.value)}
              className="col-span-2 rounded-lg border border-gray-200 px-2 py-2 text-sm"
            />
            <datalist id="menus-sugeridos">
              {MENUS_SUGERIDOS.map((m) => <option key={m} value={m} />)}
            </datalist>
            <select
              value={pago ?? ""}
              onChange={(e) => setPago((e.target.value || null) as PlanningReserva["pago"])}
              className={`rounded-lg border px-2 py-2 text-sm ${pago === "pendiente" ? "border-red-300 bg-red-50 text-red-800" : pago === "pagado" ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-gray-200"}`}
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
              className="rounded-lg border border-gray-200 px-2 py-2 text-sm"
            />
            <textarea
              placeholder="Peculiaridades: alergias, vegetarianos, trona, celebración…"
              value={notasEd}
              onChange={(e) => setNotasEd(e.target.value)}
              rows={2}
              className="col-span-2 rounded-lg border border-gray-200 px-2 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            className={`${BTN_MAIN} mt-2`}
            disabled={pending}
            onClick={() => {
              const n = senal.trim() === "" ? null : Number(senal);
              onGuardarDetalles({ menu, pago, senal: n !== null && Number.isFinite(n) ? n : null, notas: notasEd });
            }}
          >
            Guardar menú y pago
          </button>
        </div>

        <p className="mt-3 text-sm">
          Mesa: <span className="font-medium">{r.opcion ? r.opcion.nombre : "sin mesa"}</span>
          {r.fijada && r.estado === "llegado"
            ? " (ya están sentados: no se mueve)"
            : r.fijada
              ? " (puesta a mano)"
              : r.opcion
                ? " (la ha elegido el motor)"
                : ""}
        </p>

        {r.grande && (
          <p className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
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
          <p className="mt-3 mb-1 text-sm font-medium">
            {libres.length ? `Libres de ${r.hora} a ${hhmm(fin)}:` : `No queda ninguna mesa libre de ${r.hora} a ${hhmm(fin)}.`}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {libres.map((o) => (
            <button
              key={o.id}
              disabled={pending}
              onClick={() => onFijar(o.mesas)}
              className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-sm ${r.opcion?.id === o.id ? "border-gray-900 bg-gray-900 text-white" : "border-emerald-300 bg-emerald-50 text-emerald-900"}`}
            >
              {o.nombre} <span className="text-xs opacity-70">({o.max})</span>
            </button>
          ))}
        </div>
        {ocupadas.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-gray-600">Ocupadas a esa hora ({ocupadas.length})</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {ocupadas.map((o) => (
                <button
                  key={o.id}
                  disabled={pending}
                  onClick={() => onFijar(o.mesas)}
                  className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-sm ${r.opcion?.id === o.id ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-500"}`}
                >
                  {o.nombre} <span className="text-xs opacity-70">· {o.ocupa!.nombre}</span>
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-gray-500">
              Si la pones en una ocupada, el motor recoloca a los demás; si no hay forma, salen arriba en «Sin mesa».
            </p>
          </details>
        )}

        <details className="mt-3" open={ninguna || r.grande}>
          <summary className="cursor-pointer text-sm text-gray-600">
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
                  className={`min-h-[40px] rounded-lg border px-3 py-1.5 text-sm ${on ? "border-gray-900 bg-gray-900 text-white" : ocupa ? "border-gray-200 bg-white text-gray-400" : "border-emerald-300 bg-emerald-50 text-emerald-900"}`}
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
  );
}
