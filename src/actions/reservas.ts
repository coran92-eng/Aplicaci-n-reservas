"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { reservaSchema } from "@/lib/validations";
import { normalizaOrigen } from "@/lib/origen";
import {
  sendConfirmationEmail,
  sendPendingEmail,
  sendCancellationEmail,
  sendRejectionEmail,
  sendAdminNotification,
} from "@/lib/emails";
import { requireAdmin, isAdmin } from "@/lib/require-admin";
import { sendPushToAll } from "@/lib/push";
import { sendConfirmationWhatsApp, sendPendingWhatsApp } from "@/lib/whatsapp";
import { fechaServicioBarcelona, todayBarcelona, nowBarcelona, generateTimeSlots } from "@/lib/utils";
import { avisarCambio, avisarCancelacion, emailReal, reiniciarAvisos } from "@/lib/avisos-cliente";
import { anotarEmail, cabeReserva, dentroDeHorario, fijarMesaAlLlegar, guardarFila, horasConMesaDia, sigueCabiendo } from "@/lib/motor-db";
import { headers } from "next/headers";
import type {
  Reserva,
  Configuracion,
  CancelarReservaResult,
} from "@/lib/supabase/types";

// Hoy solo se aceptan franjas con 15 min de margen. Las 00:xx son la madrugada de esta noche
// (salen después de las 23:45 en la lista de horas), así que siempre tienen margen.
function franjaConMargen(hora: string): boolean {
  const [hh, mm] = hora.slice(0, 5).split(":").map(Number);
  if (hh === 0) return true;
  const now = nowBarcelona();
  return hh * 60 + mm - (now.getHours() * 60 + now.getMinutes()) >= 15;
}

// Rate limiter basado en Supabase (funciona en entornos serverless como Vercel)
async function checkRateLimit(ip: string): Promise<boolean> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return true; // fail open si no está configurada
  try {
    const serviceClient = createServiceClient();
    const windowStart = new Date(Date.now() - 60 * 60 * 1000).toISOString();

    const { count, error } = await serviceClient
      .from("rate_limits")
      .select("id", { count: "exact", head: true })
      .eq("identifier", ip)
      .eq("action", "create_reserva")
      .gte("created_at", windowStart);

    if (error) return true;
    if ((count ?? 0) >= 10) return false;

    await serviceClient.from("rate_limits").insert({
      identifier: ip,
      action: "create_reserva",
    });

    return true;
  } catch {
    return true; // fail open
  }
}

function getClientIp(): string {
  const headersList = headers();
  return (
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headersList.get("x-real-ip") ??
    "unknown"
  );
}

export type CreateReservaResult =
  | { ok: true; id: string; estado: string; cancelToken: string; emailSent?: boolean }
  | { ok: false; error: string; field?: string; dbError?: string };

