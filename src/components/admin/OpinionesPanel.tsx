import { createServiceClient } from "@/lib/supabase/server";
import { ResenaPrueba } from "@/components/admin/ResenaPrueba";
import { InterruptorOpinion } from "@/components/admin/InterruptorOpinion";
import { correoOpinionActivo, leerCopiaMuestra, leerUltimaPasada } from "@/lib/resenas-db";

// Correo de opinión y QR de las mesas: lo que ha pasado en los últimos 30 días.
// Para ver si funciona, compáralo cada semana con las opiniones nuevas de la ficha de Google.

const ORIGEN_QR: Record<string, string> = {
  mesa: "QR de las mesas",
  cuenta: "QR de la carpeta de la cuenta",
  tpv: "QR del datáfono",
  grupo: "Enlace del grupo (correo)",
  "grupo-en": "Enlace del grupo (inglés)",
  qr: "Otros QR",
};

const DIAS = 30;

export async function OpinionesPanel() {
  const supabase = createServiceClient();
  const desde = new Date(Date.now() - DIAS * 24 * 60 * 60 * 1000).toISOString();
  const [env, bajas, qr, interruptor] = await Promise.all([
    supabase.from("resena_envios").select("destino, clic_at").gte("enviado_at", desde).limit(5000),
    supabase.from("email_bajas").select("email", { count: "exact", head: true }).gte("created_at", desde),
    supabase.from("opinion_clics").select("origen").gte("created_at", desde).limit(20000),
    correoOpinionActivo(),
  ]);
  const { activo, fijadoEnVercel } = interruptor;
  const [ultima, copia] = await Promise.all([leerUltimaPasada(), leerCopiaMuestra()]);
  const sinTablas = !!(env.error || bajas.error || qr.error);

  const envios = (env.data ?? []) as { destino: string; clic_at: string | null }[];
  const enviados = envios.length;
  const clics = envios.filter((e) => e.clic_at).length;
  const pct = enviados ? Math.round((clics / enviados) * 100) : 0;
  const porOrigen = new Map<string, number>();
  for (const { origen } of (qr.data ?? []) as { origen: string }[]) {
    porOrigen.set(origen, (porOrigen.get(origen) ?? 0) + 1);
  }
  const escaneos = Array.from(porOrigen.values()).reduce((a, b) => a + b, 0);

  return (
    <section className="mb-6 bg-white border border-gray-200 rounded-xl p-4 space-y-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-sm font-semibold text-gray-900">Opiniones · últimos {DIAS} días</h2>
        <span
          className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
            activo ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-600"
          }`}
        >
          Correo automático {activo ? "encendido" : "apagado"}
        </span>
      </div>

      {!sinTablas && <InterruptorOpinion activo={activo} fijadoEnVercel={fijadoEnVercel} />}

      {!sinTablas && (
        <p className="text-[11px] text-gray-500">
          {ultima ? <>Última pasada: {fechaHora(ultima.at)} ({ultima.pasada === "mediodia" ? "mediodía" : "tarde"}) · {resumenPasada(ultima)}</> : "El cron aún no ha pasado (12:00 y 18:00)."}
          {copia ? <> · muestra a {copia}</> : null}
        </p>
      )}

      {sinTablas ? (
        <p className="text-xs text-gray-500">
          El contador aparecerá cuando se aplique la migración 014_resenas.sql en Supabase.
        </p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Cifra valor={enviados} etiqueta="correos enviados" />
          <Cifra valor={clics} etiqueta={`pulsaron el botón${enviados ? ` (${pct}%)` : ""}`} />
          <Cifra valor={bajas.count ?? 0} etiqueta="bajas" />
          <Cifra valor={escaneos} etiqueta="QR y enlace del grupo" />
        </div>
      )}

      {!sinTablas && porOrigen.size > 0 && (
        <ul className="text-xs text-gray-600 space-y-0.5">
          {Array.from(porOrigen.entries())
            .sort((a, b) => b[1] - a[1])
            .map(([origen, n]) => (
              <li key={origen} className="flex justify-between">
                <span>{ORIGEN_QR[origen] ?? origen}</span>
                <span className="font-medium text-gray-900">{n}</span>
              </li>
            ))}
        </ul>
      )}

      <p className="text-[11px] text-gray-400 leading-relaxed">
        Un clic no es una opinión publicada: compáralo cada semana con las opiniones nuevas de la ficha de Google.
        Algunos antivirus de empresa abren los enlaces solos, así que el porcentaje puede salir algo alto.
      </p>

      <details className="border-t border-gray-100 pt-3">
        <summary className="text-sm font-medium text-gray-800 cursor-pointer">Enviarme el correo de prueba</summary>
        <div className="mt-3">
          <ResenaPrueba />
        </div>
      </details>
    </section>
  );
}

function fechaHora(iso: string): string {
  return new Date(iso).toLocaleString("es-ES", {
    timeZone: "Europe/Madrid", weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function resumenPasada(u: { activo: boolean; enviaria?: number; sent?: number; failed?: number; error?: string }): string {
  if (u.error) return `error: ${u.error}`;
  if (!u.activo) return `apagado: habría enviado ${u.enviaria ?? 0}`;
  return `enviados ${u.sent ?? 0}${u.failed ? `, fallos ${u.failed}` : ""}`;
}

function Cifra({ valor, etiqueta }: { valor: number; etiqueta: string }) {
  return (
    <div>
      <p className="text-2xl font-bold text-gray-900 leading-none">{valor}</p>
      <p className="text-[11px] text-gray-500 mt-1">{etiqueta}</p>
    </div>
  );
}
