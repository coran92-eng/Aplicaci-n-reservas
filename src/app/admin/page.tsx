import { createServiceClient } from "@/lib/supabase/server";
import { ReservationList } from "@/components/admin/ReservationList";
import { DayNavigation } from "@/components/admin/DayNavigation";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { todayBarcelona } from "@/lib/utils";
import type { Reserva } from "@/lib/supabase/types";
import { requireAdmin } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  await requireAdmin();
  const today = todayBarcelona();
  let reservas: Reserva[] = [];

  try {
    const supabase = createServiceClient();
    const { data } = await supabase
      .from("reservas")
      .select("*")
      .eq("fecha", today)
      .order("hora", { ascending: true });
    reservas = (data ?? []) as Reserva[];
  } catch {
    // DB unavailable — render empty state so the page doesn't crash
  }

  const active = reservas.filter(
    (r) => r.estado !== "cancelada" && r.estado !== "rechazada"
  );
  const totalPersonas = active.reduce((s, r) => s + r.personas, 0);

  return (
    <>
      {/* Refresco automático cada 5 minutos (pausa en segundo plano) */}
      <AutoRefresh intervalMs={300000} />
      <DayNavigation
        currentDate={today}
        totalReservas={active.length}
        totalPersonas={totalPersonas}
      />
      <ReservationList reservas={reservas} currentDate={today} />
    </>
  );
}