export async function createReserva(
  formData: unknown
): Promise<CreateReservaResult> {
  const parsed = reservaSchema.safeParse(formData);
  if (!parsed.success) {
    const first = parsed.error.errors[0];
    return { ok: false, error: first.message, field: first.path[0] as string };
  }

  const data = parsed.data;

  if (data.website && data.website.length > 0) {
    return { ok: true, id: "honeypot", estado: "confirmada", cancelToken: "honeypot" };
  }

  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    console.error("Missing Supabase env vars");
    return { ok: false, error: "generic", dbError: "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY" };
  }

  const ip = getClientIp();
  if (!(await checkRateLimit(ip))) {
    return { ok: false, error: "rate_limit" };
  }

  const supabase = createClient();

  const { data: configRows } = (await supabase
    .from("configuracion")
    .select("clave, valor")) as { data: Configuracion[] | null };

  const config: Record<string, unknown> = {};
  for (const row of configRows ?? []) {
    config[row.clave] = row.valor;
  }

  const limiteGrupo = (config.limite_grupo_online as number) ?? 11;
  const antelacionMax = (config.antelacion_maxima_dias as number) ?? 90;
  const topeActivo = Boolean(config.tope_por_franja_activo);
  const topePersonas = (config.tope_por_franja_personas as number) ?? 30;

  const todayStr = todayBarcelona();
  if (data.fecha < todayStr) {
    return { ok: false, error: "fecha_past", field: "fecha" };
  }

  const maxDate = new Date(todayStr);
  maxDate.setDate(maxDate.getDate() + antelacionMax);
  const maxDateStr = maxDate.toISOString().slice(0, 10);
  if (data.fecha > maxDateStr) {
    return { ok: false, error: "fecha_max", field: "fecha" };
  }

  const { data: diaCerrado } = await supabase
    .from("dias_cerrados")
    .select("id")
    .eq("fecha", data.fecha)
    .maybeSingle();

  if (diaCerrado) {
    return { ok: false, error: "dia_cerrado", field: "fecha" };
  }

  const { data: franjaBloqueada } = await supabase
    .from("franjas_bloqueadas")
    .select("id")
    .eq("fecha", data.fecha)
    .eq("hora", data.hora + ":00")
    .maybeSingle();

  if (franjaBloqueada) {
    return { ok: false, error: "franja_bloqueada", field: "hora" };
  }

  if (data.fecha === todayStr && !franjaConMargen(data.hora)) {
    return { ok: false, error: "franja_bloqueada", field: "hora" };
  }

  // Solo las horas que se ofrecen, hasta una hora antes del cierre de ese día
  if (!generateTimeSlots().includes(data.hora) || !dentroDeHorario(data.fecha, data.hora, config)) {
    return { ok: false, error: "franja_bloqueada", field: "hora" };
  }

  const esPendiente = data.personas > limiteGrupo;

  if (!esPendiente && topeActivo) {
    // Con la clave pública no se pueden leer reservas (saldrían 0): lo cuenta el servidor
    const { data: ocupadas } = (await createServiceClient()
      .from("reservas")
      .select("personas")
      .eq("fecha", data.fecha)
      .eq("hora", data.hora + ":00")
      .in("estado", ["confirmada", "llegado"])) as {
      data: Pick<Reserva, "personas">[] | null;
    };

    const total = (ocupadas ?? []).reduce((s, r) => s + r.personas, 0);
    if (total + data.personas > topePersonas) {
      return { ok: false, error: "franja_bloqueada", field: "hora" };
    }
  }

  // Motor de reservas: solo se acepta si hay mesa para el grupo a esa hora (contando TheFork).
  // null = el motor no se aplica (apagado, grupo más grande que cualquier mesa o error): se sigue igual.
  if ((await cabeReserva(data.fecha, data.hora, data.personas)) === false) {
    return { ok: false, error: "franja_bloqueada", field: "hora" };
  }

  const id = randomUUID();
  const cancelToken = randomUUID();
  // Token expires 7 days after the reservation date
  const [fy, fm, fd] = data.fecha.split("-").map(Number);
  const tokenExpiry = new Date(Date.UTC(fy, fm - 1, fd + 7)).toISOString();

  const fila = {
    id,
    cancel_token: cancelToken,
    cancel_token_expires_at: tokenExpiry,
    nombre: data.nombre.trim(),
    apellido: data.apellido.trim(),
    telefono: data.telefono,
    email: data.email.toLowerCase(),
    fecha: data.fecha,
    hora: data.hora + ":00",
    personas: data.personas,
    estado: esPendiente ? "pendiente_aprobacion" : "confirmada",
    notas_cliente: data.notas_cliente || null,
    alergias: data.alergias ?? [],
    idioma: data.idioma,
  };
  const origen = normalizaOrigen(data.origen);

  // Se guarda con la clave del servidor: con la pública, cualquiera podría insertar reservas
  // directamente en la base de datos (migración 019).
  const servidor = createServiceClient();
  const filaConOrigen: Record<string, unknown> = origen ? { ...fila, origen } : fila;
  let { error } = await servidor.from("reservas").insert(filaConOrigen);
  // Si falla con el origen (p. ej. la columna aún no existe: 012_origen.sql sin aplicar), se reserva igual sin él.
  // El origen nunca puede impedir una reserva.
  if (error && origen) {
    console.warn("Reserva sin origen (¿falta 012_origen.sql?):", error.code, error.message);
    ({ error } = await servidor.from("reservas").insert(fila));
  }

  if (error) {
    console.error("Error inserting reserva:", JSON.stringify(error));
    const dbError = process.env.NODE_ENV !== "production" ? `${error.code}: ${error.message}` : undefined;
    return { ok: false, error: "generic", dbError };
  }

  // Dos clientes pueden pedir a la vez la última mesa y pasar los dos la comprobación de antes. Ya
  // guardada, y antes de avisar a nadie, se mira otra vez: se queda quien entró primero.
  if (!esPendiente && !(await sigueCabiendo(data.fecha, id))) {
    const { error: errBorrar } = await servidor.from("reservas").delete().eq("id", id);
    if (errBorrar) await servidor.from("reservas").update({ estado: "cancelada" }).eq("id", id);
    return { ok: false, error: "franja_bloqueada", field: "hora" };
  }

  // Avisos en paralelo con el email al cliente. Se esperan antes de responder: en Vercel la función
  // se congela al devolver la respuesta y lo que quedara pendiente podía no enviarse nunca.
  const background: Promise<unknown>[] = [];

  // Push notification to all admin subscribers
  background.push(sendPushToAll({
    title: esPendiente ? "Nueva solicitud pendiente" : "Nueva reserva",
    body: `${data.nombre} ${data.apellido} · ${data.personas} pers. · ${data.hora}`,
    url: "/admin",
  }).catch((err) => console.error("[PUSH] No se pudo avisar de la reserva:", err instanceof Error ? err.message : err)));

  // Admin email with full daily schedule
  background.push((async () => {
    try {
      const sc = createServiceClient();
      const { data: diaData } = await sc
        .from("reservas")
        .select("id, nombre, apellido, hora, personas, estado")
        .eq("fecha", data.fecha)
        .neq("estado", "cancelada")
        .neq("estado", "rechazada")
        .order("hora", { ascending: true });
      await sendAdminNotification({
        tipo: esPendiente ? "nueva_pendiente" : "nueva_confirmada",
        nombre: data.nombre.trim(),
        apellido: data.apellido.trim(),
        fecha: data.fecha,
        hora: data.hora + ":00",
        personas: data.personas,
        telefono: data.telefono,
        email: data.email.toLowerCase(),
        notas: data.notas_cliente || null,
        reservasDia: (diaData ?? []) as { id: string; nombre: string; apellido: string; hora: string; personas: number; estado: string }[],
        newReservaId: id,
      });
    } catch (err) {
      console.error("[ADMIN_NOTIFY] Failed:", err);
    }
  })());

  // WhatsApp notification to client
  if (data.telefono) {
    background.push((async () => {
      try {
        const sc = createServiceClient();
        let waResult: { messageId?: string; error?: string };
        const waPhone = data.telefono;
        const waLocale = data.idioma;

        if (esPendiente) {
          waResult = await sendPendingWhatsApp({
            phone: waPhone,
            nombre: data.nombre.trim(),
            personas: data.personas,
            locale: waLocale,
          });
        } else {
          waResult = await sendConfirmationWhatsApp({
            phone: waPhone,
            nombre: data.nombre.trim(),
            fecha: data.fecha,
            hora: data.hora + ":00",
            personas: data.personas,
            locale: waLocale,
            reservaId: id,
          });
        }

        await sc.from("whatsapp_logs").insert({
          reserva_id: id,
          template: esPendiente ? "solicitud_pendiente" : "reserva_confirmada",
          phone: waPhone,
          status: waResult.error ? "failed" : "sent",
          message_id: waResult.messageId ?? null,
          error: waResult.error ?? null,
        });
      } catch (err) {
        console.error("[WHATSAPP] Failed:", err);
      }
    })());
  }

  // Upsert cliente (fire-and-forget, no bloquea la respuesta al usuario)
  try {
    const sc = createServiceClient();
    const { data: cliente } = await sc
      .from("clientes")
      .upsert(
        { email: data.email.toLowerCase(), nombre: data.nombre.trim(), apellido: data.apellido.trim(), telefono: data.telefono },
        { onConflict: "email" }
      )
      .select("id")
      .single();
    if (cliente?.id) {
      await sc.from("reservas").update({ cliente_id: cliente.id }).eq("id", id);
    }
  } catch {
    // Non-fatal: cliente upsert can fail gracefully before migration
  }

  const emailData = {
    id,
    nombre: data.nombre.trim(),
    apellido: data.apellido.trim(),
    email: data.email.toLowerCase(),
    fecha: data.fecha,
    hora: data.hora + ":00",
    personas: data.personas,
    cancel_token: cancelToken,
    idioma: data.idioma,
  };

  // Enviar email con manejo de error mejorado
  let emailSent = false;
  let emailError: string | undefined;
  try {
    if (esPendiente) {
      await sendPendingEmail(emailData);
    } else {
      await sendConfirmationEmail(emailData);
    }
    emailSent = true;
  } catch (err) {
    const errObj = err as { message?: string; name?: string; statusCode?: number };
    emailError = `${errObj.name ?? "Error"} ${errObj.statusCode ?? ""}: ${errObj.message ?? String(err)}`.trim();
    console.error("[EMAIL_FAILED] Reserva creada pero email no enviado:", {
      reservaId: id,
      email: emailData.email,
      error: err,
    });
    await anotarEmail(id, false, emailError);
  }

  await Promise.allSettled(background);

  return { ok: true, id, estado: esPendiente ? "pendiente_aprobacion" : "confirmada", cancelToken, emailSent };
}

