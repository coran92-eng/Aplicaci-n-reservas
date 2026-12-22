/**
 * Fecha de corte de la limpieza mensual: lo que tenga más de dos años se borra, como dice la
 * política de privacidad. Son funciones puras (sin base de datos) para poder probarlas.
 */

const FECHA_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Hoy menos dos años, en formato YYYY-MM-DD. El 29 de febrero, si el año de corte no es bisiesto, cae al 28. */
export function fechaCorte(hoy: string): string {
  const m = FECHA_RE.exec(hoy);
  if (!m) throw new Error(`Fecha no válida: ${hoy}`);
  const [anio, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const real = new Date(Date.UTC(anio, mes - 1, dia));
  if (real.getUTCFullYear() !== anio || real.getUTCMonth() !== mes - 1 || real.getUTCDate() !== dia) {
    throw new Error(`Fecha no válida: ${hoy}`);
  }
  const anioCorte = anio - 2;
  const diasDelMes = new Date(Date.UTC(anioCorte, mes, 0)).getUTCDate();
  const diaCorte = Math.min(dia, diasDelMes);
  return `${anioCorte}-${String(mes).padStart(2, "0")}-${String(diaCorte).padStart(2, "0")}`;
}

/** Para columnas con hora (created_at, sent_at): el principio del día de corte en UTC. */
export function marcaCorte(corte: string): string {
  return `${corte}T00:00:00.000Z`;
}
