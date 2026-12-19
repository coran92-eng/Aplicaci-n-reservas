import { redirect } from "next/navigation";
import { fechaServicioBarcelona } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default function PlanningHoy() {
  // Hasta las 6:00 sigue siendo el servicio de la noche anterior
  redirect(`/admin/planning/${fechaServicioBarcelona()}`);
}
