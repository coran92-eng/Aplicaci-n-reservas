// Fecha de corte de la limpieza mensual de datos personales (dos años). `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fechaCorte, marcaCorte } from "../src/lib/limpieza.ts";

test("la fecha de corte es hoy menos dos años", () => {
  assert.equal(fechaCorte("2026-12-22"), "2024-12-22");
  assert.equal(fechaCorte("2027-03-01"), "2025-03-01");
});

test("un 29 de febrero cae al 28 cuando el año de corte no es bisiesto", () => {
  assert.equal(fechaCorte("2028-02-29"), "2026-02-28");
  assert.equal(fechaCorte("2024-02-29"), "2022-02-28");
});

test("la marca de corte para columnas con hora es el principio de ese día en UTC", () => {
  assert.equal(marcaCorte("2024-12-22"), "2024-12-22T00:00:00.000Z");
});

test("una fecha que no existe no se acepta", () => {
  assert.throws(() => fechaCorte("2026-13-01"));
  assert.throws(() => fechaCorte("ayer"));
});
