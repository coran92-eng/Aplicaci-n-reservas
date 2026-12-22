// ¿Hay conexión con la app? Un solo sitio para saberlo. En el bar el wifi se cae: antes de refrescar,
// cambiar de día o guardar algo se pregunta a /api/salud, porque si Next pide una pantalla sin red
// acaba en la página de error del navegador y el iPad se queda sin planning.
import { useSyncExternalStore } from "react";

type Estado = {
  online: boolean;
  /** Cuándo llegaron los datos que se están viendo */
  datos: number | null;
};

const INICIAL: Estado = { online: true, datos: null };
let estado = INICIAL;
const oyentes = new Set<() => void>();

function poner(cambios: Partial<Estado>) {
  const nuevo = { ...estado, ...cambios };
  if (nuevo.online === estado.online && nuevo.datos === estado.datos) return;
  estado = nuevo;
  oyentes.forEach((f) => f());
}

const suscribir = (f: () => void) => {
  oyentes.add(f);
  return () => {
    oyentes.delete(f);
  };
};

export const useConexion = () => useSyncExternalStore(suscribir, () => estado, () => INICIAL);
export const datosRecibidos = () => poner({ datos: Date.now() });

/** Pregunta al servidor (corte a los 5 s) y apunta la respuesta. */
export async function hayConexion(): Promise<boolean> {
  let ok = false;
  if (navigator.onLine !== false) {
    const corte = new AbortController();
    const t = setTimeout(() => corte.abort(), 5000);
    try {
      ok = (await fetch("/api/salud", { cache: "no-store", signal: corte.signal })).ok;
    } catch {
      ok = false;
    } finally {
      clearTimeout(t);
    }
  }
  poner({ online: ok });
  return ok;
}

/** La sesión ha caducado: Next redirige lanzando un error con este «digest». No hay que tragárselo. */
export function esRedireccion(e: unknown): boolean {
  const digest = (e as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

export type Llamada<T> = { tipo: "ok"; res: T } | { tipo: "sin_red" } | { tipo: "error" } | { tipo: "sesion" };

/** Una acción de servidor sin sustos: si falla la red, la pantalla se queda como está. */
export async function llamar<T>(accion: () => Promise<T>): Promise<Llamada<T>> {
  if (!(await hayConexion())) return { tipo: "sin_red" };
  let t: ReturnType<typeof setTimeout> | undefined;
  try {
    // Con el wifi a medias una acción puede quedarse colgada: a los 15 s se da por no guardada
    const res = await Promise.race([
      accion(),
      new Promise<never>((_, no) => {
        t = setTimeout(() => no(new Error("sin respuesta")), 15000);
      }),
    ]);
    if (res !== undefined) return { tipo: "ok", res };
    // Sesión caducada: la acción no devuelve nada. Normalmente Next ya lleva a la pantalla del PIN; si
    // la ha cortado antes el middleware, se queda quieto: se recarga para que pida entrar otra vez.
    setTimeout(() => window.location.reload(), 1000);
    return { tipo: "sesion" };
  } catch (e) {
    if (esRedireccion(e)) throw e;
    return (await hayConexion()) ? { tipo: "error" } : { tipo: "sin_red" };
  } finally {
    clearTimeout(t);
  }
}