export async function updateReserva(
  id: string,
  updates: {
    nombre?: string;
    apellido?: string;
    telefono?: string;
    email?: string;
    fecha?: string;
    hora?: string;
    personas?: number;
    notas_cliente?: string | null;
  },
  /** Mandar al cliente los datos nuevos, si cambia el día, la hora o las personas */
  avisar = false,
): Promise<{ ok: boolean; error?: string; avisado?: boolean }> {
  await requireAdmin();
  const serviceClient = createServiceClient();

  const { data: current } = await serviceClient
    .from("reservas")
    .select("nombre, apellido, email, idioma, estado, cancel_token, fecha, hora, personas")
    .eq("id", id)
    .single();
  if (!current) return { ok: false, error: "not_found" };

  // Solo se validan fecha/hora si realmente cambian: así se pueden corregir
  // nombre, teléfono, notas... en reservas de días pasados o franjas ya cerradas.
  const newFecha = updates.fecha ?? current.fecha;
  const rawHora = updates.hora ?? current.hora;
  const newHora = rawHora.length === 5 ? rawHora + ":00" : rawHora;
  const fechaChanged = newFecha !== current.fecha;
  const horaChanged = newHora.slice(0, 5) !== current.hora.slice(0, 5);

  if (fechaChanged || horaChanged) {
    if (newFecha < todayBarcelona()) return { ok: false, error: "fecha_past" };

    const { data: diaCerrado } = await serviceClient
      .from("dias_cerrados")
      .select("id")
      .eq("fecha", newFecha)
      .maybeSingle();
    if (diaCerrado) return { ok: false, error: "dia_cerrado" };

    const { data: franjaBloqueada } = await serviceClient
      .from("franjas_bloqueadas")
      .select("id")
      .eq("fecha", newFecha)
      .eq("hora", newHora)
      .maybeSingle();
    if (franjaBloqueada) return { ok: false, error: "franja_bloqueada" };
  }

  const payload: Record<string, unknown> = { ...updates };
  if (updates.hora) {
    payload.hora = updates.hora.length === 5 ? updates.hora + ":00" : updates.hora;
  }
  // Otro día: las mesas del día anterior no le sirven. Otra hora o más gente: se la vuelve a dar el motor
  if (fechaChanged) Object.assign(payload, { mesas_fijadas: null, duracion_min: null });
  const recolocar = fechaChanged || horaChanged || (updates.personas !== undefined && updates.personas !== current.personas);
  if (fechaChanged || horaChanged) Object.assign(payload, reiniciarAvisos(newFecha));
  const email = updates.email ?? current.email;
  const escribir = avisar && recolocar && current.estado === "confirmada" && emailReal(email);
  const token = escribir ? randomUUID() : current.cancel_token;
  if (escribir) payload.cancel_token = token;
  const { error } = await guardarFila("reservas", id, payload, { con018: recolocar ? { mesas_previstas: null } : {} });
  if (error) {
    console.error("Error updating reserva:", error);
    return { ok: false, error };
  }
  const avisado =
    escribir &&
    (await avisarCambio(
      {
        id,
        nombre: updates.nombre ?? current.nombre,
        apellido: updates.apellido ?? current.apellido,
        email,
        fecha: newFecha,
        hora: newHora,
        personas: updates.personas ?? current.personas,
        idioma: current.idioma,
      },
      token,
      current.cancel_token,
    ));
  revalidatePath("/admin", "layout");
  return { ok: true, avisado };
}

