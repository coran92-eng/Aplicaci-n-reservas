// Las reservas que se apuntan o se tocan desde este iPad no tienen que sonar como «nuevas» ni avisar
// de que han desaparecido.
const ids = new Set<string>();
let esperadas: { fecha: string; hora: string; personas: number; hasta: number }[] = [];

export const marcarPropia = (id: string) => ids.add(id);

/** Antes de apuntar (el servidor puede pintar la reserva antes de decirnos su id). */
export function esperarPropia(fecha: string, hora: string, personas: number) {
  esperadas.push({ fecha, hora, personas, hasta: Date.now() + 30_000 });
}

export function esPropia(r: { id: string; hora: string; personas: number }, fecha: string): boolean {
  if (ids.has(r.id)) return true;
  esperadas = esperadas.filter((e) => e.hasta > Date.now());
  const i = esperadas.findIndex((e) => e.fecha === fecha && e.hora === r.hora && e.personas === r.personas);
  if (i < 0) return false;
  esperadas.splice(i, 1);
  ids.add(r.id);
  return true;
}
