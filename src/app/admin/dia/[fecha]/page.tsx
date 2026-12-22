import { ReservationList } from "@/components/admin/ReservationList";
import { DayNavigation } from "@/components/admin/DayNavigation";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/require-admin";
import { cargarDiaPanel } from "../cargar";

export const dynamic = "force-dynamic";

export default async function DiaPage({
  params: { fecha },
}: {
  params: { fecha: string };
}) {
  await requireAdmin();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) notFound();
  const dia = await cargarDiaPanel(fecha);

  return (
    <>
      <AutoRefresh intervalMs={300000} />
      <DayNavigation
        currentDate={fecha}
        totalReservas={dia.totales.reservas}
        totalPersonas={dia.totales.personas}
      />
      <ReservationList reservas={dia.reservas} externas={dia.externas} currentDate={fecha} />
    </>
  );
}
