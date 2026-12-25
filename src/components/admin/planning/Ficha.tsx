"use client";

// La ficha de una reserva: llegada, mesa, cambiar, cancelar, menú y pago.
import { useState } from "react";
import Link from "next/link";
import { Check, MoveHorizontal, Pencil, Phone, Trash2 } from "lucide-react";
import { guardarDetalles } from "@/actions/motor";
import type { PlanningData, PlanningReserva } from "@/components/admin/PlanningBoard";
import { avisosDe, horaSalida, minutosTarde, notasEditables, sinAvisosSistema, type AvisoTurno } from "@/lib/sala";
import { hhmm } from "@/lib/motor";
import { BotonConfirmar, ChipsAvisos, FUENTE, etiquetaMesa, notasDe } from "./comun";
import { BotonesMesa, LineaFicha, Pendiente, TextoTurno, Ventana } from "./piezas";
import { CAMPO } from "./CambiarReserva";
import { CambiarReserva, CancelarReserva } from "./CambiarReserva";
import { MENUS_SUGERIDOS } from "./AltaExterna";
import { BOTON_OK, BOTON_PELIGRO, BOTON_PRINCIPAL, BOTON_SECUNDARIO, PROCEDENCIA } from "./ui";
import type { Acciones } from "./useAcciones";

const BTN = BOTON_SECUNDARIO;
const BTN_MAIN = BOTON_PRINCIPAL;

