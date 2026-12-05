import { pasadaResenas } from "@/lib/resenas-cron";

// Correo de opinión, pasada del mediodía (vercel.json: 11:00 UTC): las cenas de ayer.
// La lógica está en src/lib/resenas-cron.ts.
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function GET(request: Request) {
  return pasadaResenas(request, "mediodia");
}
