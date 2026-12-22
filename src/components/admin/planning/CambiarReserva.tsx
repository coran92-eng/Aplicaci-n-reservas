"use client";

import { useState, type FormEvent } from "react";
import { cambiarReserva, cancelarReserva } from "@/actions/motor";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { llamar } from "./conexion";
import { marcarPropia } from "./propias";
import { NoCabe } from "./NoCabe";
import { BOTON_PRINCIPAL, BOTON_SECUNDARIO, BOTON_SUAVE } from "./ui";
import { GRUPO_A_MANO, SIN_RED, type Acciones, type Respuesta } from "./useAcciones";

export const CAMPO =
  "min-h-12 rounded-xl border-2 border-cdm-linea bg-white px-3 py-2 text-lg text-cdm-tinta placeholder:text-cdm-gris/70 focus:border-cdm-verde focus:outline-none";

const fechaCorta = (f: string) => {
  const [y, m, d] = f.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
};

function CasillaEmail({ valor, onCambiar }: { valor: boolean; onCambiar: (v: boolean) => void }) {
  return (
    <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-lg text-cdm-tinta">
      <input type="checkbox" checked={valor} onChange={(e) => onCambiar(e.target.checked)} className="h-7 w-7 accent-cdm-verde" />
      Avisar al cliente por email
    </label>
  );
}

/** Cambiar día, hora, personas, nombre o teléfono de una reserva, venga de donde venga. */
export function CambiarReserva({ r, data, acciones, onHecho, onDejar }: { r: PlanningReserva; data: PlanningData; acciones: Acciones; onHecho: () => void; onDejar: () => void }) {
  // Lo que había al abrir: solo se manda lo que se toca, para no pisar cambios hechos desde otro sitio
  const [antes] = useState(() => ({ fecha: data.fecha, hora: r.hora, personas: r.personas, nombre: r.nombre, telefono: r.telefono ?? "" }));
  const [fecha, setFecha] = useState(antes.fecha);
  const [hora, setHora] = useState(antes.hora);
  const [personas, setPersonas] = useState(antes.personas);
  const [nombre, setNombre] = useState(antes.nombre);
  const [telefono, setTelefono] = useState(antes.telefono);
  const [avisar, setAvisar] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alternativas, setAlternativas] = useState<string[] | null>(null);
  const web = r.fuente === "app";
  // Quien ya está sentado no se puede pasar a otro día
  const sentada = r.estado === "llegado";
  const horas = data.slots.includes(antes.hora) ? data.slots : [antes.hora, ...data.slots];

  async function guardar(forzar = false) {
    if (guardando) return;
    if (!fecha) return setError("Elige el día.");
    if (!nombre.trim()) return setError("Pon el nombre.");
    const cambios = {
      fecha: fecha !== antes.fecha ? fecha : undefined,
      hora: hora !== antes.hora ? hora : undefined,
      personas: personas !== antes.personas ? personas : undefined,
      nombre: nombre.trim() !== antes.nombre ? nombre.trim() : undefined,
      telefono: telefono.trim() !== antes.telefono ? telefono.trim() : undefined,
    };
    const tocaCliente = Boolean(cambios.fecha || cambios.hora || cambios.personas);
    setGuardando(true);
    setError(null);
    marcarPropia(r.id);
    const l = await llamar(() => cambiarReserva({ tipo: r.tipo, id: r.id, ...cambios, forzar, avisar: web && avisar }));
    setGuardando(false);
    if (l.tipo === "sin_red") return setError(SIN_RED);
    if (l.tipo === "sesion") return;
    if (l.tipo === "error") return setError("No se ha podido guardar. Prueba otra vez.");
    const res = l.res as Respuesta & { avisado?: boolean };
    if (!res.ok) {
      if (res.error === "no_cabe") return setAlternativas(res.alternativas ?? []);
      setError(
        res.error === "estado_cambiado"
          ? "Esa reserva ya había cambiado desde otro sitio. Cierra y vuelve a abrirla."
          : res.error === "ya_sentada"
            ? "Ya están sentados: no se puede cambiar de día"
          : res.error === "fecha_past"
            ? "Ese día ya ha pasado."
            : "No se ha podido guardar. Prueba otra vez.",
      );
      return void acciones.refrescarSeguro();
    }
    const email = !web || !tocaCliente
      ? ""
      : res.pendiente
        ? " Pasa a ser un grupo grande: queda por aprobar y se avisará al cliente cuando el administrador la apruebe."
      : res.avisado
        ? " Le hemos avisado por email."
        : avisar && r.estado === "pendiente_aprobacion"
          ? " No se le avisa todavía: está por validar."
          : avisar
            ? " OJO: no se ha podido avisar por email, llámale."
            : " No se ha avisado al cliente.";
    const grupo = res.mesasAMano && !res.pendiente ? ` ${GRUPO_A_MANO}.` : "";
    acciones.avisar(`Cambiada.${cambios.fecha ? ` Ahora es el ${fechaCorta(fecha)}.` : ""}${grupo}${email}`, {
      tono: email.includes("OJO") || grupo || res.pendiente ? "mal" : "bien",
      ms: email.includes("OJO") || grupo || res.pendiente || cambios.fecha ? 15000 : 8000,
      boton: cambios.fecha ? { texto: "Ver ese día", hacer: () => void acciones.irA(`/admin/planning/${fecha}?reserva=${r.id}`) } : undefined,
    });
    onHecho();
  }

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    void guardar();
  };

  return (
    <form onSubmit={enviar} className="mt-3 rounded-2xl border-2 border-cdm-verde bg-cdm-fondo/60 p-4">
      <p className="mb-3 text-lg font-bold text-cdm-tinta">Cambiar la reserva</p>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col text-base text-cdm-gris">
          Día
          <input type="date" value={fecha} min={data.fecha < data.hoy ? data.fecha : data.hoy} onChange={(e) => { setFecha(e.target.value); setAlternativas(null); }} disabled={sentada} className={`${CAMPO} disabled:opacity-50`} />
          {sentada && <span className="text-sm">Ya están sentados: no se puede cambiar de día</span>}
        </label>
        <label className="flex flex-col text-base text-cdm-gris">
          Hora
          <select value={hora} onChange={(e) => { setHora(e.target.value); setAlternativas(null); }} className={CAMPO}>
            {horas.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </label>
        <div className="flex flex-col text-base text-cdm-gris">
          Personas
          <div className="flex items-center rounded-xl border-2 border-cdm-linea bg-white">
            <button type="button" className="h-12 w-16 text-2xl font-bold text-cdm-tinta" onClick={() => { setPersonas((p) => Math.max(1, p - 1)); setAlternativas(null); }} aria-label="Una persona menos">−</button>
            <span className="flex-1 text-center text-xl font-bold text-cdm-tinta">{personas}</span>
            <button type="button" className="h-12 w-16 text-2xl font-bold text-cdm-tinta" onClick={() => { setPersonas((p) => Math.min(60, p + 1)); setAlternativas(null); }} aria-label="Una persona más">+</button>
          </div>
        </div>
        <label className="flex flex-col text-base text-cdm-gris">
          Teléfono
          <input type="tel" inputMode="tel" value={telefono} onChange={(e) => setTelefono(e.target.value)} maxLength={40} autoComplete="off" className={CAMPO} />
        </label>
        <label className="col-span-2 flex flex-col text-base text-cdm-gris">
          Nombre
          <input value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} autoComplete="off" className={CAMPO} />
        </label>
      </div>
      {web && <CasillaEmail valor={avisar} onCambiar={setAvisar} />}
      {alternativas && (
        <NoCabe alternativas={alternativas} onHora={(h) => { setHora(h); setAlternativas(null); }} onForzar={() => void guardar(true)} disabled={guardando} />
      )}
      {error && <p className="mt-3 text-lg font-bold text-tarde-fuerte" role="alert">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" className={`${BOTON_PRINCIPAL} min-h-12 px-6 text-lg`} disabled={guardando}>
          {guardando ? "Guardando…" : "Guardar cambios"}
        </button>
        <button type="button" className={BOTON_SUAVE} onClick={onDejar}>Dejarla como estaba</button>
      </div>
    </form>
  );
}

