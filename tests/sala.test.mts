// Pruebas de las ayudas de sala (funciones puras). `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ocupacionReal, MARGEN_SIGUEN_MIN, MAX_PASADO_MIN } from "../src/lib/sala.ts";

const cena = { estado: "llegado", inicio: 20 * 60, duracion: 135, terminada: false }; // 20:00–22:15

test("un grupo sentado que se pasa de su hora sigue ocupando la mesa", () => {
  const ahora = 22 * 60 + 30; // 22:30, un cuarto de hora tarde
  const r = ocupacionReal(cena, ahora);
  assert.equal(r.sobre, 15);
  assert.equal(cena.inicio + r.duracion, ahora + MARGEN_SIGUEN_MIN);
});

test("antes de cumplir su tiempo, la reserva ocupa lo previsto", () => {
  assert.deepEqual(ocupacionReal(cena, 21 * 60), { duracion: 135, sobre: 0 });
});

test("después de «Se han ido», la mesa queda libre aunque sigan en estado llegado", () => {
  const idos = { ...cena, duracion: 100, terminada: true }; // se fueron a las 21:40
  assert.deepEqual(ocupacionReal(idos, 22 * 60 + 30), { duracion: 100, sobre: 0 });
});

test("una reserva que no ha llegado no se alarga", () => {
  assert.deepEqual(ocupacionReal({ ...cena, estado: "confirmada" }, 22 * 60 + 30), { duracion: 135, sobre: 0 });
});

test("otro día que no es hoy (sin hora actual) no se alarga nada", () => {
  assert.deepEqual(ocupacionReal(cena, null), { duracion: 135, sobre: 0 });
});

test("pasadas tres horas de su hora, se da por hecho que se fueron y la mesa se libera", () => {
  const ahora = cena.inicio + cena.duracion + MAX_PASADO_MIN + 5;
  assert.deepEqual(ocupacionReal(cena, ahora), { duracion: 135, sobre: 0 });
});
