import { createClient, createServiceClient } from "@/lib/supabase/server";
import { ReservationForm } from "@/components/forms/ReservationForm";
import { EmbedHeightReporter } from "@/components/EmbedHeightReporter";
import { EmbedLocaleDetector } from "@/components/EmbedLocaleDetector";
import type { FranjaBloqueada, DiaCerrado, Configuracion } from "@/lib/supabase/types";
import { todayBarcelona, addDaysToDate, generateTimeSlots } from "@/lib/utils";
import { nivelesPorDia } from "@/lib/nivel-dia";
import type { Metadata } from "next";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function EmbedPage({
  params: { locale },
}: {
  params: { locale: string };
}) {
  const supabase = createClient();
  // Las reservas no se pueden leer con la clave pública (RLS): el calendario las lee con la clave
  // de servicio, solo en el servidor, y al navegador solo le llega el color de cada día.
  const serviceClient = createServiceClient();

  const today = todayBarcelona();
  const endDate = addDaysToDate(today, 90);

  const [{ data: fb }, { data: dc }, { data: cr }, { data: occ }] = await Promise.all([
    supabase.from("franjas_bloqueadas").select("*"),
    supabase.from("dias_cerrados").select("*"),
    supabase.from("configuracion").select("clave, valor"),
    serviceClient
      .from("reservas")
      .select("fecha, hora, personas")
      .gte("fecha", today)
      .lte("fecha", endDate)
      .in("estado", ["confirmada", "llegado"]),
  ]);

  const franjasBloqueadas = (fb ?? []) as FranjaBloqueada[];
  const diasCerrados = (dc ?? []) as DiaCerrado[];
  const configRows = (cr ?? []) as Configuracion[];

  const config: Record<string, unknown> = {};
  for (const row of configRows) config[row.clave] = row.valor;

  const limiteGrupo = (config.limite_grupo_online as number) ?? 11;
  const antelacionMax = (config.antelacion_maxima_dias as number) ?? 90;
  const topePersonas = (config.tope_por_franja_personas as number) ?? 30;
  const topeActivo = Boolean(config.tope_por_franja_activo);

  // Color de cada día del calendario (src/lib/nivel-dia.ts): verde, amarillo, naranja o rojo si está lleno
  const dayLevels = nivelesPorDia({
    filas: (occ ?? []) as { fecha: string; hora: string; personas: number }[],
    bloqueadas: franjasBloqueadas,
    franjas: generateTimeSlots(),
    topeActivo,
    topePersonas,
  });

  return (
    <>
      <EmbedHeightReporter />
      <EmbedLocaleDetector currentLocale={locale} />
      <div className="p-2">
        <div className="cdm-sign" style={{ maxWidth: 560, margin: "0 auto" }}>
          <ReservationForm
            franjasBloqueadas={franjasBloqueadas}
            diasCerrados={diasCerrados}
            limiteGrupo={limiteGrupo}
            antelacionMax={antelacionMax}
            dayLevels={dayLevels}
            embed
          />
        </div>
      </div>
    </>
  );
}