export async function updateEstadoReserva(
  id: string,
  estado: Reserva["estado"],
  /** Al cancelar: mandar al cliente el email de cancelación */
  avisar = false,
): Promise<{ ok: boolean; error?: string; avisado?: boolean }> {
  await requireAdmin();

  // Al volver a «confirmada» se olvida si se había marcado «Se han ido»
  const vuelve = estado === "confirmada";
  const { n, error } = await guardarFila("reservas", id, vuelve ? { estado, duracion_min: null } : { estado }, {
    estados: ["confirmada", "pendiente_aprobacion", "llegado", "no_show"],
    con018: vuelve ? { salida_at: null } : {},
  });

  if (error) {
    console.error("Error updating estado:", error);
    return { ok: false, error };
  }
  // 0 filas = la reserva estaba cancelada/rechazada: antes se devolvía ok y la UI mentía.
  if (n === 0) return { ok: false, error: "estado_cerrado" };
  if (estado === "llegado") await fijarMesaAlLlegar("reservas", id);

  let avisado = false;
  if (estado === "cancelada" && avisar) {
    const { data: r } = await createServiceClient()
      .from("reservas")
      .select("id, nombre, apellido, email, idioma, cancel_token, fecha, hora, personas")
      .eq("id", id)
      .single();
    if (r && emailReal(r.email) && r.fecha >= fechaServicioBarcelona()) avisado = await avisarCancelacion(r, r.cancel_token);
  }

  revalidatePath("/admin", "layout");
  return { ok: true, avisado };
}

