// Recordatorio de solicitudes sin contestar (estado «pendiente_aprobacion», sobre todo grupos):
// el equipo las aprueba o rechaza en el panel (Pendientes). La reserva ya avisa una vez al entrar;
// este recordatorio repite el aviso mientras sigan sin respuesta (cron en vercel.json).

export interface PendienteFila {
  id: string;
  nombre: string;
  apellido: string | null;
  fecha: string; // YYYY-MM-DD
  hora: string; // HH:MM o HH:MM:SS
  personas: number;
  telefono: string | null;
  notas_cliente: string | null;
  created_at: string;
}

export interface PendienteAviso extends PendienteFila {
  /** «hace 3 h», «hace 5 días»: cuánto lleva esperando respuesta */
  espera: string;
  /** «hoy» o «mañana» si es para esos días; si no, null */
  urgencia: "hoy" | "mañana" | null;
}

/** La primera hora no se recuerda: ya avisó la propia reserva al entrar. */
export const ESPERA_MINIMA_MS = 60 * 60 * 1000;

export function textoEspera(createdAt: string, ahoraMs: number): string {
  const horas = Math.max(0, Math.floor((ahoraMs - new Date(createdAt).getTime()) / 3_600_000));
  if (horas < 24) return `hace ${Math.max(1, horas)} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? "hace 1 día" : `hace ${dias} días`;
}

/** «sáb 12/12» */
export function fechaCorta(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const dia = new Date(y, m - 1, d).toLocaleDateString("es-ES", { weekday: "short" }).replace(".", "");
  return `${dia} ${d}/${m}`;
}

export function nombreCompleto(r: Pick<PendienteFila, "nombre" | "apellido">): string {
  return `${r.nombre} ${r.apellido ?? ""}`.trim();
}

export function prepararPendientes(
  filas: PendienteFila[],
  hoy: string,
  manana: string,
  ahoraMs: number,
): PendienteAviso[] {
  return filas
    .filter((r) => r.fecha >= hoy && ahoraMs - new Date(r.created_at).getTime() >= ESPERA_MINIMA_MS)
    .map((r) => ({
      ...r,
      espera: textoEspera(r.created_at, ahoraMs),
      urgencia: r.fecha === hoy ? "hoy" : r.fecha === manana ? "mañana" : null,
    }));
}

/** Título y texto de la notificación del móvil: la primera solicitud y cuántas más hay. */
export function textoPush(lista: PendienteAviso[]): { title: string; body: string } {
  const n = lista.length;
  const p = lista[0];
  const cuando = p.urgencia ? `${p.urgencia.toUpperCase()} ${p.hora.slice(0, 5)}` : `${fechaCorta(p.fecha)} ${p.hora.slice(0, 5)}`;
  const resto = n > 1 ? ` · y ${n - 1} más` : "";
  return {
    title: n === 1 ? "Solicitud sin contestar" : `${n} solicitudes sin contestar`,
    body: `${nombreCompleto(p)} · ${p.personas} p. · ${cuando} · pedida ${p.espera}${resto}`,
  };
}
