import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
import { verifyAdminSession, verifySalaSession } from "@/lib/admin-auth";

const intlMiddleware = createMiddleware({
  locales: ["es", "ca", "en"],
  defaultLocale: "es",
  localeDetection: true,
});

const CANONICAL_HOST = "reservas.cortedemanga.es";

/** Lo único que ve un camarero que entra con PIN: el planning (y sus acciones). */
function esRutaDeSala(pathname: string): boolean {
  return pathname === "/admin/planning" || pathname.startsWith("/admin/planning/");
}

export default async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Redirect the raw Vercel deployment URL to the custom domain.
  // Las vistas previas de Vercel (VERCEL_ENV=preview) no se redirigen: así se pueden revisar antes de publicar.
  const host = req.headers.get("host") ?? "";
  if (host.endsWith(".vercel.app") && process.env.VERCEL_ENV !== "preview") {
    const url = req.nextUrl.clone();
    url.host = CANONICAL_HOST;
    url.port = "";
    return NextResponse.redirect(url, 301);
  }

  if (pathname.startsWith("/admin")) {
    if (pathname === "/admin/login" || pathname === "/admin/sala") return NextResponse.next();

    const sessionCookie = req.cookies.get("admin_session")?.value;
    const isValid = sessionCookie
      ? await verifyAdminSession(sessionCookie)
      : false;
    if (isValid) return NextResponse.next();

    // Camareros con PIN: solo el planning. La versión de la sesión la comprueba cada página y acción.
    const salaCookie = req.cookies.get("sala_session")?.value;
    if (salaCookie && (await verifySalaSession(salaCookie))) {
      if (esRutaDeSala(pathname)) return NextResponse.next();
      return NextResponse.redirect(new URL("/admin/planning", req.url));
    }

    const loginUrl = new URL("/admin/login", req.url);
    return NextResponse.redirect(loginUrl);
  }

  return intlMiddleware(req);
}

export const config = {
  // "/admin/:path*" va aparte para que una ruta del panel con un punto
  // (p. ej. /admin/dia/2026.12.19) no se salte la comprobación de sesión.
  matcher: ["/admin/:path*", "/((?!api|_next|_vercel|.*\\..*).*)"],
};
