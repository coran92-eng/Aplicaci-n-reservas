import { requireAdmin } from "@/lib/require-admin";
import { countryFromPhone } from "@/lib/phone-country";
import { CANAL_LABEL, csvCell, visiblesEnElDia } from "@/lib/canales";
import { leerApuntes } from "../leer";

export const dynamic = "force-dynamic";

const STATUS_LABEL: Record<string, string> = {
  confirmada: "Confirmada",
  llegado: "Ha llegado",
  no_show: "No show",
  cancelada: "Cancelada",
  pendiente_aprobacion: "Pendiente",
  rechazada: "Rechazada",
};

// created_at (timestamptz) → "YYYY-MM-DD HH:MM" en hora de Barcelona.
// sv-SE produce un formato ISO-like, ordenable en la hoja de cálculo.
function madeOn(iso: string): string {
  return new Date(iso).toLocaleString("sv-SE", {
    timeZone: "Europe/Madrid",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export async function GET() {
  await requireAdmin();

  // Todos los canales. Los «sin reserva» van con su canal, para poder separarlos en la hoja.
  const all = visiblesEnElDia(await leerApuntes());

  const headers = [
    "Hecha el",
    "Para el día",
    "Hora",
    "Comensales",
    "País",
    "Código país",
    "Teléfono",
    "Nombre",
    "Apellido",
    "Email",
    "Estado",
    "Idioma",
    "Canal",
  ];

  const lines = [headers.join(",")];
  for (const r of all) {
    const pais = countryFromPhone(r.telefono);
    const row = [
      madeOn(r.created_at),
      r.fecha,
      r.hora,
      r.personas,
      pais?.name ?? "",
      pais?.code ?? "",
      r.telefono,
      r.nombre,
      r.apellido,
      r.email,
      STATUS_LABEL[r.estado] ?? r.estado,
      r.idioma,
      CANAL_LABEL[r.canal],
    ];
    lines.push(row.map(csvCell).join(","));
  }

  // BOM para que Excel interprete UTF-8 (acentos correctos)
  const csv = "\uFEFF" + lines.join("\r\n");
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="reservas-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