/** Cancelar en dos pasos: primero se pregunta (y si se avisa por email), luego se cancela. */
export function CancelarReserva({ r, acciones, onHecho, onDejar }: { r: PlanningReserva; acciones: Acciones; onHecho: () => void; onDejar: () => void }) {
  const [avisar, setAvisar] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const web = r.fuente === "app";

  async function cancelar() {
    setGuardando(true);
    setError(null);
    marcarPropia(r.id);
    const l = await llamar(() => cancelarReserva({ tipo: r.tipo, id: r.id, avisar: web && avisar }));
    setGuardando(false);
    if (l.tipo === "sin_red") return setError(SIN_RED);
    if (l.tipo === "sesion") return;
    if (l.tipo === "error" || !l.res.ok) {
      setError("No se ha podido cancelar. Prueba otra vez.");
      return void acciones.refrescarSeguro();
    }
    const email = !web ? "" : l.res.avisado ? " Avisado por email (si la recuperas, llámale)." : avisar ? " OJO: no se ha podido avisar por email." : " No se ha avisado al cliente.";
    acciones.avisar(`${r.nombre}: cancelada.${email}`, { boton: { texto: "Deshacer", hacer: () => void acciones.recuperar(r) } });
    onHecho();
  }

  return (
    <div className="mt-3 rounded-2xl border-2 border-tarde-borde bg-tarde-fondo p-4">
      <p className="text-lg font-bold text-tarde-texto">
        ¿Cancelar la reserva de {r.nombre} ({r.personas} p, {r.hora})?
      </p>
      {web && <CasillaEmail valor={avisar} onCambiar={setAvisar} />}
      {error && <p className="mt-2 text-lg font-bold text-tarde-fuerte" role="alert">{error}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        <button type="button" onClick={cancelar} disabled={guardando} className="min-h-12 rounded-xl bg-tarde-fuerte px-6 text-lg font-bold text-white disabled:opacity-50">
          {guardando ? "Cancelando…" : "Sí, cancelar"}
        </button>
        <button type="button" onClick={onDejar} className={`${BOTON_SECUNDARIO} min-h-12`}>No, volver</button>
      </div>
    </div>
  );
}
