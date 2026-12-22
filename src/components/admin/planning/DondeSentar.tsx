"use client";

// «¿Dónde siento a…?»: para quien entra por la puerta (se sienta tocando la mesa) o para apuntar rápido.
import { useEffect, useState, type FormEvent } from "react";
import { Armchair, Check, Clock, Undo2 } from "lucide-react";
import { apuntarReservaRapida, buscarDondeSentar, deshacerApunte, nombrarApunte, sentarSinReserva, terminarReserva, type SitioLibre } from "@/actions/motor";
import type { PlanningData } from "@/components/admin/PlanningBoard";
import type { Ocupante } from "@/lib/sala";
import { MesaOcupada } from "./MesaOcupada";
import { esRedireccion, hayConexion } from "./conexion";
import { esperarPropia, marcarPropia } from "./propias";
import { GRUPO_A_MANO, useRefrescar, type Respuesta } from "./useAcciones";
import { CAMPO } from "./CambiarReserva";
import { BOTON_OK, BOTON_PRINCIPAL, BOTON_SECUNDARIO, BOTON_SUAVE } from "./ui";

const SIN_RED = "Sin conexión: no se ha guardado";
const BTN = BOTON_SECUNDARIO;
const BTN_MAIN = BOTON_PRINCIPAL;
const BTN_GHOST = BOTON_SUAVE;

// ── ¿Dónde siento a…? ────────────────────────────────────────────────────────

type Busqueda = { hora: string; sitios: SitioLibre[]; personas: number; ahora: boolean; cabe: boolean; alternativas: string[] };
/** Lo último que se ha hecho desde «¿Dónde siento a…?», para ponerle nombre o deshacerlo. */
type Apunte = { tipo: "app" | "externa"; id: string; texto: string; sentados: boolean; conNombre: boolean };

export function DondeSentar({ data, esHoy, abierto }: { data: PlanningData; esHoy: boolean; abierto: boolean }) {
  const refrescar = useRefrescar();
  const [personas, setPersonas] = useState(2);
  const [hora, setHora] = useState("20:00"); // solo para otros días; hoy se busca «ahora» o a la hora elegida
  // ahora: la búsqueda es para quien está en la puerta (entonces se sienta tocando la mesa)
  const [res, setRes] = useState<Busqueda | null>(null);
  const [ocupado, setOcupado] = useState<null | "Buscando…" | "Guardando…">(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [hecho, setHecho] = useState<Apunte | null>(null);
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [ocupada, setOcupada] = useState<{ ocupante: Ocupante; sitio: SitioLibre } | null>(null);

  // Al volver a abrirla, lo que se buscó para «ahora» ya no vale: se vuelve a tocar cuántos son
  useEffect(() => {
    if (abierto) setRes((r) => (r?.ahora ? null : r));
  }, [abierto]);

  async function buscar(p: number, h: string | null) {
    setOcupado("Buscando…");
    setMsg(null);
    setRes(null);
    setHecho(null);
    try {
      if (!(await hayConexion())) return setMsg("Sin conexión: ahora no puedo buscar mesa.");
      const r = await buscarDondeSentar(data.fecha, p, h ?? undefined);
      if (r.ok) setRes({ hora: r.hora, sitios: r.sitios, personas: p, ahora: h === null, cabe: r.cabe, alternativas: r.alternativas });
      else setMsg("No se pudo buscar.");
    } catch (e) {
      if (esRedireccion(e)) throw e;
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
      if (!(await hayConexion())) return setMsg(SIN_RED);
      const r = await sentarSinReserva({ fecha: data.fecha, hora: res.hora, personas: res.personas, mesas: s.mesas });
      if (r.ok && r.id) {
        setHecho({ tipo: "app", id: r.id, texto: `Sentados en ${s.nombre} · ${res.personas} p`, sentados: true, conNombre: false });
        setRes(null);
        setNombre("");
        refrescar();
      } else {
        const { error, ocupante } = r as Respuesta;
        if (error === "mesa_ocupada" && ocupante) setOcupada({ ocupante, sitio: s });
        else setMsg("No se pudo guardar. Prueba otra vez.");
      }
    } catch (e) {
      if (esRedireccion(e)) throw e;
      setMsg("No se pudo guardar. Prueba otra vez.");
    } finally {
      setOcupado(null);
    }
  }

  async function seHanIdo() {
    if (!ocupada) return;
    const { ocupante, sitio } = ocupada;
    setOcupado("Guardando…");
    try {
      if (!(await hayConexion())) return setMsg(SIN_RED);
      const r = await terminarReserva({ tipo: ocupante.tipo, id: ocupante.id });
      if (!r.ok) return setMsg("No se pudo guardar. Prueba otra vez.");
      setOcupada(null);
      setOcupado(null);
      await sentar(sitio);
    } catch (e) {
      if (esRedireccion(e)) throw e;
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
      if (!(await hayConexion())) return setMsg(SIN_RED);
      esperarPropia(data.fecha, h, p);
      const r = await apuntarReservaRapida({ fecha: data.fecha, hora: h, personas: p, nombre, telefono });
      if (r.ok) {
        marcarPropia(r.id); // apuntada aquí: sin aviso de «Nueva reserva» en este iPad
        setHecho({ tipo: "externa", id: r.id, texto: (r as Respuesta).mesasAMano ? `Apuntada. ${GRUPO_A_MANO}` : `Apuntada: ${h} · ${p} p · ${quien || "sin nombre"}`, sentados: false, conNombre: true });
        setRes(null);
        setNombre("");
        setTelefono("");
        refrescar();
      } else if (r.error === "no_cabe") {
        setRes({ ...res, cabe: false, alternativas: (r as Respuesta).alternativas ?? [] }); // las horas que aún tienen sitio
        setMsg("Ya no cabe a esa hora: acaban de coger el sitio. Mira las otras horas.");
      } else setMsg("No se pudo guardar. Prueba otra vez.");
    } catch (e) {
      if (esRedireccion(e)) throw e;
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
      if (!(await hayConexion())) return setMsg(SIN_RED);
      const r = await nombrarApunte({ tipo: hecho.tipo, id: hecho.id, nombre: n });
      if (r.ok) {
        setHecho({ ...hecho, texto: `${hecho.texto} · ${n}`, conNombre: true });
        setNombre("");
        refrescar();
      } else setMsg("No se pudo guardar el nombre.");
    } catch (e) {
      if (esRedireccion(e)) throw e;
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
      if (!(await hayConexion())) return setMsg(SIN_RED);
      marcarPropia(a.id); // que no salte el aviso de «Ya no está»
      const r = await deshacerApunte({ tipo: a.tipo, id: a.id });
      if (r.ok) {
        setHecho(null);
        setMsg(a.sentados ? "Deshecho: la mesa vuelve a estar libre." : "Deshecho: la reserva ya no está apuntada.");
        refrescar();
      } else {
        setMsg(r.error === "tarde" ? "Ya no se puede deshacer desde aquí (han pasado 15 min): ábrela en el planning." : "No se pudo deshacer. Prueba otra vez.");
      }
    } catch (e) {
      if (esRedireccion(e)) throw e;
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
    <div>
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
      {ocupada && (
        <MesaOcupada
          ocupante={ocupada.ocupante}
          disabled={!!ocupado}
          onSeHanIdo={() => void seHanIdo()}
          onOtra={() => {
            const p = res?.personas ?? personas;
            setOcupada(null);
            void buscar(p, null);
          }}
          onCerrar={() => setOcupada(null)}
        />
      )}
    </div>
  );
}