export async function reactivarReserva(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const serviceClient = createServiceClient();

  const { data: reserva } = await serviceClient
    .from("reservas")
    .select("fecha, hora, estado")
    .eq("id", id)
    .single();
  if (!reserva) return { ok: false, error: "not_found" };
  if (reserva.estado !== "cancelada" && reserva.estado !== "rechazada") {
    return { ok: false, error: "no_cerrada" };
  }
  if (reserva.fecha < todayBarcelona()) return { ok: false, error: "fecha_past" };

  const { data: diaCerrado } = await serviceClient
    .from("dias_cerrados").select("id").eq("fecha", reserva.fecha).maybeSingle();
  if (diaCerrado) return { ok: false, error: "dia_cerrado" };

  const { data: franja } = await serviceClient
    .from("franjas_bloqueadas").select("id")
    .eq("fecha", reserva.fecha).eq("hora", reserva.hora).maybeSingle();
  if (franja) return { ok: false, error: "franja_bloqueada" };

  const { error } = await guardarFila("reservas", id, { estado: "confirmada", duracion_min: null }, { con018: { salida_at: null } });
  if (error) return { ok: false, error };

  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function updateNotasInternas(
  id: string,
  notas: string
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const serviceClient = createServiceClient();

  const { error } = await serviceClient
    .from("reservas")
    .update({ notas_internas: notas || null })
    .eq("id", id);

  if (error) {
    return { ok: false, error: String(error) };
  }

  return { ok: true };
}

export async function cancelarPorToken(token: string): Promise<{
  ok: boolean;
  error?: string;
  reserva?: {
    nombre: string;
    email: string;
    fecha: string;
    hora: string;
    personas: number;
    idioma: string;
    cancel_token: string;
    apellido: string;
  };
}> {
  // Un enlace roto o recortado no llega a la base de datos (p_token es uuid y daría error)
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token)) {
    return { ok: false, error: "not_found" };
  }

  const supabase = createClient();

  const { data, error } = (await supabase.rpc("cancelar_reserva", {
    p_token: token,
  })) as { data: CancelarReservaResult | null; error: unknown };

  if (error || !data) {
    // Que quede en los logs de Vercel: este fallo estuvo meses sin verse (ver 013_cancelar_reserva_token_texto.sql)
    console.error("[cancelar] cancelar_reserva falló:", error ?? "sin datos");
    return { ok: false, error: "generic" };
  }

  if (!data.success) {
    return { ok: false, error: data.error ?? "generic" };
  }

  const reservaData = {
    nombre: data.nombre!,
    apellido: data.apellido!,
    email: data.email!,
    fecha: data.fecha!,
    hora: data.hora!,
    personas: data.personas!,
    idioma: data.idioma!,
    cancel_token: token,
  };

  // Se esperan los dos envíos: en Vercel, lo que queda pendiente al responder puede no enviarse
  await Promise.allSettled([
    sendCancellationEmail(reservaData).catch(console.error),
    sendAdminNotification({
      tipo: "cancelacion",
      nombre: reservaData.nombre,
      apellido: reservaData.apellido,
      fecha: reservaData.fecha,
      hora: reservaData.hora,
      personas: reservaData.personas,
      email: reservaData.email,
    }).catch(console.error),
  ]);

  return { ok: true, reserva: reservaData };
}

export async function approveReserva(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const serviceClient = createServiceClient();

  const { data: reserva, error: fetchError } = await serviceClient
    .from("reservas")
    .select("*")
    .eq("id", id)
    .single();

  if (fetchError || !reserva) return { ok: false, error: "not_found" };

  const { data: updated, error } = await serviceClient
    .from("reservas")
    .update({ estado: "confirmada" })
    .eq("id", id)
    .eq("estado", "pendiente_aprobacion")
    .select("id");

  if (error) return { ok: false, error: String(error) };
  // La reserva cambió de estado entre la lectura y la aprobación (p. ej. el cliente la canceló)
  if (!updated || updated.length === 0) return { ok: false, error: "estado_cambiado" };

  try {
    await sendConfirmationEmail({
      id: reserva.id,
      nombre: reserva.nombre,
      apellido: reserva.apellido,
      email: reserva.email,
      fecha: reserva.fecha,
      hora: reserva.hora,
      personas: reserva.personas,
      cancel_token: reserva.cancel_token,
      idioma: reserva.idioma,
    });
    await anotarEmail(id, true);
  } catch (err) {
    console.error("[EMAIL_FAILED] Approve email failed:", err);
    await anotarEmail(id, false, "No le llegó el email de reserva aprobada");
  }

  revalidatePath("/admin", "layout");
  return { ok: true };
}

