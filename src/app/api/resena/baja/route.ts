import { NextResponse, type NextRequest } from "next/server";
import { APP_URL } from "@/lib/app-url";
import { bajaPorToken, buscarEnvio } from "@/lib/resenas-db";

// Baja del correo de opinión.
//   POST: la baja «en un clic» de Gmail y Apple Mail (cabeceras List-Unsubscribe y List-Unsubscribe-Post, RFC 8058).
//   GET: quien abra este enlace a mano va a la página con el botón de confirmar (los antivirus del correo
//        visitan los enlaces por su cuenta: un GET nunca da de baja a nadie).

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? "";
  const ok = await bajaPorToken(token);
  return new NextResponse(ok ? "OK" : "Enlace no válido", {
    status: ok ? 200 : 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("t") ?? "";
  const envio = await buscarEnvio(token);
  const locale = envio?.idioma === "ca" || envio?.idioma === "en" ? envio.idioma : "es";
  return NextResponse.redirect(`${APP_URL}/${locale}/baja?t=${encodeURIComponent(token)}`, 303);
}
