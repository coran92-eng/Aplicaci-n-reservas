// Pruebas de las ayudas de sala (funciones puras). `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { coincideBusqueda, emailPendiente, ocupacionReal, partirNombre, MARGEN_SIGUEN_MIN, MAX_PASADO_MIN } from "../src/lib/sala.ts";

const cena = { estado: "llegado", inicio: 20 * 60, duracion: 135, terminada: false }; // 20:00–22:15

test("un grupo sentado que se pasa de su hora sigue ocupando la mesa", () => {
  const ahora = 22 * 60 + 30; // 22:30, un cuarto de hora tarde
  const r = ocupacionReal(cena, ahora);
  assert.equal(r.sobre, 15);
  assert.equal(cena.inicio + r.duracion, ahora + MARGEN_SIGUEN_MIN);
});

test("antes de cumplir su tiempo, la reserva ocupa lo previsto", () => {
  assert.deepEqual(ocupacionReal(cena, 21 * 60), { inicio: 1200, duracion: 135, sobre: 0 });
});

test("después de «Se han ido», la mesa queda libre aunque sigan en estado llegado", () => {
  const idos = { ...cena, duracion: 100, terminada: true }; // se fueron a las 21:40
  assert.deepEqual(ocupacionReal(idos, 22 * 60 + 30), { inicio: 1200, duracion: 100, sobre: 0 });
});

test("una reserva que no ha llegado no se alarga", () => {
  assert.deepEqual(ocupacionReal({ ...cena, estado: "confirmada" }, 22 * 60 + 30), { inicio: 1200, duracion: 135, sobre: 0 });
});

test("otro día que no es hoy (sin hora actual) no se alarga nada", () => {
  assert.deepEqual(ocupacionReal(cena, null), { inicio: 1200, duracion: 135, sobre: 0 });
});

test("pasadas tres horas de su hora, se da por hecho que se fueron y la mesa se libera", () => {
  const ahora = cena.inicio + cena.duracion + MAX_PASADO_MIN + 5;
  assert.deepEqual(ocupacionReal(cena, ahora), { inicio: 1200, duracion: 135, sobre: 0 });
});

test("si llegan antes de su hora, la mesa está ocupada desde que se sientan y acaban a la misma hora", () => {
  const ahora = 19 * 60 + 40; // reserva de las 20:00, sentados a las 19:40
  assert.deepEqual(ocupacionReal(cena, ahora), { inicio: ahora, duracion: 155, sobre: 0 });
});

test("un «Ha llegado» tocado muchas horas antes no bloquea la mesa todo el día", () => {
  assert.deepEqual(ocupacionReal(cena, 13 * 60), { inicio: 1200, duracion: 135, sobre: 0 });
});

test("el buscador encuentra sin acentos, por trozos y por teléfono", () => {
  assert.ok(coincideBusqueda("nuria pu", "Núria Puig", "+34 666 66 66 66"));
  assert.ok(coincideBusqueda("puig nuria", "Núria Puig", null));
  assert.ok(coincideBusqueda("666 666", "Núria Puig", "+34 666 66 66 66"));
  assert.ok(!coincideBusqueda("marta", "Núria Puig", "+34666666666"));
});

test("el buscador no devuelve todo con menos de dos letras", () => {
  assert.ok(!coincideBusqueda("n", "Núria Puig", null));
  assert.ok(!coincideBusqueda("  ", "Núria Puig", null));
});

test("el nombre completo se parte en nombre y apellido", () => {
  assert.deepEqual(partirNombre("  Núria   Puig Mas "), { nombre: "Núria", apellido: "Puig Mas" });
  assert.deepEqual(partirNombre("Sergio"), { nombre: "Sergio", apellido: "" });
});

test("se sabe si a la reserva no le llegó el email", () => {
  assert.equal(emailPendiente("[EMAIL_PENDIENTE] Error 500"), true);
  assert.equal(emailPendiente("VIP\n[EMAIL_BOUNCE] El email ha rebotado"), true);
  assert.equal(emailPendiente("Mesa tranquila"), false);
  assert.equal(emailPendiente(null), false);
});
