// Avisos que la web de reservas enseña al elegir ciertos días, debajo de las horas
// (p. ej. noches en que solo se sirve un menú). Así nadie reserva sin saberlo.
// Clave: fecha AAAA-MM-DD → sufijo de la traducción form.aviso_<sufijo> en messages/*.json.
// Cuando pase la fecha, se puede borrar la línea (o dejarla: un día pasado ya no se puede elegir).
export const AVISOS_FECHA: Record<string, string> = {
  "2026-12-24": "nochebuena",
};

export function avisoDeFecha(fecha: string | null | undefined): string | null {
  if (!fecha) return null;
  return AVISOS_FECHA[fecha] ?? null;
}
