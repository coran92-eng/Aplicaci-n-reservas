import { NextResponse, type NextRequest } from "next/server";
import { REVIEW_LINKS, esDestino } from "@/lib/resenas";
import { buscarEnvio, marcarClic } from "@/lib/resenas-db";

// El botón del correo de opinión: apunta el clic (el primero) y lleva a Google o Tripadvisor.
// Si el token no existe o la base de datos falla, lleva igual: lo importante es que la persona pueda opinar.

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? "";
  const d = req.nextUrl.searchParams.get("d");
  const envio = await buscarEnvio(token);
  if (envio) await marcarClic(envio);
  const destino = envio?.destino ?? (esDestino(d) ? d : "google");
  return NextResponse.redirect(REVIEW_LINKS[destino], {
    status: 302,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
