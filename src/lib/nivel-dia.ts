// Color del puntito de cada día en el calendario de reservas (público y embebido).
//
// Criterio de Coran (6/12/2026):
//   verde    sin reservas
//   amarillo desde 1 reserva
//   naranja  desde 4 reservas
//   rojo     lleno: no queda ninguna hora libre en la app
// Antes solo contaba la ocupación sobre el tope por franja × 6, y con el volumen real de la app
// casi todos los días salían en verde («parecemos un bar vacío»).
//
// El color es solo informativo: no bloquea el día. Cuenta las reservas de la app (confirmadas o
// llegadas), no las de TheFork. Un día sale lleno cuando todas sus franjas están bloqueadas
// (por ejemplo, con «Cierre rápido» en el panel) o, con el tope por franja activo, todas llenas.
// Si un día se acerca al tope de personas (un grupo grande), también sube de color aunque haya
// pocas reservas, pero solo «lleno» lo pone en rojo.

export type NivelDia = "ok" | "mid" | "hi" | "full";

export const RESERVAS_AMARILLO = 1;
export const RESERVAS_NARANJA = 4;

/** Franjas que cuenta el cálculo por personas: unas 3 de comida y 3 de cena. */
const FRANJAS_POR_DIA = 6;

/** Mesa de referencia para decidir si un día está lleno (la que viene marcada en el formulario). */
export const PERSONAS_REFERENCIA_LLENO = 2;

export function nivelDia(
  reservas: number,
  personas: number,
  topePersonasFranja: number,
  lleno = false
): NivelDia {
  if (lleno) return "full";
  const capacidadDia = topePersonasFranja * FRANJAS_POR_DIA;
  const ratio = capacidadDia > 0 ? personas / capacidadDia : 0;
  if (reservas >= RESERVAS_NARANJA || ratio >= 0.9) return "hi";
  if (reservas >= RESERVAS_AMARILLO || ratio >= 0.6) return "mid";
  return "ok";
}

/** Reservas y personas por día a partir de las filas { fecha, personas } de la tabla reservas. */
export function ocupacionPorDia(filas: ReadonlyArray<{ fecha: string; personas: number }>) {
  const personas: Record<string, number> = {};
  const reservas: Record<string, number> = {};
  for (const r of filas) {
    personas[r.fecha] = (personas[r.fecha] ?? 0) + r.personas;
    reservas[r.fecha] = (reservas[r.fecha] ?? 0) + 1;
  }
  return { personas, reservas };
}

type Franjas = readonly string[] | ((fecha: string) => readonly string[]);

/**
 * Días sin ninguna hora libre en la app para una mesa de `personasRef`, con la misma regla que
 * getAvailableSlots (franjas bloqueadas y, si está activo, el tope por franja). No tiene en cuenta
 * las horas que ya han pasado hoy: un día no sale «lleno» solo porque sea tarde.
 */
export function diasLlenos(opts: {
  filas: ReadonlyArray<{ fecha: string; hora: string; personas: number }>;
  bloqueadas: ReadonlyArray<{ fecha: string; hora: string }>;
  /** Las horas que se pueden reservar: una lista, o las de cada día (el cierre cambia según el día) */
  franjas: Franjas;
  topeActivo: boolean;
  topePersonas: number;
  personasRef?: number;
}): string[] {
  const { filas, bloqueadas, franjas, topeActivo, topePersonas } = opts;
  const personasRef = opts.personasRef ?? PERSONAS_REFERENCIA_LLENO;

  const bloqueadasPorDia = new Map<string, Set<string>>();
  for (const b of bloqueadas) {
    const set = bloqueadasPorDia.get(b.fecha) ?? new Set<string>();
    set.add(b.hora.slice(0, 5));
    bloqueadasPorDia.set(b.fecha, set);
  }
  const ocupacion = new Map<string, Record<string, number>>();
  for (const r of filas) {
    const dia = ocupacion.get(r.fecha) ?? {};
    const hora = r.hora.slice(0, 5);
    dia[hora] = (dia[hora] ?? 0) + r.personas;
    ocupacion.set(r.fecha, dia);
  }

  // Solo puede estar lleno un día con franjas bloqueadas o, con el tope activo, con reservas.
  const candidatos = new Set<string>(bloqueadasPorDia.keys());
  if (topeActivo) for (const fecha of ocupacion.keys()) candidatos.add(fecha);

  const llenos: string[] = [];
  for (const fecha of candidatos) {
    const bloq = bloqueadasPorDia.get(fecha);
    const ocu = ocupacion.get(fecha) ?? {};
    const quedaHueco = (typeof franjas === "function" ? franjas(fecha) : franjas).some((franja) => {
      if (bloq?.has(franja)) return false;
      if (topeActivo && (ocu[franja] ?? 0) + personasRef > topePersonas) return false;
      return true;
    });
    if (!quedaHueco) llenos.push(fecha);
  }
  return llenos.sort();
}

/**
 * Color de cada día con reservas o lleno; los días que no salen aquí son verdes. Se calcula en el
 * servidor y al navegador solo le llega el color, no cuántas reservas o personas hay.
 */
export function nivelesPorDia(opts: {
  filas: ReadonlyArray<{ fecha: string; hora: string; personas: number }>;
  bloqueadas: ReadonlyArray<{ fecha: string; hora: string }>;
  franjas: Franjas;
  topeActivo: boolean;
  topePersonas: number;
}): Record<string, NivelDia> {
  const { personas, reservas } = ocupacionPorDia(opts.filas);
  const llenos = new Set(diasLlenos(opts));
  const niveles: Record<string, NivelDia> = {};
  for (const fecha of new Set([...Object.keys(reservas), ...llenos])) {
    const nivel = nivelDia(reservas[fecha] ?? 0, personas[fecha] ?? 0, opts.topePersonas, llenos.has(fecha));
    if (nivel !== "ok") niveles[fecha] = nivel;
  }
  return niveles;
}
