import { redirect } from "next/navigation";
import { todayBarcelona } from "@/lib/utils";

export const dynamic = "force-dynamic";

export default function PlanningHoy() {
  redirect(`/admin/planning/${todayBarcelona()}`);
}
