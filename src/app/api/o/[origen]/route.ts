import { NextResponse, type NextRequest } from "next/server";
import { REVIEW_LINKS } from "@/lib/resenas";
import { normalizaOrigen } from "@/lib/origen";
import { apuntarOrigen } from "@/lib/resenas-db";

// Enlace corto de los QR de las mesas y la carpeta de la cuenta, y del enlace del grupo en el correo:
//   /api/o/mesa, /api/o/cuenta, /api/o/tpv, /api/o/grupo…  → ficha de Google para dejar la opinión.
//   ?d=tripadvisor → Tripadvisor (el enlace del grupo en inglés).
// Cuenta cada apertura en el panel (sin datos de nadie: solo el origen y la hora).

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { origen: string } }) {
  const origen = normalizaOrigen(params.origen) ?? "qr";
  await apuntarOrigen(origen);
  const destino = req.nextUrl.searchParams.get("d") === "tripadvisor" ? "tripadvisor" : "google";
  return NextResponse.redirect(REVIEW_LINKS[destino], {
    status: 302,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
