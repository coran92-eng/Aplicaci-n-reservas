import { getTranslations } from "next-intl/server";
import { createServiceClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import { formatTime, generateTimeSlots, todayBarcelona, addDaysToDate } from "@/lib/utils";
import type { Reserva } from "@/lib/supabase/types";
import { ModificarForm } from "@/components/forms/ModificarForm";
import Link from "next/link";
import type { Metadata } from "next";
import { Shell } from "@/components/site/Shell";
import { duracionesDeConfig, leerCierres } from "@/lib/horario";
import { DURACIONES_POR_DEFECTO } from "@/lib/motor";

// Página personal de cada reserva: fuera de los buscadores
export const metadata: Metadata = { robots: { index: false, follow: false } };

function formatDateForDisplay(fecha: string, locale: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  const localeMap: Record<string, string> = { es: "es-ES", ca: "ca-ES", en: "en-GB" };
  return new Date(y, m - 1, d).toLocaleDateString(localeMap[locale] ?? "es-ES", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
}

export default async function ModificarPage({
  params: { locale, token },
}: {
  params: { locale: string; token: string };
}) {
  const t = await getTranslations("modification");
  const supabase = createServiceClient();

  const { data } = await supabase
    .from("reservas")
    .select("*")
    .eq("cancel_token", token)
    .single();

  const reserva = data as Reserva | null;
  if (!reserva) notFound();

  // Solo se cambian reservas confirmadas (igual que en el servidor): ni pendientes, ni canceladas, ni ya servidas
  const isClosed = reserva.estado !== "confirmada";

  if (isClosed) {
    return (
      <Shell>
        <div className="cdm-col">
          <div className="cdm-sign center">
            <p className="cdm-t">{t("error_cannot_modify")}</p>
          </div>
          <p className="cdm-center" style={{ marginTop: 18 }}>
            <Link href={`/${locale}`} className="cdm-link">{t("back_home")}</Link>
          </p>
        </div>
      </Shell>
    );
  }

  const today = todayBarcelona();

  const { data: diasCerradosData } = await supabase
    .from("dias_cerrados")
    .select("fecha")
    .gte("fecha", today);

  const { data: franjasData } = await supabase
    .from("franjas_bloqueadas")
    .select("fecha, hora")
    .gte("fecha", today);

  const closedDates = new Set((diasCerradosData ?? []).map((d: { fecha: string }) => d.fecha));
  const franjasBloqueadas = (franjasData ?? []) as { fecha: string; hora: string }[];
  const allSlots = generateTimeSlots();
  const { data: configRows } = await supabase.from("configuracion").select("clave, valor");
  const config: Record<string, unknown> = {};
  for (const row of (configRows ?? []) as { clave: string; valor: unknown }[]) config[row.clave] = row.valor;
  const maxDate = addDaysToDate(today, (config.antelacion_maxima_dias as number) ?? 90);

  return (
    <Shell>
      <div className="cdm-col">
        <div className="cdm-h">
          <h1>{t("title")}</h1>
        </div>
        <p className="cdm-sub">{t("subtitle")}</p>
        <div className="cdm-sign">
          <h2 className="cdm-lab" style={{ marginBottom: 8 }}>{t("current")}</h2>
          <dl className="cdm-dl" style={{ marginBottom: 18 }}>
            <div>
              <dt>{reserva.nombre} {reserva.apellido}</dt>
              <dd>{reserva.personas} pers.</dd>
            </div>
            <div>
              <dt>{formatDateForDisplay(reserva.fecha, locale).replace(/^./, (c) => c.toUpperCase())}</dt>
              <dd>{formatTime(reserva.hora)}</dd>
            </div>
          </dl>

          <ModificarForm
            token={token}
            locale={locale}
            today={today}
            maxDate={maxDate}
            closedDates={closedDates}
            franjasBloqueadas={franjasBloqueadas}
            allSlots={allSlots}
            cierres={leerCierres(config.cierres_semana)}
            duraciones={duracionesDeConfig(config, DURACIONES_POR_DEFECTO)}
          />
        </div>
        <p className="cdm-center" style={{ marginTop: 18 }}>
          <Link href={`/${locale}`} className="cdm-link">{t("back_home")}</Link>
        </p>
      </div>
    </Shell>
  );
}
