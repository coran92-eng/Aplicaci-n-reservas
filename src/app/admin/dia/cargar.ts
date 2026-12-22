import { createServiceClient } from "@/lib/supabase/server";
import { apunteApp, apunteExterna, totalesDia, type Apunte } from "@/lib/canales";
import type { Reserva } from "@/lib/supabase/types";

/** Las reservas de un día de servicio, de todos los canales, y sus totales (los mismos que en el planning). */
export async function cargarDiaPanel(fecha: string) {
  const sc = createServiceClient();
  const [app, ext] = await Promise.all([
    sc.from("reservas").select("*").eq("fecha", fecha),
    sc.from("reservas_externas").select("id, fuente, fecha, hora, personas, nombre, telefono, estado, notas, created_at").eq("fecha", fecha),
  ]);
  if (app.error) console.error("[HOY] No se pudieron leer las reservas:", app.error.message);
  if (ext.error) console.error("[HOY] No se pudieron leer las de TheFork, teléfono y WhatsApp:", ext.error.message);

  const reservas = (app.data ?? []) as Reserva[];
  const externas: Apunte[] = ((ext.data ?? []) as Parameters<typeof apunteExterna>[0][]).map(apunteExterna);
  return { reservas, externas, totales: totalesDia([...reservas, ...externas]) };
}