export async function rejectReserva(
  id: string
): Promise<{ ok: boolean; error?: string }> {
  await requireAdmin();
  const serviceClient = createServiceClient();

  const { data: reserva, error: fetchError } = await serviceClient
    .from("reservas")
    .select("nombre,apellido,email,fecha,hora,personas,idioma")
    .eq("id", id)
    .single();

  if (fetchError || !reserva) return { ok: false, error: "not_found" };

  const { data: updated, error } = await serviceClient
    .from("reservas")
    .update({ estado: "rechazada" })
    .eq("id", id)
    .eq("estado", "pendiente_aprobacion")
    .select("id");

  if (error) return { ok: false, error: String(error) };
  // La reserva cambió de estado entre la lectura y el rechazo (p. ej. el cliente la canceló)
  if (!updated || updated.length === 0) return { ok: false, error: "estado_cambiado" };

  await sendRejectionEmail({
    nombre: reserva.nombre,
    apellido: reserva.apellido,
    email: reserva.email,
    fecha: reserva.fecha,
    hora: reserva.hora,
    personas: reserva.personas,
    idioma: reserva.idioma,
  }).catch((err) => console.error("[EMAIL_FAILED] Rejection email failed:", err));

  revalidatePath("/admin", "layout");
  return { ok: true };
}

export type CreateWalkinResult = { ok: true; id: string } | { ok: false; error: string };

export async function createWalkin(data: {
  nombre: string;
  apellido: string;
  personas: number;
  fecha: string;
  hora: string;
  telefono: string;
  email?: string;
  notas_cliente?: string;
}): Promise<CreateWalkinResult> {
  await requireAdmin();
  const serviceClient = createServiceClient();
  const id = randomUUID();
  const cancelToken = randomUUID();
  const [wfy, wfm, wfd] = data.fecha.split("-").map(Number);
  const walkinTokenExpiry = new Date(Date.UTC(wfy, wfm - 1, wfd + 7)).toISOString();
  const llega = data.fecha <= fechaServicioBarcelona();

  const { error } = await serviceClient.from("reservas").insert({
    id,
    cancel_token: cancelToken,
    cancel_token_expires_at: walkinTokenExpiry,
    nombre: data.nombre.trim(),
    apellido: data.apellido.trim(),
    telefono: data.telefono.trim(),
    email: data.email?.trim().toLowerCase() || `walkin-${id}@internal.local`,
    fecha: data.fecha,
    hora: data.hora.length === 5 ? data.hora + ":00" : data.hora,
    personas: data.personas,
    // Con fecha de otro día aún no ha llegado nadie: queda como reserva esperada
    estado: llega ? ("llegado" as const) : ("confirmada" as const),
    notas_cliente: data.notas_cliente || null,
    idioma: "es" as const,
  });

  if (error) {
    console.error("Error creating walkin:", error);
    return { ok: false, error: String(error) };
  }
  // Ya están sentados: se quedan en la mesa que les toca y el motor no los mueve
  if (llega) await fijarMesaAlLlegar("reservas", id);

  // Upsert cliente si hay email real
  if (data.email) {
    try {
      const { data: cliente } = await serviceClient
        .from("clientes")
        .upsert(
          { email: data.email.trim().toLowerCase(), nombre: data.nombre.trim(), apellido: data.apellido.trim(), telefono: data.telefono.trim() },
          { onConflict: "email" }
        )
        .select("id")
        .single();
      if (cliente?.id) {
        await serviceClient.from("reservas").update({ cliente_id: cliente.id }).eq("id", id);
      }
    } catch { /* non-fatal */ }
  }

  revalidatePath("/admin", "layout");
  return { ok: true, id };
}

export async function getPendingCount(): Promise<number> {
  // Sin sesión devuelve 0 en vez de redirigir: se llama desde el layout del admin,
  // que también envuelve /admin/login (redirigir allí causaba un bucle de recargas).
  if (!(await isAdmin())) return 0;
  const serviceClient = createServiceClient();
  const { count } = await serviceClient
    .from("reservas")
    .select("id", { count: "exact", head: true })
    .eq("estado", "pendiente_aprobacion");
  return count ?? 0;
}

/** Para el formulario de modificar: horas de ese día con mesa para su grupo, sin contar su propia reserva (null = no se sabe). */
export async function getHorasParaModificar(token: string, fecha: string): Promise<string[] | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token) || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const { data } = await createServiceClient().from("reservas").select("id, personas").eq("cancel_token", token).eq("estado", "confirmada").maybeSingle();
  const r = data as { id: string; personas: number } | null;
  return r ? horasConMesaDia(fecha, r.personas, undefined, r.id) : null;
}

