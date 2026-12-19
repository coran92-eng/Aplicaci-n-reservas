"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, X, Plus, Armchair, AlertTriangle } from "lucide-react";
import { addDaysToDate, nowBarcelona } from "@/lib/utils";
import {
  buscarDondeSentar,
  cambiarEstadoExterna,
  crearReservaExterna,
  fijarMesas,
  guardarDetalles,
  sentarSinReserva,
  type SitioLibre,
} from "@/actions/motor";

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
  opcion: { id: string; nombre: string; mesas: string[] } | null;
}

export interface PlanningData {
  fecha: string;
  hoy: string;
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

function hhmm(min: number) {
  const h = Math.floor(min / 60) % 24;
  return `${String(h).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

const MESAS_ARRIBA_UI = ["8", "9", "10", "11", "12", "13"];
const esArriba = (m: string) => MESAS_ARRIBA_UI.includes(m);

// Fondo de cada planta: blanco abajo, azul claro arriba

function etiquetaMesa(m: string) {
  if (m === "7A") return "7 · A";
  if (m === "7B") return "7 · B";
  return `Mesa ${m}`;
}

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

const FUENTE: Record<PlanningReserva["fuente"], string> = {
  app: "Web",
  thefork: "TheFork",
  walkin: "Sin reserva",
  telefono: "Teléfono",
  whatsapp: "WhatsApp",
  otra: "Otra",
};

// Menú corto para la barra: «Menú Navidad con bebida» → «Navidad con bebida»
function menuCorto(menu: string) {
  const m = menu.replace(/^men[uú]\s+/i, "").trim();
  return m.length > 24 ? m.slice(0, 23) + "…" : m;
}

// Las notas del bar pueden llevar avisos del sistema ([EMAIL_PENDIENTE]…): en la barra no se enseñan
function sinAvisos(t: string | null) {
  return (t ?? "").split("\n").filter((l) => !/^\[EMAIL_[A-Z]+\]/.test(l.trim())).join(" ").trim() || null;
}

// 19.2 → «19,20»; 24 → «24»
function eur(n: number) {
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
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
  const [sel, setSel] = useState<PlanningReserva | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [verAlta, setVerAlta] = useState(false);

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

  function hacer(fn: () => Promise<{ ok: boolean; error?: string }>, despues?: () => void) {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (!res.ok) {
        setError(res.error === "mesa_desconocida" ? "Esa mesa no existe." : `No se pudo guardar (${res.error ?? "error"}).`);
        return;
      }
      despues?.();
      router.refresh();
    });
  }

  return (
    <div className="px-4 pb-28 pt-4 max-w-[1400px] mx-auto">
      {/* Cabecera: día y navegación */}
      <div className="flex items-center justify-between gap-2 mb-3">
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

      {!data.bloqueoActivo && (
        <p className="mb-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          El bloqueo de la reserva online está apagado (Ajustes): la web acepta reservas aunque no haya mesa.
        </p>
      )}

      {data.grandes.length > 0 && (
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

      {sinSitio.length > 0 && (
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

      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}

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
        <span className="flex-1" />
        <button type="button" className={BTN} onClick={() => setVerAlta((v) => !v)}>
          <Plus className="h-4 w-4 mr-1" /> Apuntar reserva
        </button>
      </div>

      {verAlta && <AltaExterna data={data} onDone={() => { setVerAlta(false); router.refresh(); }} />}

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
                    className={`w-[88px] shrink-0 px-3 py-2 text-sm font-medium sticky left-0 z-[5] border-r ${arriba ? "bg-indigo-50 border-indigo-100 text-indigo-900" : "bg-white border-gray-100 text-gray-700"}`}
                  >
                    {etiquetaMesa(mesa)}
                  </div>
                  <div className="relative h-12" style={{ width: ancho }}>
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
                      const notasTxt = [r.notas, sinAvisos(r.notasInternas)].filter(Boolean).join(" / ");
                      const linea2 = [
                        `${r.personas}p`,
                        r.opcion && r.opcion.mesas.length > 1 ? r.opcion.mesas.join("+") : null,
                        r.menu ? menuCorto(r.menu) : null,
                        notasTxt ? `📝 ${notasTxt}` : null,
                        r.fuente === "thefork" || r.fuente === "whatsapp" || r.fuente === "telefono" ? FUENTE[r.fuente] : null,
                      ].filter(Boolean).join(" · ");
                      return (
                        <button
                          key={r.id}
                          onClick={() => setSel(r)}
                          className={`absolute top-1 bottom-1 rounded-md border px-2 text-left text-xs leading-tight overflow-hidden ${colorBarra(r)}`}
                          style={{ left: left + 1, width: w }}
                          title={[
                            `${r.hora} · ${r.nombre} · ${r.personas}p`,
                            r.menu,
                            r.pago === "pendiente" ? `Señal sin pagar${r.senal != null ? ` (${eur(r.senal)} €)` : ""}` : r.pago === "pagado" ? `Señal pagada${r.senal != null ? ` (${eur(r.senal)} €)` : ""}` : null,
                            notasTxt || null,
                          ].filter(Boolean).join(" · ")}
                        >
                          <span className="flex items-center gap-1 mt-0.5">
                            <span className="min-w-0 truncate"><span className="font-semibold">{r.hora}</span> {r.nombre}</span>
                            <span className="flex-1" />
                            {r.fijada && <span className="shrink-0">📌</span>}
                            {r.pago === "pendiente" && (
                              <span className="shrink-0 rounded bg-red-100 px-1 font-semibold text-red-700">
                                {corta ? "💶" : `💶 ${r.senal != null ? `${eur(r.senal)} € ` : ""}sin pagar`}
                              </span>
                            )}
                            {r.pago === "pagado" && (
                              <span className="shrink-0 rounded bg-white/70 px-1 font-semibold text-emerald-800">{corta ? "✓" : "✓ pagado"}</span>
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
        <span className="inline-block w-3 h-3 rounded bg-amber-100 border border-amber-400 align-middle mx-1 ml-3" /> Pendiente
        <span className="inline-block w-3 h-3 rounded bg-gray-200 border border-gray-400 align-middle mx-1 ml-3" /> Ha llegado
        <span className="inline-block w-3 h-3 rounded bg-sky-100 border border-sky-500 align-middle mx-1 ml-3" /> WhatsApp
        <span className="ml-3">💶 señal sin pagar</span>
        <span className="ml-3">✓ señal pagada</span>
        <span className="ml-3">📝 peculiaridades</span>
        <span className="ml-3">📌 mesa puesta a mano</span>
      </p>

      {sel && (
        <Detalle
          r={sel}
          data={data}
          pending={pending}
          onClose={() => setSel(null)}
          onFijar={(mesas) => hacer(() => fijarMesas({ tipo: sel.tipo, id: sel.id, mesas }), () => setSel(null))}
          onEstadoExterna={(estado) => hacer(() => cambiarEstadoExterna(sel.id, estado), () => setSel(null))}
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
  const [hora, setHora] = useState(esHoy ? "" : "20:00");
  const [res, setRes] = useState<{ hora: string; sitios: SitioLibre[] } | null>(null);
  const [cargando, setCargando] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function buscar() {
    setCargando(true);
    setMsg(null);
    const r = await buscarDondeSentar(data.fecha, personas, hora || undefined);
    setCargando(false);
    if (r.ok) setRes({ hora: r.hora, sitios: r.sitios });
    else setMsg("No se pudo buscar.");
  }

  async function sentar(s: SitioLibre) {
    if (!res) return;
    setCargando(true);
    const r = await sentarSinReserva({ fecha: data.fecha, hora: res.hora, personas, mesas: s.mesas });
    setCargando(false);
    if (r.ok) {
      setMsg(`Sentados en ${s.nombre}.`);
      setRes(null);
      router.refresh();
    } else setMsg("No se pudo guardar.");
  }

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-3">
      <p className="flex items-center gap-2 font-semibold mb-2">
        <Armchair className="h-4 w-4" /> ¿Dónde siento a…?
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-lg border border-gray-200">
          <button className="px-3 py-2 text-lg" onClick={() => setPersonas((p) => Math.max(1, p - 1))} aria-label="Una persona menos">−</button>
          <span className="w-16 text-center text-sm">{personas} pers.</span>
          <button className="px-3 py-2 text-lg" onClick={() => setPersonas((p) => Math.min(18, p + 1))} aria-label="Una persona más">+</button>
        </div>
        <select value={hora} onChange={(e) => setHora(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-2 text-sm">
          {esHoy && <option value="">Ahora</option>}
          {data.slots.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button type="button" className={BTN_MAIN} onClick={buscar} disabled={cargando}>Buscar mesa</button>
      </div>
      {msg && <p className="mt-2 text-sm text-gray-700">{msg}</p>}
      {res && (
        <div className="mt-2">
          {res.sitios.length === 0 ? (
            <p className="text-sm text-red-700">A las {res.hora} no hay mesa para {personas}.</p>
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
                  <button type="button" className={BTN} onClick={() => sentar(s)} disabled={cargando}>Sentar aquí</button>
                </li>
              ))}
            </ul>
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
  onClose,
  onFijar,
  onEstadoExterna,
  onGuardarDetalles,
}: {
  r: PlanningReserva;
  data: PlanningData;
  pending: boolean;
  onClose: () => void;
  onFijar: (mesas: string[] | null) => void;
  onEstadoExterna: (estado: "confirmada" | "cancelada" | "llegado" | "no_show") => void;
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
            {r.telefono && <p className="text-sm text-gray-600">{r.telefono}</p>}
            {r.tipo === "app" && r.notas && <p className="mt-1 text-sm text-gray-700">Nota del cliente: “{r.notas}”</p>}
          </div>
          <button onClick={onClose} className="p-1 rounded hover:bg-gray-100" aria-label="Cerrar"><X className="h-5 w-5" /></button>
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
          {r.fijada ? " (puesta a mano)" : r.opcion ? " (la ha elegido el motor)" : ""}
        </p>

        {r.grande && (
          <p className="mt-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900">
            Grupo grande: las mesas se ponen a mano.
            {r.tipo === "app" && r.estado === "pendiente_aprobacion" && (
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

        <div className="mt-4 flex flex-wrap gap-2">
          {r.fijada && (
            <button type="button" className={BTN} disabled={pending} onClick={() => onFijar(null)}>
              {r.grande ? "Quitar las mesas" : "Que la coloque el motor"}
            </button>
          )}
          {r.tipo === "externa" && (
            <>
              <button type="button" className={BTN} disabled={pending} onClick={() => onEstadoExterna("llegado")}>Ha llegado</button>
              <button type="button" className={BTN} disabled={pending} onClick={() => onEstadoExterna("no_show")}>No vino</button>
              <button type="button" className={BTN} disabled={pending} onClick={() => onEstadoExterna("cancelada")}>Cancelada</button>
            </>
          )}
          {r.tipo === "app" && (
            <Link href={`/admin/dia/${data.fecha}`} className={BTN}>
              Ver en el día
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
