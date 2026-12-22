"use client";

// Alta de una reserva que no entra por la web (WhatsApp, TheFork o teléfono).
import { useState } from "react";
import { crearReservaExterna } from "@/actions/motor";
import type { PlanningData } from "@/components/admin/PlanningBoard";
import { llamar } from "./conexion";
import { esperarPropia } from "./propias";
import { NoCabe } from "./NoCabe";
import { CAMPO } from "./CambiarReserva";
import { BOTON_PRINCIPAL, BOTON_SUAVE } from "./ui";
import { GRUPO_A_MANO, SIN_RED, type Respuesta } from "./useAcciones";

export const MENUS_SUGERIDOS = ["Carta", "Menú Navidad", "Menú Navidad con bebida", "Menú infantil", "Menú vegetariano"];
const BTN_MAIN = BOTON_PRINCIPAL;
const BTN_GHOST = BOTON_SUAVE;

export function AltaExterna({ data, onDone, onCancelar }: { data: PlanningData; onDone: (texto: string) => void; onCancelar: () => void }) {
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
  const [alternativas, setAlternativas] = useState<string[] | null>(null);

  async function guardar(forzar = false) {
    if (!nombre.trim()) { setErr("Pon el nombre."); return; }
    const senalNum = senal.trim() === "" ? null : Number(senal.replace(",", "."));
    if (senalNum !== null && (!Number.isFinite(senalNum) || senalNum < 0)) { setErr("La señal tiene que ser un importe en euros."); return; }
    setGuardando(true);
    setErr(null);
    esperarPropia(data.fecha, hora, personas); // apuntada aquí: que no suene como nueva
    const l = await llamar(() =>
      crearReservaExterna({
        fecha: data.fecha, hora, personas, nombre, telefono, notas, fuente,
        menu, pago: pago || null, senal: senalNum, forzar,
      }),
    );
    setGuardando(false);
    if (l.tipo === "sin_red") return setErr(SIN_RED);
    if (l.tipo === "sesion") return;
    if (l.tipo === "ok" && l.res.ok) {
      return onDone((l.res as Respuesta).mesasAMano ? `Apuntada. ${GRUPO_A_MANO}` : `Apuntada: ${hora} · ${nombre.trim()} · ${personas} p`);
    }
    if (l.tipo === "ok" && l.res.error === "no_cabe") return setAlternativas(l.res.alternativas ?? []);
    setErr("No se ha podido guardar. Prueba otra vez.");
  }

  return (
    <div>
      <p className="mb-3 text-base text-cdm-gris">Las que no entran por la web: WhatsApp, TheFork o teléfono.</p>
      <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
        <select value={fuente} onChange={(e) => setFuente(e.target.value as "thefork" | "telefono" | "whatsapp")} className={CAMPO} aria-label="Canal">
          <option value="whatsapp">WhatsApp</option>
          <option value="thefork">TheFork</option>
          <option value="telefono">Teléfono</option>
        </select>
        <select value={hora} onChange={(e) => { setHora(e.target.value); setAlternativas(null); }} className={CAMPO} aria-label="Hora">
          {data.slots.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input type="number" min={1} max={60} value={personas} onChange={(e) => { setPersonas(Number(e.target.value) || 1); setAlternativas(null); }} className={CAMPO} aria-label="Personas" />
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
      {alternativas && (
        <NoCabe
          alternativas={alternativas}
          texto="Apuntar igualmente"
          disabled={guardando}
          onHora={(h) => { setHora(h); setAlternativas(null); }}
          onForzar={() => void guardar(true)}
        />
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" className={`${BTN_MAIN} min-h-12 px-6 text-lg`} onClick={() => void guardar()} disabled={guardando}>Guardar reserva</button>
        <button type="button" className={BTN_GHOST} onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}
