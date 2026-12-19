import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { sendReviewRequestEmail } from "@/lib/emails";
import { correoOpinionActivo, guardarUltimaPasada, leerCopiaMuestra } from "@/lib/resenas-db";
import { addDaysToDate, todayBarcelona } from "@/lib/utils";
import {
  CORTE_MISMO_DIA,
  TOKEN_PRUEBA,
  RESENA_INTERVALO_DIAS,
  destinoPorIdioma,
  emailValido,
  normalizaEmail,
  resenaUrls,
  servicioDeHora,
} from "@/lib/resenas";

// Correo de opinión después de la visita: las dos pasadas diarias (vercel.json; Vercel va en UTC
// y en el plan Hobby cada cron pasa una vez al día, a cualquier minuto de esa hora).
//   · «mediodia» (/api/cron/resenas-cenas, 11:00 UTC: las 12:00 en invierno, las 13:00 en verano):
//     las reservas de ayer que aún no lo tienen (cenas, la franja de las 00:xx y lo que no saliera).
//   · «tarde» (/api/cron/resenas, 17:00 UTC: las 18:00 en invierno, las 19:00 en verano):
//     las de hoy que empezaron antes de las 15:00 (desayunos y comidas, el mismo día)
//     y, por si la del mediodía falló, lo de ayer que siga pendiente.
// Solo reservas que vinieron o siguen confirmadas (nunca no-show, canceladas ni rechazadas),
// nunca a quien se dio de baja y como mucho una vez cada seis meses por email.
// Mientras el interruptor del panel esté apagado (Registro → Opiniones) no envía nada:
// solo cuenta a quién iría y lo deja en los logs. RESENAS_EMAIL_ACTIVO=1/0 en Vercel manda sobre el panel.

export type PasadaResenas = "mediodia" | "tarde";

/** Resend admite 10 peticiones por segundo para toda la cuenta (también las usan las reservas): un envío cada 600 ms y, como mucho, estos por pasada. */
const PAUSA_MS = 600;
const MAX_POR_PASADA = 60;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Lo de hoy solo si empezó hace al menos este tiempo (por si el cron pasara antes de hora). */
const MIN_DESDE_INICIO = 180;

/** Hora de Barcelona ahora mismo, en minutos desde medianoche */
function minutosBarcelona(): number {
  const [h, m] = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date()).split(":").map(Number);
  return h * 60 + m;
}
const aMinutos = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

interface Fila {
  id: string;
  nombre: string;
  email: string | null;
  fecha: string;
  hora: string;
  personas: number;
  idioma: string | null;
  created_at: string;
}

