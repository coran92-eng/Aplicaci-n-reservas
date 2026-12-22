export const dynamic = "force-dynamic";

/** ¿Hay conexión con la app? Lo pregunta el planning antes de refrescarse, para no perder la pantalla si cae el wifi. */
export function GET() {
  return new Response("ok", { headers: { "Cache-Control": "no-store" } });
}
