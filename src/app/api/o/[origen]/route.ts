import { NextResponse, type NextRequest } from "next/server";
import { REVIEW_LINKS, esDestino } from "@/lib/resenas";
import { destinoPorIdiomaMovil } from "@/lib/idioma-resena";
import { normalizaOrigen } from "@/lib/origen";
import { apuntarOrigen } from "@/lib/resenas-db";

// Enlace corto de los QR del local (/api/o/mesa, /api/o/cuenta, /api/o/tpv, /api/o/cam-…) y del enlace
// del grupo en el correo (/api/o/grupo, /api/o/grupo-en). A dónde lleva:
//   ?d=google o ?d=tripadvisor → ese (el enlace del grupo en inglés lleva ?d=tripadvisor).
//   Enlace del grupo sin ?d → Google: su mensaje de WhatsApp en castellano y catalán dice «en Google».
//   QR del local → según el idioma del móvil (src/lib/idioma-resena.ts): castellano, catalán, gallego
//   o euskera → Google; otro idioma → Tripadvisor; sin idioma → Google.
// Cuenta cada apertura en el panel (sin datos de nadie: solo el origen y la hora).

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { origen: string } }) {
  const origen = normalizaOrigen(params.origen) ?? "qr";
  await apuntarOrigen(origen);
  const d = req.nextUrl.searchParams.get("d");
  const destino = esDestino(d)
    ? d
    : origen.startsWith("grupo")
      ? "google"
      : destinoPorIdiomaMovil(req.headers.get("accept-language"));
  return NextResponse.redirect(REVIEW_LINKS[destino], {
    status: 302,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", Vary: "Accept-Language" },
  });
}
