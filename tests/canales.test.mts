// Reservas de todos los canales: «Hoy», Registro y CSV. `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./_resolver.mjs", import.meta.url);
const C = await import("../src/lib/canales.ts");
const { computeStats } = await import("../src/lib/registro-stats.ts");

const app = (x: Record<string, unknown> = {}) =>
  C.apunteApp({
    id: "a", nombre: "Ana", apellido: "López", telefono: "+34600000000", email: "ana@example.com", fecha: "2026-12-22",
    hora: "21:00:00", personas: 2, estado: "confirmada", idioma: "es", created_at: "2026-12-22T10:00:00Z", ...x,
  });
const sinReserva = (x: Record<string, unknown> = {}) => app({ id: "w", email: "walkin-1@internal.local", estado: "llegado", ...x });
const externa = (x: Record<string, unknown> = {}) =>
  C.apunteExterna({
    id: "e", fuente: "thefork", nombre: "Marc", telefono: null, fecha: "2026-12-22", hora: "14:00:00", personas: 4,
    estado: "confirmada", created_at: "2026-12-21T10:00:00Z", ...x,
  });

test("cada reserva sabe de qué canal es", () => {
  assert.equal(app().canal, "web");
  assert.equal(sinReserva().canal, "sin_reserva");
  assert.equal(externa().canal, "thefork");
  assert.equal(externa({ fuente: "whatsapp" }).canal, "whatsapp");
  assert.equal(externa({ fuente: "otra" }).canal, "bar");
});

test("los totales del día suman todos los canales y dejan fuera canceladas, rechazadas y no presentados (como el planning)", () => {
  const dia = [app(), sinReserva(), externa(), app({ estado: "cancelada" }), externa({ estado: "no_show" }), app({ estado: "pendiente_aprobacion", personas: 12 })];
  assert.deepEqual(C.totalesDia(dia), { reservas: 4, personas: 20 });
});

test("la lista va en orden de servicio: las 00:15 al final", () => {
  const orden = C.ordenarPorHora([app({ hora: "00:15:00" }), externa({ hora: "23:45:00" }), app({ hora: "08:30:00" })]).map((r) => r.hora);
  assert.deepEqual(orden, ["08:30", "23:45", "00:15"]);
});

test("un «sin reserva» deshecho no se enseña", () => {
  assert.equal(C.visiblesEnElDia([sinReserva({ estado: "cancelada" }), app({ estado: "cancelada" })]).length, 1);
});

test("una reserva de las 00:15 no va con retraso por la tarde", () => {
  const r = app({ hora: "00:15:00" });
  assert.equal(C.conRetraso(r, true, 21 * 60), false);
  assert.equal(C.conRetraso(r, true, 24 * 60 + 31), true);
  assert.equal(C.conRetraso(app({ hora: "21:00:00" }), true, 21 * 60 + 16), true);
  assert.equal(C.conRetraso(app({ hora: "21:00:00" }), false, 23 * 60), false);
});

test("la madrugada es un turno aparte", () => {
  assert.equal(C.turnoDe("12:00"), "almuerzo");
  assert.equal(C.turnoDe("17:00"), "cena");
  assert.equal(C.turnoDe("00:30"), "madrugada");
});

test("el CSV no deja colar fórmulas y respeta los teléfonos", () => {
  assert.equal(C.csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  for (const malo of ["+1+1", "-2+3", "@SUM(A1)", "\t=1"]) assert.ok(C.csvCell(malo).replace(/^"/, "").startsWith("'"), malo);
  assert.equal(C.csvCell("+34 600 000 000"), "+34 600 000 000");
  assert.equal(C.csvCell("Ana; López"), "\"Ana; López\"");
});

test("en las estadísticas, los «sin reserva» no cuentan como reservas y los otros canales sí", () => {
  const rows = [app(), externa(), sinReserva({ personas: 5 }), externa({ id: "n", estado: "no_show", personas: 1 }), sinReserva({ estado: "cancelada" })];
  const s = computeStats({ fechaRows: rows, createdRows: rows, today: "2026-12-22", topePorFranja: 30 });
  assert.equal(s.hoy.reservas, 3); // web, TheFork y el que no vino (como hasta ahora)
  assert.deepEqual(s.sinReserva.hoy, { reservas: 1, comensales: 5 });
  assert.equal(s.cancelacionPct, 33); // 1 no presentado de 3 reservas
  assert.equal(s.captacion.reservas, 3);
  assert.deepEqual(s.canales.map((c) => [c.label, c.reservas]), [["TheFork", 2], ["Web", 1]]);
});

test("las 00:xx cuentan como noche, no como comida", () => {
  const s = computeStats({ fechaRows: [app({ hora: "00:30:00" })], createdRows: [], today: "2026-12-22", topePorFranja: 30 });
  assert.equal(s.franja.fuerte, "cena");
});

test("el buscador admite nombre y apellido juntos y no se rompe con comas o paréntesis", () => {
  assert.deepEqual(C.filtrosBusqueda("Ana López", ["nombre", "apellido"]), [
    'nombre.ilike."%Ana%",apellido.ilike."%Ana%"',
    'nombre.ilike."%López%",apellido.ilike."%López%"',
  ]);
  assert.deepEqual(C.filtrosBusqueda('a,b) "%', ["nombre"]), ['nombre.ilike."%a%"', 'nombre.ilike."%b%"']);
  assert.deepEqual(C.filtrosBusqueda(" , ", ["nombre"]), []);
});
