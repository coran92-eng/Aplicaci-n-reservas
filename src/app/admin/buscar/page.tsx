import { createServiceClient } from "@/lib/supabase/server";
import type { Reserva } from "@/lib/supabase/types";
import { SearchForm } from "@/components/admin/SearchForm";
import Link from "next/link";
import { fechaServicioBarcelona } from "@/lib/utils";
import { CANAL_LABEL, apunteApp, apunteExterna, filtrosBusqueda, type Apunte } from "@/lib/canales";
import { requireAdmin } from "@/lib/require-admin";

export const dynamic = "force-dynamic";

function formatDateShort(fecha: string): string {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-ES", {
    weekday: "short", day: "numeric", month: "short", year: "numeric",
  });
}

const STATUS_LABEL: Record<string, string> = {
  confirmada: "Confirmada",
  llegado: "Ha llegado",
  no_show: "No show",
  cancelada: "Cancelada",
  pendiente_aprobacion: "Pendiente",
  rechazada: "Rechazada",
};

export default async function BuscarPage({
  searchParams,
}: {
  searchParams: { q?: string };
}) {
  await requireAdmin();
  const q = (searchParams.q ?? "").trim();
  const today = fechaServicioBarcelona();

  let reservas: Apunte[] = [];

  // Cada palabra tiene que aparecer en algún dato: así se puede buscar «nombre apellido»
  const deApp = q.length >= 2 ? filtrosBusqueda(q, ["nombre", "apellido", "email", "telefono"]) : [];
  if (deApp.length) {
    const supabase = createServiceClient();
    let app = supabase.from("reservas").select("*");
    for (const f of deApp) app = app.or(f);
    let ext = supabase.from("reservas_externas").select("id, fuente, fecha, hora, personas, nombre, telefono, estado, notas, created_at");
    for (const f of filtrosBusqueda(q, ["nombre", "telefono"])) ext = ext.or(f);

    const [a, e] = await Promise.all([
      app.order("fecha", { ascending: false }).order("hora", { ascending: true }).limit(50),
      ext.order("fecha", { ascending: false }).order("hora", { ascending: true }).limit(50),
    ]);

    reservas = [
      ...((a.data ?? []) as Reserva[]).map(apunteApp),
      ...((e.data ?? []) as Parameters<typeof apunteExterna>[0][]).map(apunteExterna),
    ]
      .sort((x, y) => y.fecha.localeCompare(x.fecha) || x.hora.localeCompare(y.hora))
      .slice(0, 50);
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-6">
      <h1 className="text-xl font-bold text-gray-900 mb-4">Buscar reservas</h1>

      <SearchForm initialQ={q} />

      {q.length >= 2 && (
        <div className="mt-4">
          <p className="text-sm text-gray-500 mb-3">
            {reservas.length === 0
              ? `Sin resultados para "${q}"`
              : `${reservas.length} resultado${reservas.length !== 1 ? "s" : ""} para "${q}"`}
          </p>

          <div className="divide-y border rounded-xl overflow-hidden">
            {reservas.map((r) => {
              // Las de fuera se abren en su ficha del planning; las de la web y del bar, en la lista del día
              const href =
                r.tipo === "externa"
                  ? `/admin/planning/${r.fecha}?reserva=${r.id}`
                  : r.fecha === today ? "/admin" : `/admin/dia/${r.fecha}`;
              return (
                <Link
                  key={r.id}
                  href={href}
                  className="flex items-center gap-4 px-4 py-3 bg-white hover:bg-gray-50 transition-colors"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-900 truncate">
                      {r.nombre} {r.apellido}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5 truncate">
                      <span className="capitalize">{formatDateShort(r.fecha)}</span>
                      {" · "}
                      {r.hora}
                      {" · "}
                      {r.personas} pers.
                      {r.telefono && ` · ${r.telefono}`}
                    </p>
                  </div>
                  <span className="flex flex-col items-end gap-1 shrink-0">
                    <span className="rounded-full border border-gray-300 bg-gray-50 px-2 py-0.5 text-xs font-semibold text-gray-700">
                      {CANAL_LABEL[r.canal]}
                    </span>
                    <span className="text-xs text-gray-400">{STATUS_LABEL[r.estado] ?? r.estado}</span>
                  </span>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {q.length > 0 && q.length < 2 && (
        <p className="mt-4 text-sm text-gray-400">Escribe al menos 2 caracteres.</p>
      )}
    </div>
  );
}
