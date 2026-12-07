import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { sendPushToAll } from "@/lib/push";
import { sendAdminPendientesRecordatorio } from "@/lib/emails";
import { addDaysToDate, todayBarcelona } from "@/lib/utils";
import { prepararPendientes, textoPush, type PendienteFila } from "@/lib/pendientes-aviso";

export const dynamic = "force-dynamic";

// Recordatorio de solicitudes sin contestar. vercel.json: 10:00, 15:00 y 19:00 UTC
// (11:00, 16:00 y 20:00 en invierno; una hora más en verano). Hace falta el plan Pro:
// en Hobby los cron solo pueden pasar una vez al día.
// Solo escribe al bar (notificación del panel y ADMIN_EMAIL), nunca a clientes, y avisa
// de todas las que sigan pendientes, para hoy o más adelante, que lleven más de una hora.
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const hoy = todayBarcelona();
  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("reservas")
    .select("id, nombre, apellido, fecha, hora, personas, telefono, notas_cliente, created_at")
    .eq("estado", "pendiente_aprobacion")
    .gte("fecha", hoy)
    .order("fecha")
    .order("hora");

  if (error) {
    console.error("[PENDIENTES] Error leyendo reservas:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const lista = prepararPendientes((data ?? []) as PendienteFila[], hoy, addDaysToDate(hoy, 1), Date.now());
  if (!lista.length) return NextResponse.json({ pendientes: 0 });

  const { title, body } = textoPush(lista);
  const [push, email] = await Promise.allSettled([
    sendPushToAll({ title, body, url: "/admin/pendientes" }),
    sendAdminPendientesRecordatorio(lista),
  ]);

  const resumen = {
    pendientes: lista.length,
    push: push.status === "fulfilled" ? "ok" : `error: ${push.reason instanceof Error ? push.reason.message : String(push.reason)}`,
    email: email.status === "fulfilled" ? email.value : false,
  };
  console.log("[PENDIENTES]", JSON.stringify(resumen));
  return NextResponse.json(resumen);
}
