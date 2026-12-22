import { ReservationList } from "@/components/admin/ReservationList";
import { DayNavigation } from "@/components/admin/DayNavigation";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { fechaServicioBarcelona } from "@/lib/utils";
import { requireAdmin } from "@/lib/require-admin";
import { cargarDiaPanel } from "./dia/cargar";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdmin();
  // Día de servicio: hasta las 6:00 sigue siendo la noche anterior
  const today = fechaServicioBarcelona();
  let dia: Awaited<ReturnType<typeof cargarDiaPanel>> = { reservas: [], externas: [], totales: { reservas: 0, personas: 0 } };

  try {
    dia = await cargarDiaPanel(today);
  } catch {
    // DB unavailable — render empty state so the page doesn't crash
  }

  return (
    <>
      {/* Refresco automático cada 5 minutos (pausa en segundo plano) */}
      <AutoRefresh intervalMs={300000} />
      <DayNavigation
        currentDate={today}
        totalReservas={dia.totales.reservas}
        totalPersonas={dia.totales.personas}
      />
      <ReservationList reservas={dia.reservas} externas={dia.externas} currentDate={today} />
    </>
  );
}