export type ModificarReservaResult = { ok: true; newToken: string; reservaId: string; emailSent: boolean } | { ok: false; error: string };

export async function modificarReserva(
  token: string,
  updates: { fecha: string; hora: string }
): Promise<ModificarReservaResult> {
  const serviceClient = createServiceClient();

  const { data: reserva } = await serviceClient
    .from("reservas")
    .select("*")
    .eq("cancel_token", token)
    .single();

  if (!reserva) return { ok: false, error: "not_found" };
  // Solo se cambian reservas confirmadas: una pendiente no puede recibir un «confirmada»,
  // y una ya servida (llegado / no presentado) no se mueve
  if (reserva.estado !== "confirmada") {
    return { ok: false, error: "cannot_modify" };
  }
  if (reserva.cancel_token_expires_at && new Date(reserva.cancel_token_expires_at) < new Date()) {
    return { ok: false, error: "token_expired" };
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(updates.fecha) || !/^\d{2}:\d{2}(:\d{2})?$/.test(updates.hora)) {
    return { ok: false, error: "generic" };
  }
  const horaHHMM = updates.hora.slice(0, 5);
  if (!generateTimeSlots().includes(horaHHMM)) return { ok: false, error: "franja_bloqueada" };

  const today = todayBarcelona();
  if (updates.fecha < today) return { ok: false, error: "fecha_past" };
  if (updates.fecha === today && !franjaConMargen(horaHHMM)) return { ok: false, error: "franja_bloqueada" };

  const { data: configRows } = (await serviceClient
    .from("configuracion")
    .select("clave, valor")) as { data: Configuracion[] | null };
  const config: Record<string, unknown> = {};
  for (const row of configRows ?? []) config[row.clave] = row.valor;
  if (!dentroDeHorario(updates.fecha, horaHHMM, config)) return { ok: false, error: "franja_bloqueada" };
  const antelacionMax = (config.antelacion_maxima_dias as number) ?? 90;
  const maxDate = new Date(today);
  maxDate.setDate(maxDate.getDate() + antelacionMax);
  if (updates.fecha > maxDate.toISOString().slice(0, 10)) return { ok: false, error: "fecha_max" };

  const { data: diaCerrado } = await serviceClient
    .from("dias_cerrados")
    .select("id")
    .eq("fecha", updates.fecha)
    .maybeSingle();
  if (diaCerrado) return { ok: false, error: "dia_cerrado" };

  const { data: franja } = await serviceClient
    .from("franjas_bloqueadas")
    .select("id")
    .eq("fecha", updates.fecha)
    .eq("hora", updates.hora.length === 5 ? updates.hora + ":00" : updates.hora)
    .maybeSingle();
  if (franja) return { ok: false, error: "franja_bloqueada" };

  const hora = updates.hora.length === 5 ? updates.hora + ":00" : updates.hora;

  // Aforo por franja (si está activo), sin contar esta misma reserva
  if (Boolean(config.tope_por_franja_activo)) {
    const topePersonas = (config.tope_por_franja_personas as number) ?? 30;
    const { data: ocupadas } = await serviceClient
      .from("reservas")
      .select("id, personas")
      .eq("fecha", updates.fecha)
      .eq("hora", hora)
      .in("estado", ["confirmada", "llegado"]);
    const total = (ocupadas ?? [])
      .filter((r: { id: string }) => r.id !== reserva.id)
      .reduce((sum: number, r: { personas: number }) => sum + r.personas, 0);
    if (total + reserva.personas > topePersonas) return { ok: false, error: "franja_bloqueada" };
  }
  // Motor de reservas: ¿hay mesa a la hora nueva? (sin contar esta misma reserva)
  if ((await cabeReserva(updates.fecha, horaHHMM, reserva.personas, reserva.id)) === false) {
    return { ok: false, error: "franja_bloqueada" };
  }
  const newToken = randomUUID();
  const [fy, fm, fd] = updates.fecha.split("-").map(Number);
  const newExpiry = new Date(Date.UTC(fy, fm - 1, fd + 7)).toISOString();

  const cambios: Record<string, unknown> = {
    fecha: updates.fecha,
    hora,
    cancel_token: newToken,
    cancel_token_expires_at: newExpiry,
    // nueva fecha u hora: vuelve a tocar recordatorio y reconfirmación
    recordatorio_enviado: false,
    reconfirmado: false,
  };
  // Las mesas puestas a mano eran para el día que tenía
  if (updates.fecha !== reserva.fecha) Object.assign(cambios, { mesas_fijadas: null, duracion_min: null });
  const { n, error } = await guardarFila("reservas", reserva.id, cambios, {
    estados: ["confirmada"],
    con018: { mesas_previstas: null },
    token,
  });

  if (error) return { ok: false, error: "generic" };
  // La han cancelado o cambiado mientras tanto
  if (n === 0) return { ok: false, error: "cannot_modify" };

  // Otro cliente puede haber cogido la última mesa en ese mismo momento: si ya no cabe, vuelve a su hora de antes
  if ((await cabeReserva(updates.fecha, horaHHMM, reserva.personas, reserva.id)) === false) {
    const antes: Record<string, unknown> = {};
    for (const c of Object.keys(cambios)) antes[c] = (reserva as Record<string, unknown>)[c];
    await guardarFila("reservas", reserva.id, antes, { token: newToken });
    return { ok: false, error: "franja_bloqueada" };
  }

  // Email al cliente con los datos nuevos y aviso al bar (se esperan: en Vercel lo pendiente puede perderse)
  let emailSent = true;
  await Promise.allSettled([
    sendConfirmationEmail({
      id: reserva.id,
      nombre: reserva.nombre,
      apellido: reserva.apellido,
      email: reserva.email,
      fecha: updates.fecha,
      hora,
      personas: reserva.personas,
      cancel_token: newToken,
      idioma: reserva.idioma,
    }, { cambio: true })
      .then(() => anotarEmail(reserva.id, true))
      .catch(async (err) => {
        emailSent = false;
        console.error("[EMAIL_FAILED] Cambio del cliente:", err);
        await anotarEmail(reserva.id, false, "No le llegó el email con el cambio");
      }),
    sendAdminNotification({
      tipo: "modificacion",
      antes: { fecha: reserva.fecha, hora: reserva.hora },
      nombre: reserva.nombre,
      apellido: reserva.apellido,
      fecha: updates.fecha,
      hora,
      personas: reserva.personas,
      telefono: reserva.telefono,
      email: reserva.email,
      notas: reserva.notas_cliente,
    }).catch(console.error),
  ]);

  return { ok: true, newToken, reservaId: reserva.id, emailSent };
}

