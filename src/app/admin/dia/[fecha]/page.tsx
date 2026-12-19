import { createServiceClient } from "@/lib/supabase/server";
import { ReservationList } from "@/components/admin/ReservationList";
import { DayNavigation } from "@/components/admin/DayNavigation";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import type { Reserva } from "@/lib/supabase/types";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

export default async function DiaPage({
  params: { fecha },
}: {
  params: { fecha: string };
}) {
  await requireAdmin();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) notFound();
  const supabase = createServiceClient();

  const { data } = await supabase
    .from("reservas")
    .select("*")
    .eq("fecha", fecha)
    .order("hora", { ascending: true });

  const reservas = (data ?? []) as Reserva[];
  const active = reservas.filter(
    (r) => r.estado !== "cancelada" && r.estado !== "rechazada"
  );
  const totalPersonas = active.reduce((s, r) => s + r.personas, 0);

  return (
    <>
      <AutoRefresh intervalMs={300000} />
      <DayNavigation
        currentDate={fecha}
        totalReservas={active.length}
        totalPersonas={totalPersonas}
      />
      <ReservationList reservas={reservas} currentDate={fecha} />
    </>
  );
}
