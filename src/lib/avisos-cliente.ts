// Emails al cliente cuando el bar cambia o cancela su reserva (desde el planning o desde «Hoy»).
// Solo servidor. Nunca fallan hacia fuera: devuelven si el cliente se ha enterado o no.
import { sendCancellationEmail, sendConfirmationEmail } from "@/lib/emails";
import { anotarEmail, guardarFila } from "@/lib/motor-db";

/** Los «sin reserva» llevan una dirección inventada: a esas no se escribe. */
export const emailReal = (email: string | null | undefined): email is string => !!email && !email.endsWith("@internal.local");

interface Datos {
  id: string;
  nombre: string;
  apellido: string;
  email: string;
  fecha: string;
  /** «HH:MM:SS» */
  hora: string;
  personas: number;
  idioma: "es" | "ca" | "en";
}

/**
 * Manda los datos nuevos con el enlace nuevo (`token`, ya guardado). Si el email no sale, el cliente no
 * tiene ese enlace: se le deja valiendo el `tokenAnterior` y queda la marca «sin email».
 */
export async function avisarCambio(r: Datos, token: string, tokenAnterior: string): Promise<boolean> {
  try {
    await sendConfirmationEmail({ ...r, cancel_token: token }, { cambio: true });
    await anotarEmail(r.id, true);
    return true;
  } catch (err) {
    console.error("[EMAIL_FAILED] Cambio hecho por el bar:", err);
    await guardarFila("reservas", r.id, { cancel_token: tokenAnterior }, { token });
    await anotarEmail(r.id, false, "No le llegó el email con el cambio");
    return false;
  }
}

export async function avisarCancelacion(r: Datos, token: string): Promise<boolean> {
  try {
    await sendCancellationEmail({ ...r, cancel_token: token });
    return true;
  } catch (err) {
    console.error("[EMAIL_FAILED] Cancelación hecha por el bar:", err);
    return false;
  }
}

/** Lo que hay que guardar cuando cambia el día o la hora: enlace válido hasta una semana después, y recordatorio y reconfirmación otra vez. */
export function reiniciarAvisos(fecha: string): Record<string, unknown> {
  const [y, m, d] = fecha.split("-").map(Number);
  return { cancel_token_expires_at: new Date(Date.UTC(y, m - 1, d + 7)).toISOString(), recordatorio_enviado: false, reconfirmado: false };
}
