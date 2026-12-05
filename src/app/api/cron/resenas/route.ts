import { pasadaResenas } from "@/lib/resenas-cron";

// Correo de opinión, pasada de la tarde (vercel.json: 17:00 UTC). La lógica está en src/lib/resenas-cron.ts.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function GET(request: Request) {
  return pasadaResenas(request, "tarde");
}
