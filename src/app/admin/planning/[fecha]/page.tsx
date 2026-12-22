import { notFound } from "next/navigation";
import { requireSala } from "@/lib/require-admin";
import { fechaServicioBarcelona, generateTimeSlots, minutosServicioAhora } from "@/lib/utils";
import { planDia, esGrupoGrande, leerCerradas, leerFichas, type FichaCliente, type ReservaPlan } from "@/lib/motor-db";
import { horasConMesa, minutos, nombreOpcion, sugerenciaGrande, MESAS_ARRIBA, MESAS_BAJA, type Opcion } from "@/lib/motor";
import { franjasReservables, horaCierre } from "@/lib/horario";
import { leerNotaDia } from "@/actions/motor";
import { AutoRefresh } from "@/components/admin/AutoRefresh";
import { PlanningBoard, type PlanningData, type PlanningReserva } from "@/components/admin/PlanningBoard";

export const dynamic = "force-dynamic";

/** "19:00, 19:15, 19:30, 20:00" → "19:00–19:30 · 20:00" (franjas de 15 min seguidas, juntas). */
function tramos(horas: string[]): string[] {
  const todas = generateTimeSlots();
  const idx = horas.map((h) => todas.indexOf(h)).filter((i) => i >= 0).sort((a, b) => a - b);
  const out: string[] = [];
  let ini = -1;
  let prev = -2;
  for (const i of idx) {
    if (i !== prev + 1) {
      if (ini >= 0) out.push(ini === prev ? todas[ini] : `${todas[ini]}–${todas[prev]}`);
      ini = i;
    }
    prev = i;
  }
  if (ini >= 0) out.push(ini === prev ? todas[ini] : `${todas[ini]}–${todas[prev]}`);
  return out;
}

const aOpcion = (o: Opcion | null | undefined) => (o ? { id: o.id, nombre: nombreOpcion(o), mesas: o.mesas } : null);

function aPlanning(
  r: ReservaPlan,
  opcion: PlanningReserva["opcion"],
  grande: boolean,
  fichas: Record<string, FichaCliente>,
  sugerencia: PlanningReserva["sugerencia"] = null,
): PlanningReserva {
  const ficha = r.clienteId ? fichas[r.clienteId] : undefined;
  return {
    id: r.id,
    tipo: r.tipo,
    fuente: r.fuente,
    nombre: r.nombre,
    hora: r.hora,
    inicio: r.inicio,
    duracion: r.duracion,
    personas: r.personas,
    estado: r.estado,
    notas: r.notas,
    telefono: r.telefono,
    fijada: Boolean(r.fijada && r.fijada.length),
    grande,
    menu: r.menu,
    pago: r.pago,
    senal: r.senal,
    notasInternas: r.notasInternas,
    idioma: r.idioma,
    opcion,
    finPrevisto: r.finPrevisto,
    sobre: r.sobre,
    terminada: r.terminada,
    sinEmail: r.sinEmail,
    creada: r.creada,
    ficha: ficha ?? null,
    sugerencia,
  };
}

export default async function PlanningPage({ params: { fecha } }: { params: { fecha: string } }) {
  const rol = await requireSala();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) notFound();

  const dia = await planDia(fecha);
  const { resultado } = dia;
  const [cerradas, nota, fichas] = await Promise.all([
    leerCerradas(fecha),
    leerNotaDia(fecha),
    leerFichas([...dia.reservas, ...dia.grandes].flatMap((r) => (r.clienteId ? [r.clienteId] : [])), fecha),
  ]);
  const slots = generateTimeSlots();

  // Horas sin mesa para grupos típicos (lo que la web ya no ofrece). Hoy, solo las que quedan por venir.
  const ahora = fecha === fechaServicioBarcelona() ? minutosServicioAhora() : null;
  const quedan = franjasReservables(fecha, slots, dia.cfg.cierres).filter((s) => ahora === null || minutos(s) > ahora);
  const sinMesa = [2, 4, 6].map((p) => {
    const con = new Set(horasConMesa(dia.reservas, quedan, p, dia.opciones, dia.cfg.duraciones));
    return { personas: p, tramos: tramos(quedan.filter((s) => !con.has(s))) };
  });

  const data: PlanningData = {
    fecha,
    hoy: fechaServicioBarcelona(),
    rol,
    arriba: dia.arriba,
    bloqueoActivo: dia.cfg.bloqueoActivo,
    duraciones: dia.cfg.duraciones,
    // Las dos plantas siempre a la vista (arriba se usa cuando abajo no hay sitio)
    mesas: [...MESAS_BAJA, ...MESAS_ARRIBA],
    opciones: dia.opciones.map((o) => ({ id: o.id, nombre: nombreOpcion(o), mesas: o.mesas, max: o.max, zona: o.zona })),
    reservas: dia.reservas.map((r) => {
      return aPlanning(r, aOpcion(resultado.asignacion.get(r.id)), esGrupoGrande(r.personas, dia.cfg), fichas);
    }),
    // Grupos grandes sin mesas puestas: van aparte y se asignan a mano
    grandes: dia.grandes.map((r) => aPlanning(r, null, true, fichas, aOpcion(sugerenciaGrande(dia.reservas, r, dia.opciones)))),
    limiteGrupo: dia.cfg.limiteGrupo,
    sinMesa,
    slots,
    cerradas,
    nota,
    cierre: horaCierre(fecha, dia.cfg.cierres),
  };

  return (
    <>
      <AutoRefresh intervalMs={30000} />
      <PlanningBoard data={data} />
    </>
  );
}
