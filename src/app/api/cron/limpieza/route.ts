import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { todayBarcelona } from "@/lib/utils";
import { fechaCorte, marcaCorte } from "@/lib/limpieza";

export const dynamic = "force-dynamic";

// Limpieza mensual de datos personales de más de dos años (vercel.json: el día 1 a las 04:00 UTC).
// El orden importa por las claves ajenas: reservas.cliente_id apunta a clientes, así que las
// reservas se borran antes que los clientes. whatsapp_logs y resena_envios cuelgan de reservas
// con borrado en cascada: sus filas de esas reservas se van solas y no salen en el recuento.
// Si un paso falla, se siguen los demás y la respuesta es 500 con el detalle.

type Tabla = "whatsapp_logs" | "reservas_externas" | "reservas" | "audit_log" | "clientes";

/** Los clientes de más de dos años que ya no tienen ninguna reserva. */
async function borrarClientesSinReservas(sc: ReturnType<typeof createServiceClient>, marca: string): Promise<number> {
  const ids: string[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await sc
      .from("clientes")
      .select("id")
      .lt("created_at", marca)
      .order("id")
      .range(desde, desde + 999);
    if (error) throw new Error(error.message);
    ids.push(...(data ?? []).map((c) => c.id as string));
    if (!data || data.length < 1000) break;
  }

  let borrados = 0;
  for (let i = 0; i < ids.length; i += 100) {
    const trozo = ids.slice(i, i + 100);
    const { data: usados, error: errorUsados } = await sc
      .from("reservas")
      .select("cliente_id")
      .in("cliente_id", trozo);
    if (errorUsados) throw new Error(errorUsados.message);
    const conReserva = new Set((usados ?? []).map((r) => r.cliente_id as string));
    const libres = trozo.filter((id) => !conReserva.has(id));
    if (libres.length === 0) continue;
    const { count, error } = await sc.from("clientes").delete({ count: "exact" }).in("id", libres);
    if (error) throw new Error(error.message);
    borrados += count ?? 0;
  }
  return borrados;
}

export async function GET(request: Request) {
  // Borra datos: sin CRON_SECRET no se ejecuta nunca.
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const corte = fechaCorte(todayBarcelona());
  const marca = marcaCorte(corte);
  const sc = createServiceClient();

  const borrados: Record<Tabla, number> = {
    whatsapp_logs: 0,
    reservas_externas: 0,
    reservas: 0,
    audit_log: 0,
    clientes: 0,
  };
  const errores: { tabla: Tabla; error: string }[] = [];

  const pasos: { tabla: Tabla; borrar: () => PromiseLike<{ count: number | null; error: { message: string } | null }> }[] = [
    { tabla: "whatsapp_logs", borrar: () => sc.from("whatsapp_logs").delete({ count: "exact" }).lt("sent_at", marca) },
    { tabla: "reservas_externas", borrar: () => sc.from("reservas_externas").delete({ count: "exact" }).lt("fecha", corte) },
    { tabla: "reservas", borrar: () => sc.from("reservas").delete({ count: "exact" }).lt("fecha", corte) },
    { tabla: "audit_log", borrar: () => sc.from("audit_log").delete({ count: "exact" }).lt("created_at", marca) },
  ];

  for (const paso of pasos) {
    try {
      const { count, error } = await paso.borrar();
      if (error) throw new Error(error.message);
      borrados[paso.tabla] = count ?? 0;
    } catch (err) {
      errores.push({ tabla: paso.tabla, error: String(err instanceof Error ? err.message : err) });
    }
  }

  try {
    borrados.clientes = await borrarClientesSinReservas(sc, marca);
  } catch (err) {
    errores.push({ tabla: "clientes", error: String(err instanceof Error ? err.message : err) });
  }

  if (errores.length > 0) console.error("[CRON limpieza] Pasos con error:", errores);
  return NextResponse.json({ corte, borrados, errores }, { status: errores.length > 0 ? 500 : 200 });
}