// Returns total confirmed persons per date for a date range (for availability dots)
export async function getMonthOccupancy(
  startDate: string,
  endDate: string
): Promise<Record<string, number>> {
  const serviceClient = createServiceClient();
  const { data } = await serviceClient
    .from("reservas")
    .select("fecha, personas")
    .gte("fecha", startDate)
    .lte("fecha", endDate)
    .in("estado", ["confirmada", "llegado"]);

  const result: Record<string, number> = {};
  for (const row of data ?? []) {
    result[row.fecha] = (result[row.fecha] ?? 0) + (row as { fecha: string; personas: number }).personas;
  }
  return result;
}

export async function getAvailableSlots(
  fecha: string,
  personas: number
): Promise<string[]> {
  const serviceClient = createServiceClient();

  const [{ data: configRows }, { data: bloqueadas }, { data: ocupadas }] =
    await Promise.all([
      serviceClient.from("configuracion").select("clave, valor"),
      serviceClient.from("franjas_bloqueadas").select("hora").eq("fecha", fecha),
      serviceClient
        .from("reservas")
        .select("hora, personas")
        .eq("fecha", fecha)
        .in("estado", ["confirmada", "llegado"]),
    ]);

  const config: Record<string, unknown> = {};
  for (const row of configRows ?? []) config[row.clave] = row.valor;
  const topeActivo = Boolean(config.tope_por_franja_activo);
  const topePersonas = (config.tope_por_franja_personas as number) ?? 30;

  const blocked = new Set((bloqueadas ?? []).map((f: { hora: string }) => f.hora.slice(0, 5)));
  const occupancy: Record<string, number> = {};
  for (const r of ocupadas ?? []) {
    const key = (r as { hora: string; personas: number }).hora.slice(0, 5);
    occupancy[key] = (occupancy[key] ?? 0) + (r as { hora: string; personas: number }).personas;
  }

  const today = todayBarcelona();
  const now = nowBarcelona();
  const nowMins = fecha === today ? now.getHours() * 60 + now.getMinutes() : -1;

  const libres = generateTimeSlots().filter((slot) => {
    if (blocked.has(slot) || !dentroDeHorario(fecha, slot, config)) return false;
    const [hh, mm] = slot.split(":").map(Number);
    if (nowMins >= 0 && hh !== 0 && hh * 60 + mm - nowMins < 15) return false;
    if (topeActivo) {
      const used = occupancy[slot] ?? 0;
      if (used + personas > topePersonas) return false;
    }
    return true;
  });

  // Motor de reservas: de esas, solo las horas en las que hay mesa para el grupo.
  const conMesa = await horasConMesaDia(fecha, personas, libres);
  return conMesa ?? libres;
}