export function Ficha({
  r,
  data,
  ahoraMin,
  turno,
  acciones,
  onLlegar,
  onCerrar,
  onEstirar,
}: {
  r: PlanningReserva;
  data: PlanningData;
  /** null si el día que se ve no es hoy */
  ahoraMin: number | null;
  turno: AvisoTurno | null;
  acciones: Acciones;
  onLlegar: (r: PlanningReserva) => void;
  onCerrar: () => void;
  /** Sacarla en el planning con las bolitas (sin esto, no sale el botón) */
  onEstirar?: () => void;
}) {
  const [abierto, setAbierto] = useState<null | "cambiar" | "cancelar">(null);
  const fijar = (mesas: string[] | null) => void acciones.fijar(r, mesas).then((ok) => ok && onCerrar());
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
  // Sin mesas de más: si caben en la 2, no se ofrece la 2+3 (para juntar otras está «a mano», abajo)
  const caben = data.opciones.filter((o) => o.max >= r.personas);
  const opciones = caben
    .filter((o) => o.id === r.opcion?.id || !caben.some((x) => x.mesas.length < o.mesas.length && x.mesas.every((m) => o.mesas.includes(m))))
    .map((o) => ({ ...o, ocupa: quienOcupa(o.mesas) }))
    .sort((a, b) => Number(Boolean(a.ocupa)) - Number(Boolean(b.ocupa)) || a.max - b.max || a.mesas.length - b.mesas.length);
  const libres = opciones.filter((o) => !o.ocupa);
  const ocupadas = opciones.filter((o) => o.ocupa);
  const ninguna = opciones.length === 0; // grupo más grande que cualquier mesa: se juntan a mano
  const [manual, setManual] = useState<string[]>(r.opcion?.mesas ?? []);
  const [menu, setMenu] = useState(r.menu ?? "");
  const [pago, setPago] = useState<PlanningReserva["pago"]>(r.pago);
  const [senal, setSenal] = useState(r.senal !== null ? String(r.senal) : "");
  const [notasEd, setNotasEd] = useState(r.tipo === "app" ? notasEditables(r.notasInternas) : (r.notas ?? ""));
  const alternar = (m: string) => setManual((v) => (v.includes(m) ? v.filter((x) => x !== m) : [...v, m]));
  const av = avisosDe([r.notas, sinAvisosSistema(r.notasInternas), r.menu]);
  const tarde = minutosTarde(r.estado, r.inicio, ahoraMin);
  const esHoyR = ahoraMin !== null;
  const enCurso = esHoyR && ahoraMin >= r.inicio && ahoraMin < r.inicio + r.duracion;
  const sentados = r.estado === "llegado";
  const futura = data.fecha > data.hoy; // de otro día que aún no ha llegado: ni «Ha llegado» ni «No vino»
  const sobre = sentados ? r.sobre : 0;
  const tono = tarde > 0 || sobre > 0 ? "border-tarde-borde bg-tarde-fondo" : sentados ? "border-sentado-borde bg-sentado-fondo" : "border-llega-borde bg-llega-fondo";
  const pastilla = tarde > 0 || sobre > 0 ? "bg-tarde-fuerte" : sentados ? "bg-sentado-fuerte" : "bg-llega-fuerte";
  const estadoTexto =
    tarde > 0 ? `Va ${tarde} min tarde` : sobre > 0 ? `Se pasan ${sobre} min` : sentados ? (r.terminada ? "Ya se han ido" : "Sentados") : r.estado === "pendiente_aprobacion" ? "Pendiente de validar" : "Aún no ha llegado";

  return (
    <Ventana titulo={<span className="block truncate">{r.nombre}</span>} onCerrar={onCerrar} ancho="sm:max-w-2xl" fija={abierto !== null}>
      <div className={`rounded-2xl border-2 px-4 py-3 ${tono}`}>
        <p className={`mb-1 w-fit rounded-full px-2.5 py-0.5 text-sm font-bold text-white ${pastilla}`}>{estadoTexto}</p>
        <p className="text-lg text-cdm-tinta">
          <span className="font-bold">{r.hora}–{hhmm(horaSalida(r))}</span> · {r.personas} personas ·{" "}
          <span className={`rounded px-1.5 py-0.5 text-sm font-bold ${PROCEDENCIA[r.fuente].pastilla}`}>{FUENTE[r.fuente]}</span>
          {r.opcion ? <> · <span className="font-bold">{r.opcion.nombre}</span></> : null}
        </p>
        {r.telefono && (
          <a href={`tel:${r.telefono.replace(/[^\d+]/g, "")}`} className="inline-flex min-h-11 items-center gap-2 text-lg font-bold text-cdm-verde underline">
            <Phone className="h-5 w-5" aria-hidden="true" /> {r.telefono}
          </a>
        )}
        <Pendiente r={r} />
      </div>
      <div className="mt-2">
        <LineaFicha r={r} entera />
      </div>
      <ChipsAvisos r={r} grande />
      {av.alergia && <p className="mt-3 rounded-xl bg-tarde-fuerte px-4 py-3 text-base font-bold text-white">⚠️ {notasDe(r) || av.alergia}</p>}
      {r.tipo === "app" && r.notas && !av.alergia && <p className="mt-2 text-base text-cdm-tinta">Nota del cliente: “{r.notas}”</p>}
      {sentados && <TextoTurno aviso={turno} />}

      <div className="mt-4 flex flex-wrap gap-2">
        {r.fuente !== "walkin" && !sentados && !futura && (
          <button type="button" className={`${BOTON_OK} min-h-12 px-6 text-lg`} disabled={r.pendiente === "no_show"} onClick={() => onLlegar(r)}>
            <Check className="h-5 w-5" aria-hidden="true" /> Ha llegado
          </button>
        )}
        {esHoyR && sentados && enCurso && !r.terminada && (
          <div className="w-full">
            <BotonesMesa r={r} acciones={acciones} sobre={sobre} alTerminar={onCerrar} />
          </div>
        )}
        {sentados && r.terminada && !r.pendiente && esHoyR && (
          <button type="button" className={BTN} disabled={acciones.ocupado} onClick={() => void acciones.devolver(r).then((ok) => ok && onCerrar())}>
            Aún no se han ido (devolver la mesa)
          </button>
        )}
        {sentados && r.fuente !== "walkin" && (
          <button type="button" className={BTN} disabled={acciones.ocupado} onClick={() => void acciones.esperada(r).then((ok) => ok && onCerrar())}>No ha llegado aún</button>
        )}
        {r.fuente !== "walkin" && !sentados && !futura && r.estado !== "pendiente_aprobacion" && (
          <BotonConfirmar
            className={BOTON_PELIGRO}
            disabled={r.pendiente === "no_show"}
            onConfirm={() => {
              acciones.noVino(r);
              onCerrar();
            }}
          >
            No vino
          </BotonConfirmar>
        )}
        {onEstirar && (
          <button type="button" className={BTN} onClick={onEstirar}>
            <MoveHorizontal className="h-5 w-5" aria-hidden="true" /> Más tiempo o más mesas
          </button>
        )}
        {r.tipo === "app" && data.rol === "admin" && (
          <Link href={`/admin/dia/${data.fecha}`} className={BTN}>
            Ver en el día
          </Link>
        )}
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
              disabled={acciones.ocupado}
              onClick={() => fijar(o.mesas)}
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
                  disabled={acciones.ocupado}
                  onClick={() => fijar(o.mesas)}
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
            disabled={acciones.ocupado || manual.length === 0}
            onClick={() => fijar(manual)}
          >
            Guardar {manual.length ? manual.length : ""} {manual.length === 1 ? "mesa" : "mesas"}
          </button>
        </details>

        {r.fijada && (
          <div className="mt-4">
            <button type="button" className={BTN} disabled={acciones.ocupado} onClick={() => fijar(null)}>
              {r.grande ? "Quitar las mesas" : "Que la coloque el motor"}
            </button>
          </div>
        )}

      <div className="mt-5 flex flex-wrap gap-2 border-t-2 border-cdm-linea pt-4">
        <button type="button" className={`${BTN} min-h-12`} aria-expanded={abierto === "cambiar"} onClick={() => setAbierto(abierto === "cambiar" ? null : "cambiar")}>
          <Pencil className="h-5 w-5" aria-hidden="true" /> Cambiar
        </button>
        <button type="button" className={`${BOTON_PELIGRO} min-h-12`} aria-expanded={abierto === "cancelar"} onClick={() => setAbierto(abierto === "cancelar" ? null : "cancelar")}>
          <Trash2 className="h-5 w-5" aria-hidden="true" /> Cancelar reserva
        </button>
      </div>
      {abierto === "cambiar" && <CambiarReserva r={r} data={data} acciones={acciones} onHecho={onCerrar} onDejar={() => setAbierto(null)} />}
      {abierto === "cancelar" && <CancelarReserva r={r} acciones={acciones} onHecho={onCerrar} onDejar={() => setAbierto(null)} />}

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
            disabled={acciones.ocupado}
            onClick={async () => {
              const n = senal.trim() === "" ? null : Number(senal);
              const ok = await acciones.hacer(() =>
                guardarDetalles({ tipo: r.tipo, id: r.id, menu, pago, senal: n !== null && Number.isFinite(n) ? n : null, notas: notasEd }),
              );
              if (ok) onCerrar();
            }}
          >
            Guardar menú y pago
          </button>
        </div>
    </Ventana>
  );
}
