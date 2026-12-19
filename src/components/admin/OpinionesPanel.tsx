import { createServiceClient } from "@/lib/supabase/server";
import { ResenaPrueba } from "@/components/admin/ResenaPrueba";
import { InterruptorOpinion } from "@/components/admin/InterruptorOpinion";
import { correoOpinionActivo, leerCopiaMuestra, leerUltimaPasada } from "@/lib/resenas-db";

// Correo de opinión y QR de las mesas: lo que ha pasado en los últimos 30 días.
// Para ver si funciona, compáralo cada semana con las opiniones nuevas de Google y de Tripadvisor
// (los QR mandan a Tripadvisor los móviles en otros idiomas: src/lib/idioma-resena.ts).

const ORIGEN_QR: Record<string, string> = {
  mesa: "QR de las mesas",
  cuenta: "QR de la carpeta de la cuenta",
  tpv: "QR del datáfono",
  grupo: "Enlace del grupo (correo)",
  "grupo-en": "Enlace del grupo (inglés)",
  qr: "Otros QR",
};

/** Nombres con tilde: el enlace de la tarjeta va sin ella (/api/o/cam-victor) */
const NOMBRE_CAMARERO: Record<string, string> = { victor: "Víctor" };

/** «cam-carlos» → «Carlos»: las tarjetas de cada camarero (/api/o/cam-<nombre>); «cam-1» → «1», las numeradas */
const camarero = (origen: string) => {
  if (!origen.startsWith("cam-")) return null;
  const s = origen.slice(4);
  return NOMBRE_CAMARERO[s] ?? s.replace(/-/g, " ").replace(/\b\p{L}/gu, (c) => c.toUpperCase());
};

const etiquetaOrigen = (origen: string) => {
  const c = camarero(origen);
  if (ORIGEN_QR[origen] || !c) return ORIGEN_QR[origen] ?? origen;
  return /^\d+$/.test(c) ? `Tarjeta nº ${c}` : `Tarjeta de ${c}`;
};

const DIAS = 30;

export async function OpinionesPanel() {
  const supabase = createServiceClient();
  const desde = new Date(Date.now() - DIAS * 24 * 60 * 60 * 1000).toISOString();
  const [env, bajas, qr, interruptor] = await Promise.all([
    supabase.from("resena_envios").select("destino, clic_at").gte("enviado_at", desde).limit(5000),
    supabase.from("email_bajas").select("email", { count: "exact", head: true }).gte("created_at", desde),
    supabase.from("opinion_clics").select("origen, created_at").gte("created_at", desde).limit(20000),
    correoOpinionActivo(),
  ]);
  const { activo, fijadoEnVercel } = interruptor;
  const [ultima, copia] = await Promise.all([leerUltimaPasada(), leerCopiaMuestra()]);
  const sinTablas = !!(env.error || bajas.error || qr.error);

  const envios = (env.data ?? []) as { destino: string; clic_at: string | null }[];
  const enviados = envios.length;
  const clics = envios.filter((e) => e.clic_at).length;
  const pct = enviados ? Math.round((clics / enviados) * 100) : 0;
  // Escaneos por origen: últimos 7 días y últimos 30 (los de cada camarero, aparte)
  const hace7 = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const porOrigen = new Map<string, { d7: number; d30: number }>();
  for (const { origen, created_at } of (qr.data ?? []) as { origen: string; created_at: string }[]) {
    const v = porOrigen.get(origen) ?? { d7: 0, d30: 0 };
    v.d30++;
    if (created_at >= hace7) v.d7++;
    porOrigen.set(origen, v);
  }
  const escaneos = Array.from(porOrigen.values()).reduce((a, b) => a + b.d30, 0);
  const filas = Array.from(porOrigen.entries()).sort((a, b) => b[1].d30 - a[1].d30);
  const filasCamareros = filas.filter(([o]) => camarero(o));
  const filasOtros = filas.filter(([o]) => !camarero(o));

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
          <Cifra valor={escaneos} etiqueta="escaneos de QR y tarjetas" />
        </div>
      )}

      {!sinTablas && porOrigen.size > 0 && (
        <table className="w-full text-xs text-gray-600">
          <thead>
            <tr className="text-[11px] text-gray-400">
              <th className="text-left font-normal pb-1">Escaneos</th>
              <th className="text-right font-normal pb-1 w-16">7 días</th>
              <th className="text-right font-normal pb-1 w-16">30 días</th>
            </tr>
          </thead>
          <tbody>
            {[...filasCamareros, ...filasOtros].map(([origen, n], i) => (
              <tr key={origen} className={i === filasCamareros.length && i > 0 ? "border-t border-gray-100" : ""}>
                <td className="py-0.5">{etiquetaOrigen(origen)}</td>
                <td className="py-0.5 text-right font-medium text-gray-900">{n.d7}</td>
                <td className="py-0.5 text-right text-gray-900">{n.d30}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p className="text-[11px] text-gray-400 leading-relaxed">
        Un clic no es una opinión publicada: compáralo cada semana con las opiniones nuevas de Google y de Tripadvisor.
        Los QR llevan a Google si el móvil está en castellano, catalán, gallego o euskera, y a Tripadvisor si está en otro idioma.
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
