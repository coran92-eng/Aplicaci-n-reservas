// Pruebas del horario de reservas por día de la semana. `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoCierre, duracionesDeConfig, franjasReservables, leerCierres, textoCierre, ultimaReserva, CIERRES_POR_DEFECTO } from "../src/lib/horario.ts";
import { nivelesPorDia } from "../src/lib/nivel-dia.ts";

const FRANJAS: string[] = [];
for (let h = 8; h < 24; h++) for (let m = 0; m < 60; m += 15) if (!(h === 8 && m < 30)) FRANJAS.push(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
for (let m = 0; m < 60; m += 15) FRANJAS.push(`00:${String(m).padStart(2, "0")}`);
const ultima = (fecha: string) => franjasReservables(fecha, FRANJAS).at(-1);

test("lunes a miércoles se cierra a las 23:00: la última reserva es a las 22:00", () => {
  assert.equal(ultima("2026-12-28"), "22:00"); // lunes
  assert.equal(ultima("2026-12-29"), "22:00"); // martes
  assert.equal(ultima("2026-12-30"), "22:00"); // miércoles
});

test("jueves y domingo se cierra a medianoche: la última reserva es a las 23:00", () => {
  assert.equal(ultima("2026-12-31"), "23:00"); // jueves
  assert.equal(ultima("2026-12-27"), "23:00"); // domingo
});

test("viernes y sábado se cierra a la 1:30: la última reserva es a las 00:30", () => {
  assert.equal(ultima("2026-12-25"), "00:30"); // viernes
  assert.equal(ultima("2026-12-26"), "00:30"); // sábado
});

test("la primera hora no cambia", () => {
  assert.equal(franjasReservables("2026-12-28", FRANJAS)[0], "08:30");
});

test("la última reserva es una hora antes del cierre", () => {
  assert.equal(ultimaReserva("2026-12-28"), 22 * 60);
  assert.equal(ultimaReserva("2026-12-26"), 24 * 60 + 30);
});

test("avisa del cierre cuando la duración normal no cabe antes de cerrar", () => {
  assert.equal(avisoCierre("2026-12-28", "21:30", 135), "23:00"); // lunes: 21:30 + 2 h 15 pasa de las 23:00
  assert.equal(avisoCierre("2026-12-28", "20:30", 135), null); // 22:45: cabe
  assert.equal(avisoCierre("2026-12-26", "00:30", 90), "01:30"); // sábado de madrugada
});

test("los cierres guardados en Ajustes mandan; si están mal, valen los de siempre", () => {
  assert.equal(franjasReservables("2026-12-28", FRANJAS, leerCierres({ "1": "00:00" })).at(-1), "23:00");
  assert.deepEqual(leerCierres("no vale"), CIERRES_POR_DEFECTO);
  assert.deepEqual(leerCierres({ "1": "25:99" }), CIERRES_POR_DEFECTO);
});

test("las duraciones para el aviso salen de Ajustes; lo que falta o está mal, como siempre", () => {
  const def = { desayuno: 60, comida: 90, tarde: 90, cena: 135, noche: 90 };
  assert.deepEqual(duracionesDeConfig({ duracion_cena_min: 120, duracion_noche_min: 5 }, def), { ...def, cena: 120 });
});

test("el cierre se dice «a las 23:00», pero «a la 1:30»", () => {
  assert.deepEqual(textoCierre("23:00"), { hora: "23:00", una: false });
  assert.deepEqual(textoCierre("00:00"), { hora: "00:00", una: false });
  assert.deepEqual(textoCierre("01:30"), { hora: "1:30", una: true });
});

test("un lunes con todas sus horas reservables bloqueadas sale «lleno», aunque queden las de después del cierre", () => {
  const bloqueadas = franjasReservables("2026-12-28", FRANJAS).map((hora) => ({ fecha: "2026-12-28", hora: hora + ":00" }));
  const niveles = nivelesPorDia({
    filas: [],
    bloqueadas,
    franjas: (fecha) => franjasReservables(fecha, FRANJAS),
    topeActivo: false,
    topePersonas: 30,
  });
  assert.equal(niveles["2026-12-28"], "full");
});
