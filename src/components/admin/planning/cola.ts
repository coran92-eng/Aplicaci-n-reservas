// «Ha llegado», «No vino» y «Se han ido» no se pierden sin wifi: van a una cola (en memoria y, si el
// navegador deja, guardada en el iPad) y se envían en orden al volver la conexión.
import { useSyncExternalStore } from "react";
import { marcarEstado, terminarReserva } from "@/actions/motor";
import { encolar, siguienteEnCola, trasEnviar, type AccionCola, type EnCola, type Ocupante } from "@/lib/sala";
import { llamar } from "./conexion";

const CLAVE = "cdm-cola";
type Estado = { cola: EnCola[]; atascada: boolean };
const VACIO: Estado = { cola: [], atascada: false };
let estado: Estado | null = null;
const oyentes = new Set<() => void>();

function actual(): Estado {
  if (!estado) {
    estado = VACIO;
    try {
      const guardada = JSON.parse(window.localStorage.getItem(CLAVE) ?? "[]");
      if (Array.isArray(guardada) && guardada.length) estado = { cola: guardada, atascada: true };
    } catch {
      /* sin almacenamiento: la cola vive solo en memoria */
    }
  }
  return estado;
}

function poner(cambios: Partial<Estado>) {
  estado = { ...actual(), ...cambios };
  try {
    window.localStorage.setItem(CLAVE, JSON.stringify(estado.cola));
  } catch {
    /* sin almacenamiento */
  }
  oyentes.forEach((f) => f());
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

export const useCola = () => useSyncExternalStore(suscribir, actual, () => VACIO);

export const apuntarEnCola = (x: EnCola) => poner({ cola: encolar(actual().cola, x) });

export const enCola = (id: string, accion: AccionCola) => actual().cola.some((x) => x.id === id && x.accion === accion);
export const quitarDeCola = (id: string, accion: AccionCola) =>
  poner({ cola: actual().cola.filter((x) => !(x.id === id && x.accion === accion)) });

const ACCION_TEXTO: Record<AccionCola, string> = { llegado: "Ha llegado", no_show: "No vino", se_han_ido: "Se han ido" };

const MOTIVO: Record<string, string> = {
  por_aprobar: "aún está por aprobar, y eso lo hace el administrador",
  aun_no_es_hoy: "es para otro día",
  aun_no_ha_empezado: "aún no ha llegado su hora",
};

const ejecutar = (x: EnCola) =>
  x.accion === "se_han_ido"
    ? terminarReserva({ tipo: x.tipo, id: x.id })
    : marcarEstado({ tipo: x.tipo, id: x.id, estado: x.accion, mesas: x.mesas, seFueron: x.seFueron });

/** La mesa ya está libre: el toque parado vuelve a la cola. */
export const desbloquear = (id: string) => poner({ cola: actual().cola.map((x) => (x.id === id ? { ...x, ocupante: undefined } : x)) });
/** Se deja sin hacer (se elegirá otra mesa). */
export const descartarDeCola = (id: string) => poner({ cola: actual().cola.filter((x) => x.id !== id) });

let envio: Promise<void> | null = null;

/** Envía lo que haya, en orden. Se para en cuanto falta la red; si ya había cambiado, se descarta avisando. */
export function enviarCola(avisar: (texto: string) => void): Promise<void> {
  if (envio) return envio;
  envio = (async () => {
    for (let x = siguienteEnCola(actual().cola); x; x = siguienteEnCola(actual().cola)) {
      const item = x;
      const l = await llamar(() => ejecutar(item));
      const res = l.tipo === "ok" ? (l.res as { ok: boolean; error?: string; ocupante?: Ocupante }) : null;
      // En la mesa sigue otra gente: se queda parado (y guardado) hasta que alguien decida
      if (res && !res.ok && res.error === "mesa_ocupada" && res.ocupante) {
        poner({ cola: actual().cola.map((y) => (y === item ? { ...y, ocupante: res.ocupante } : y)) });
        continue;
      }
      const que = trasEnviar(res, item.intentos);
      if (que === "esperar") {
        // Solo cuentan los errores que el servidor contesta; sin respuesta se espera sin límite
        const cola = res ? actual().cola.map((y) => (y === item ? { ...y, intentos: (y.intentos ?? 0) + 1 } : y)) : actual().cola;
        poner({ cola, atascada: true });
        return;
      }
      poner({ cola: actual().cola.filter((y) => y !== item) });
      if (que === "rendirse") {
        avisar(`No se ha podido guardar «${ACCION_TEXTO[item.accion]}» de ${item.nombre}. Prueba a marcarlo otra vez.`);
      } else if (que === "descartar") {
        avisar(`No se ha guardado «${ACCION_TEXTO[item.accion]}» de ${item.nombre}: ${MOTIVO[res?.error ?? ""] ?? "la reserva había cambiado desde otro sitio"}.`);
      }
    }
    poner({ atascada: false });
  })().finally(() => {
    envio = null;
  });
  return envio;
}