export async function pasadaResenas(request: Request, pasada: PasadaResenas): Promise<NextResponse> {
  // Este cron escribe a clientes: sin CRON_SECRET no se ejecuta nunca (el de recordatorios sí, por compatibilidad)
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { activo } = await correoOpinionActivo();
  const hoy = todayBarcelona();
  const ayer = addDaysToDate(hoy, -1);
  const supabase = createServiceClient();

  const { data, error } = await supabase
    .from("reservas")
    .select("id, nombre, email, fecha, hora, personas, idioma, created_at")
    .in("fecha", [ayer, hoy])
    .in("estado", ["confirmada", "llegado"])
    .order("fecha")
    .order("hora");

  if (error) {
    console.error("[RESENAS] Error leyendo reservas:", error);
    await guardarUltimaPasada({ at: new Date().toISOString(), pasada, activo, error: error.message });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const filas = (data ?? []) as Fila[];
  // Hoy: solo lo que empezó antes del corte y hace al menos 3 horas
  // (la franja de las 00:xx es la noche de hoy: va mañana)
  const ahora = minutosBarcelona();
  const yaTerminada = (r: Fila) => {
    if (r.fecha === ayer) return true;
    if (pasada === "mediodia") return false; // lo de hoy, siempre en la pasada de la tarde o mañana
    const hhmm = r.hora.slice(0, 5);
    return hhmm >= "06:00" && hhmm < CORTE_MISMO_DIA && ahora - aMinutos(hhmm) >= MIN_DESDE_INICIO;
  };
  // Los «sin reserva» llevan una dirección interna inventada (walkin-…@internal.local): a esos no se escribe
  const conEmail = (r: Fila) =>
    !!r.email && emailValido(r.email) && !r.email.trim().toLowerCase().endsWith("@internal.local");
  const candidatas = filas.filter((r) => yaTerminada(r) && conEmail(r));

  // Una por email en cada pasada (quien reservó dos veces recibe uno, por la última reserva)
  const porEmail = new Map<string, Fila>();
  for (const r of candidatas) porEmail.set(normalizaEmail(r.email!), r);
  const unicas = Array.from(porEmail.entries());
  const emails = unicas.map(([e]) => e);
  const ids = unicas.map(([, r]) => r.id);

  const desde = new Date(Date.now() - RESENA_INTERVALO_DIAS * 24 * 60 * 60 * 1000).toISOString();
  const [yaEnviadas, recientes, bajas] = await Promise.all([
    ids.length
      ? supabase.from("resena_envios").select("reserva_id").in("reserva_id", ids)
      : Promise.resolve({ data: [], error: null }),
    emails.length
      ? supabase.from("resena_envios").select("email").in("email", emails).gte("enviado_at", desde)
      : Promise.resolve({ data: [], error: null }),
    emails.length
      ? supabase.from("email_bajas").select("email").in("email", emails)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const errLectura = yaEnviadas.error ?? recientes.error ?? bajas.error;
  if (errLectura) {
    // Sin las tablas de 014_resenas.sql no se puede saber a quién ya se le escribió: no se envía nada
    console.error("[RESENAS] Error leyendo envíos o bajas:", errLectura);
    await guardarUltimaPasada({ at: new Date().toISOString(), pasada, activo, error: errLectura.message });
    return NextResponse.json({ error: errLectura.message }, { status: 500 });
  }

  const setReserva = new Set((yaEnviadas.data ?? []).map((x: { reserva_id: string }) => x.reserva_id));
  const setReciente = new Set((recientes.data ?? []).map((x: { email: string }) => x.email));
  const setBaja = new Set((bajas.data ?? []).map((x: { email: string }) => x.email));

  const saltadas = {
    hoyMasTarde: filas.filter((r) => !yaTerminada(r)).length,
    sinEmail: filas.filter((r) => yaTerminada(r) && !conEmail(r)).length,
    mismaPersona: candidatas.length - unicas.length,
    yaEnviada: 0, baja: 0, menosDeSeisMeses: 0, tope: 0,
  };
  const cola: { email: string; r: Fila }[] = [];
  for (const [email, r] of unicas) {
    if (setReserva.has(r.id)) saltadas.yaEnviada++;
    else if (setBaja.has(email)) saltadas.baja++;
    else if (setReciente.has(email)) saltadas.menosDeSeisMeses++;
    else if (cola.length >= MAX_POR_PASADA) saltadas.tope++;
    else cola.push({ email, r });
  }

  // Muestra para el bar: la primera de la cola, con enlaces de prueba (no cuentan ni dan de baja a nadie).
  // Va también con el correo apagado: así se ve el correo real antes de encenderlo.
  const copia = await leerCopiaMuestra();
  let muestra: string | null = null;
  if (copia && cola.length > 0) {
    const { r } = cola[0];
    const idioma = r.idioma === "ca" || r.idioma === "en" ? r.idioma : "es";
    try {
      await sendReviewRequestEmail({
        nombre: r.nombre, email: copia, idioma, fecha: r.fecha, hora: r.hora, personas: r.personas, hoy,
        ...resenaUrls(TOKEN_PRUEBA, idioma),
        asuntoPrefijo: "[Muestra para el bar] ",
      });
      muestra = copia;
      await sleep(PAUSA_MS);
    } catch (err) {
      console.error("[RESENAS] Falló la muestra para el bar:", err);
    }
  }

  if (!activo) {
    const resumen = {
      activo: false,
      pasada,
      hoy,
      enviaria: cola.length,
      porServicio: cola.reduce<Record<string, number>>((acc, { r }) => {
        const s = servicioDeHora(r.hora);
        acc[s] = (acc[s] ?? 0) + 1;
        return acc;
      }, {}),
      saltadas,
    };
    console.log(`[RESENAS] Simulación de la pasada «${pasada}» (correo automático apagado):`, JSON.stringify(resumen));
    await guardarUltimaPasada({ at: new Date().toISOString(), pasada, activo: false, enviaria: cola.length, muestra });
    return NextResponse.json({ ...resumen, muestra });
  }

  let sent = 0;
  let failed = 0;
  for (const { email, r } of cola) {
    const idioma = r.idioma === "ca" || r.idioma === "en" ? r.idioma : "es";
    const token = randomBytes(18).toString("base64url");
    // Primero se apunta el envío (reserva_id es único: si el cron se solapa, el segundo no escribe)
    const { error: insErr } = await supabase.from("resena_envios").insert({
      reserva_id: r.id,
      email,
      idioma,
      servicio: servicioDeHora(r.hora),
      destino: destinoPorIdioma(idioma),
      token,
    });
    if (insErr) {
      if (insErr.code !== "23505") {
        failed++;
        console.error("[RESENAS] No se pudo apuntar el envío", r.id, insErr);
      }
      continue;
    }
    try {
      await sendReviewRequestEmail({
        nombre: r.nombre,
        email: r.email!.trim(),
        idioma,
        fecha: r.fecha,
        hora: r.hora,
        personas: r.personas,
        hoy,
        ...resenaUrls(token, idioma),
      });
      sent++;
    } catch (err) {
      failed++;
      console.error("[RESENAS] Falló el envío", r.id, err);
      // Se borra el apunte para que no cuente como enviado ni bloquee los seis meses
      await supabase.from("resena_envios").delete().eq("reserva_id", r.id);
    }
    await sleep(PAUSA_MS);
  }

  const resumen = { activo: true, pasada, hoy, sent, failed, saltadas, muestra };
  console.log(`[RESENAS] Pasada «${pasada}»:`, JSON.stringify(resumen));
  await guardarUltimaPasada({ at: new Date().toISOString(), pasada, activo: true, sent, failed, muestra });
  return NextResponse.json(resumen, { status: failed > 0 ? 500 : 200 });
}
