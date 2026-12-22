import { NextRequest, NextResponse } from "next/server";
import { createServiceClient } from "@/lib/supabase/server";
import { firmaValida } from "@/lib/firma-webhook";

// Resend envía los avisos de entrega (rebotes, quejas de spam) firmados con el formato Svix.
// Docs: https://resend.com/docs/dashboard/webhooks/event-types
// Con RESEND_WEBHOOK_SECRET puesto, se comprueba la firma (svix-id, svix-timestamp, svix-signature)
// sobre el cuerpo tal cual llega; si no cuadra, 401. Sin el secreto se sigue aceptando todo,
// como hasta ahora, y queda un aviso en el log. El secreto sale de Resend → Webhooks → Signing secret.
interface ResendEvent {
  type: string;
  data: {
    email_id: string;
    to: string[];
    subject?: string;
    tags?: { name: string; value: string }[];
  };
}

export async function POST(req: NextRequest) {
  // Se lee como texto: la firma se calcula sobre los bytes exactos que envía Resend.
  const cuerpo = await req.text();
  const secreto = process.env.RESEND_WEBHOOK_SECRET;
  if (secreto) {
    const valida = firmaValida({
      secreto,
      id: req.headers.get("svix-id"),
      timestamp: req.headers.get("svix-timestamp"),
      firmas: req.headers.get("svix-signature"),
      cuerpo,
    });
    if (!valida) {
      return NextResponse.json({ error: "Firma no válida" }, { status: 401 });
    }
  } else {
    console.warn("[RESEND_WEBHOOK] RESEND_WEBHOOK_SECRET no está puesto: los avisos llegan sin comprobar la firma");
  }

  let event: ResendEvent;
  try {
    event = JSON.parse(cuerpo) as ResendEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (event.type === "email.bounced" || event.type === "email.complained") {
    const email = event.data.to?.[0];
    if (email) {
      try {
        const sc = createServiceClient();
        // Mark the most recent unresolved reservation for this email with a note
        const note = event.type === "email.bounced"
          ? "[EMAIL_BOUNCE] El email ha rebotado"
          : "[EMAIL_COMPLAINT] El destinatario marcó el email como spam";

        const { data: reservas } = await sc
          .from("reservas")
          .select("id, notas_internas")
          .eq("email", email.toLowerCase())
          .in("estado", ["confirmada", "pendiente_aprobacion"])
          .order("created_at", { ascending: false })
          .limit(1);

        if (reservas?.[0]) {
          const existing = reservas[0].notas_internas ?? "";
          await sc
            .from("reservas")
            .update({ notas_internas: existing ? `${existing}\n${note}` : note })
            .eq("id", reservas[0].id);
        }

        console.warn(`[RESEND_WEBHOOK] ${event.type} for ${email}`);
      } catch (err) {
        console.error("[RESEND_WEBHOOK] DB update failed:", err);
      }
    }
  }

  return NextResponse.json({ ok: true });
}
