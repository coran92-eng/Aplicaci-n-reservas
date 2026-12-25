// Pruebas del motor de mesas. Se ejecutan con `npm test` (node, sin dependencias).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  asignar,
  cabe,
  dondeSentar,
  previstasQueCambian,
  sugerenciaGrande,
  duracionPorHora,
  minutos,
  opcionesSala,
  nombreOpcion,
  mesaQuieta,
  numeroMesa,
  MESAS_ARRIBA,
  MESAS_BAJA,
  type Opcion,
  type ReservaMotor,
} from "../src/lib/motor.ts";

const ops = opcionesSala(true);
const R = (id: string, hora: string, personas: number, extra: Partial<ReservaMotor> = {}): ReservaMotor => ({
  id,
  inicio: minutos(hora),
  duracion: duracionPorHora(hora),
  personas,
  ...extra,
});
const mesaDe = (rs: ReservaMotor[], id: string, opciones: Opcion[] = ops) => asignar(rs, opciones).asignacion.get(id)?.id ?? null;
const solapa = (a: ReservaMotor, b: ReservaMotor) => a.inicio < b.inicio + b.duracion && b.inicio < a.inicio + a.duracion;

/** Nunca dos reservas en la misma mesa a la vez, ni más gente de la que cabe. */
function colocacionValida(rs: ReservaMotor[], asg: Map<string, Opcion | null>): string | null {
  for (const r of rs) {
    const o = asg.get(r.id);
    if (o && o.max < r.personas) return `capacidad: ${r.id}`;
  }
  for (let i = 0; i < rs.length; i++)
    for (let j = i + 1; j < rs.length; j++) {
      const a = asg.get(rs[i].id), b = asg.get(rs[j].id);
      if (a && b && solapa(rs[i], rs[j]) && a.mesas.some((m) => b.mesas.includes(m))) return `choque: ${rs[i].id} y ${rs[j].id}`;
    }
  return null;
}

function aleatorio(semilla: number) {
  let s = semilla;
  return () => (s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
}
const HORAS_CENA: string[] = [];
for (let h = 19; h <= 22; h++) for (let m = 0; m < 60; m += 15) if (!(h === 22 && m > 30)) HORAS_CENA.push(`${h}:${String(m).padStart(2, "0")}`);
const personasAlAzar = (rnd: () => number) => {
  const x = rnd();
  return x < 0.5 ? 2 : x < 0.7 ? 4 : x < 0.8 ? 3 : x < 0.88 ? 5 : x < 0.94 ? 6 : x < 0.97 ? 8 : 10;
};

// ── Orden para sentar ────────────────────────────────────────────────────────

test("una pareja va a una mesa suelta de la fila", () => {
  assert.equal(mesaDe([R("a", "21:00", 2)], "a"), "1");
});

test("un grupo de 4 va a dos mesas juntas de la fila", () => {
  assert.equal(mesaDe([R("a", "21:00", 4)], "a"), "1+2");
});

test("un grupo de 6 va a dos mesas juntas con cabeceras, no a la 7", () => {
  assert.equal(mesaDe([R("a", "21:00", 6)], "a"), "1+2");
});

test("de 7 a 11 personas van a la 7 entera, no a mesas pequeñas juntadas", () => {
  for (const p of [7, 8, 9, 10, 11]) assert.equal(mesaDe([R("g", "21:00", p)], "g"), "7", `${p} personas`);
});

test("con la 7 ocupada, un grupo de 8 va a tres mesas juntas de la fila", () => {
  const rs = [R("otro", "21:00", 4, { fijada: ["7A"] }), R("g", "21:00", 8)];
  assert.equal(mesaDe(rs, "g"), "1+2+3");
});

test("el tamaño desde el que un grupo va a la 7 entera se puede cambiar", () => {
  const desde6 = opcionesSala(true, { mesa7Desde: 6 });
  assert.equal(mesaDe([R("g", "21:00", 6)], "g", desde6), "7");
  const desde9 = opcionesSala(true, { mesa7Desde: 9 });
  assert.equal(mesaDe([R("g", "21:00", 8)], "g", desde9), "1+2+3");
});

// ── Duraciones ───────────────────────────────────────────────────────────────

test("la comida empieza a las 12:00: una reserva de las 12:00 dura lo que una comida", () => {
  assert.equal(duracionPorHora("11:45"), 60);
  assert.equal(duracionPorHora("12:00"), 90);
  assert.equal(duracionPorHora("12:15"), 90);
});

// ── Mesas puestas a mano ─────────────────────────────────────────────────────

test("si dos reservas están fijadas en la misma mesa a la vez, la que ya está sentada se queda", () => {
  const rs = [R("pendiente", "20:30", 2, { fijada: ["3"] }), R("sentados", "21:00", 2, { fijada: ["3"], sentada: true })];
  const res = asignar(rs, ops);
  assert.equal(res.asignacion.get("sentados")?.id, "3");
  assert.notEqual(res.asignacion.get("pendiente")?.id, "3");
});

test("arriba, las mesas 10 a 13 se juntan aunque no sean seguidas", () => {
  const lleno: ReservaMotor[] = [
    R("b1", "21:00", 14, { fijada: ["1", "2", "3", "4", "5", "6"] }),
    R("b7", "21:00", 14, { fijada: ["7A", "7B"] }),
    R("u8", "21:00", 6, { fijada: ["8"] }),
    R("u9", "21:00", 6, { fijada: ["9"] }),
    R("u11", "21:00", 2, { fijada: ["11"] }),
    R("u13", "21:00", 2, { fijada: ["13"] }),
  ];
  assert.equal(cabe(lleno, R("n", "21:00", 4), ops), true);
  assert.equal(mesaDe([...lleno, R("n", "21:00", 4)], "n"), "10+12");
});

// ── Mesa prevista: la distribución no se baraja ──────────────────────────────

test("una reserva conserva su mesa prevista cuando entra otra", () => {
  const rs = [R("a", "21:00", 2, { prevista: ["3"] }), R("b", "21:00", 2)];
  const res = asignar(rs, ops);
  assert.equal(res.asignacion.get("a")?.id, "3");
  assert.equal(res.asignacion.get("b")?.id, "1");
});

test("una mesa prevista que choca con una puesta a mano se recoloca sola", () => {
  const rs = [R("mano", "21:00", 2, { fijada: ["3"] }), R("a", "21:00", 2, { prevista: ["3"] })];
  const res = asignar(rs, ops);
  assert.equal(res.asignacion.get("mano")?.id, "3");
  assert.equal(res.asignacion.get("a")?.id, "1");
});

test("solo mueve una reserva colocada cuando hace falta para que quepa la nueva", () => {
  const rs: ReservaMotor[] = [
    ...["1", "2", "3", "4", "5"].map((m) => R(`p${m}`, "21:00", 2, { prevista: [m] })),
    R("q", "21:00", 2, { prevista: ["7A"] }),
    R("u8", "21:00", 6, { fijada: ["8"] }),
    R("u9", "21:00", 6, { fijada: ["9"] }),
    R("u10", "21:00", 8, { fijada: ["10", "11", "12", "13"] }),
    R("nueva", "21:00", 8),
  ];
  const res = asignar(rs, ops);
  assert.deepEqual(res.sinSitio, []);
  assert.equal(res.asignacion.get("nueva")?.id, "7");
  assert.equal(res.asignacion.get("q")?.id, "6");
  for (const m of ["1", "2", "3", "4", "5"]) assert.equal(res.asignacion.get(`p${m}`)?.id, m);
});

test("si baja a alguien de arriba cuando queda sitio abajo, no mueve a nadie más", () => {
  // «arriba» tenía mesa prevista arriba; abajo se ha quedado libre: baja. El resto sigue donde estaba.
  const rs = [R("abajo", "21:00", 2, { prevista: ["2"] }), R("arriba", "21:00", 2, { prevista: ["10"] })];
  const res = asignar(rs, ops);
  assert.equal(res.asignacion.get("abajo")?.id, "2");
  assert.equal(res.asignacion.get("arriba")?.zona, "baja");
});

// ── Noches llenas ────────────────────────────────────────────────────────────

test("noches llenas: lo que acepta cabe() nunca sale «sin mesa», y nadie cambia de mesa si había hueco", () => {
  const rnd = aleatorio(12345);
  let aceptadas = 0;
  for (let noche = 0; noche < 40; noche++) {
    let rs: ReservaMotor[] = [];
    for (let i = 0; i < 45; i++) {
      const h = HORAS_CENA[Math.floor(rnd() * HORAS_CENA.length)];
      const nueva = R(`r${i}`, h, personasAlAzar(rnd));
      const antes = asignar(rs, ops);
      assert.deepEqual(antes.sinSitio, [], `noche ${noche}: ya había alguien sin mesa antes de la reserva ${i}`);
      if (!cabe(rs, nueva, ops, antes)) continue;
      const hayHueco = ops.some(
        (o) => o.max >= nueva.personas && rs.every((r) => !solapa(r, nueva) || !antes.asignacion.get(r.id)!.mesas.some((m) => o.mesas.includes(m))),
      );
      const todas = [...rs, nueva];
      const despues = asignar(todas, ops);
      assert.equal(colocacionValida(todas, despues.asignacion), null);
      assert.deepEqual(despues.sinSitio, [], `noche ${noche}: la reserva ${i} (${nueva.personas} p) se aceptó y alguien queda sin mesa`);
      if (hayHueco) {
        // Solo vale cambiar de mesa para ir a su sitio (de arriba a abajo, o de la 7 a la fila), que es lo que quiere el bar
        const movidas = rs.filter((r) => {
          const a = antes.asignacion.get(r.id)!, b = despues.asignacion.get(r.id)!;
          const aSuSitio = (a.zona === "arriba" && b.zona === "baja") || (a.id.startsWith("7") && !b.id.startsWith("7") && b.zona === "baja");
          return a.id !== b.id && !aSuSitio;
        });
        assert.deepEqual(movidas.map((r) => r.id), [], `noche ${noche}: había hueco para la reserva ${i} y se movió a otras`);
      }
      // El planning guarda la mesa de cada una: la siguiente vez se respeta
      rs = todas.map((r) => ({ ...r, prevista: despues.asignacion.get(r.id)!.mesas }));
      aceptadas++;
    }
  }
  assert.ok(aceptadas > 600, `se esperaban noches llenas (aceptadas: ${aceptadas})`);
});

test("sin mesas previstas guardadas, cabe() y el planning siguen de acuerdo", () => {
  const rnd = aleatorio(777);
  for (let noche = 0; noche < 25; noche++) {
    const rs: ReservaMotor[] = [];
    for (let i = 0; i < 45; i++) {
      const h = HORAS_CENA[Math.floor(rnd() * HORAS_CENA.length)];
      const nueva = R(`r${i}`, h, personasAlAzar(rnd));
      if (!cabe(rs, nueva, ops)) continue;
      rs.push(nueva);
      const res = asignar(rs, ops);
      assert.equal(colocacionValida(rs, res.asignacion), null);
      assert.deepEqual(res.sinSitio, [], `noche ${noche}: tras aceptar la reserva ${i}, el planning deja a alguien sin mesa`);
    }
  }
});

// ── Guardar la mesa prevista ─────────────────────────────────────────────────

test("solo se guardan las mesas previstas que han cambiado", () => {
  const rs = [R("igual", "21:00", 2, { prevista: ["1"] }), R("nueva", "21:00", 2), R("mano", "21:00", 2, { fijada: ["5"] })];
  const cambios = previstasQueCambian(rs, asignar(rs, ops).asignacion);
  assert.deepEqual(cambios, [{ id: "nueva", mesas: ["2"] }]);
});

// ── Grupos grandes ───────────────────────────────────────────────────────────

test("para un grupo de 16 propone la 7 entera si está libre", () => {
  assert.deepEqual(sugerenciaGrande([], R("g", "21:00", 16), ops)?.mesas, ["7A", "7B"]);
});

test("si la 7 está puesta a mano a otro grupo, para 14 propone la fila entera", () => {
  const rs = [R("otro", "21:00", 10, { fijada: ["7A", "7B"] })];
  assert.equal(sugerenciaGrande(rs, R("g", "21:00", 14), ops)?.id, "1+2+3+4+5+6");
});

test("no propone nada si ponerlo ahí deja a otra reserva sin mesa, o si no cabe en ninguna", () => {
  const rs = [R("otro", "21:00", 10, { fijada: ["7A", "7B"] }), ...["1", "2"].map((m) => R(`p${m}`, "21:00", 2, { fijada: [m] }))];
  assert.equal(sugerenciaGrande(rs, R("g", "21:00", 14), ops), null);
  assert.equal(sugerenciaGrande([], R("g", "21:00", 25), ops), null);
});

// ── Mesas que acaban de quedar libres y gente ya sentada ─────────────────────

test("quien se sienta en una mesa recién liberada sale en esa mesa, aunque los tramos se pisen", () => {
  const rs = [
    R("uno", "20:00", 2, { fijada: ["1"], sentada: true, terminada: true, duracion: 145 }), // se fueron a las 22:25
    R("dos", "22:15", 2, { fijada: ["1"], sentada: true }),
  ];
  const res = asignar(rs, ops);
  assert.equal(res.asignacion.get("dos")?.id, "1");
  assert.equal(res.asignacion.get("uno")?.id, "1"); // en el dibujo sigue donde estuvo
  const sitios = dondeSentar(rs, minutos("22:27"), 2, 90, ops, res).map((d) => d.opcion.id);
  assert.ok(!sitios.includes("1"));
});

test("una reserva terminada no quita sitio", () => {
  const rs = opcionesSala(true).filter((o) => o.mesas.length === 1).map((o) => R(o.id, "20:00", o.max, { fijada: o.mesas, sentada: true, terminada: true }));
  assert.equal(cabe(rs, R("n", "20:30", 2), ops), true);
});

test("a quien ya está sentado no se le cambia de mesa, aunque abajo quede sitio", () => {
  const rs = [R("sentados", "21:00", 4, { prevista: ["8"], sentada: true })];
  assert.equal(mesaDe(rs, "sentados"), "8");
});

test("cuando la fila se vacía, la pareja que estaba en la 7 vuelve a la fila y deja la 7 al grupo grande", () => {
  const rs = [R("pareja", "21:00", 2, { prevista: ["7A"] }), R("grupo", "21:00", 9)];
  const res = asignar(rs, ops);
  assert.equal(res.asignacion.get("pareja")?.id, "1");
  assert.equal(res.asignacion.get("grupo")?.id, "7");
});

// ── La mesa 7: una sola mesa física que se puede partir en dos (Coran, 22/12/2026) ──

test("con mucha gente, la 7 se parte en dos lados: 4 y 4, o 5 y 5", () => {
  const fila = ["1", "2", "3", "4", "5", "6"].map((m) => R(`f${m}`, "21:00", 2, { fijada: [m] }));
  for (const [x, y] of [[4, 4], [5, 5], [4, 5]]) {
    const { asignacion } = asignar([...fila, R("a", "21:00", x), R("b", "21:00", y)], ops);
    assert.deepEqual([asignacion.get("a")!.mesas, asignacion.get("b")!.mesas].flat().sort(), ["7A", "7B"], `${x} y ${y}`);
  }
});

test("los grupos de 7 o más van a la 7 entera, y nunca a un lado si en el otro hay gente", () => {
  for (const n of [7, 8, 10, 11]) assert.equal(mesaDe([R("g", "21:00", n)], "g"), "7", `${n} personas`);
  const conGente = [R("otro", "21:00", 4, { fijada: ["7A"], sentada: true }), R("g", "21:00", 8)];
  assert.ok(!asignar(conGente, ops).asignacion.get("g")!.mesas.some((m) => m.startsWith("7")));
});

test("los números de arriba: 27 a 22 en pantalla, con los ids de siempre por dentro", () => {
  assert.deepEqual(MESAS_ARRIBA.map(numeroMesa), ["27", "26", "25", "24", "23", "22"]);
  assert.deepEqual(MESAS_BAJA.map(numeroMesa), MESAS_BAJA);
  const nombre = (id: string) => nombreOpcion(ops.find((o) => o.id === id)!);
  assert.equal(nombre("8"), "Mesa 27");
  assert.equal(nombre("9"), "Mesa 26");
  assert.equal(nombre("10"), "Mesa 25");
  assert.equal(nombre("13"), "Mesa 22");
  assert.equal(nombre("11+12"), "Mesas 23+24");
  assert.equal(nombre("10+11+12+13"), "Mesas 22+23+24+25");
  assert.equal(nombre("2+3"), "Mesas 2+3");
  assert.equal(nombre("7"), "7 entera");
  // Ningún nombre se repite: dos mesas no pueden salir con el mismo número
  assert.equal(new Set(ops.map(nombreOpcion)).size, ops.length);
});

// ── Mesas quietas durante el turno (Coran, 25/12/2026) ──

test("las reservas se quedan quietas a las 11:00 (mediodía) y a las 18:00 (noche), o una hora antes de llegar", () => {
  const q = (h: string, ahora: string) => mesaQuieta(minutos(h), minutos(ahora));
  assert.equal(mesaQuieta(minutos("21:00"), null), false); // otro día
  assert.equal(q("13:30", "10:59"), false);
  assert.equal(q("13:30", "11:00"), true);
  assert.equal(q("17:45", "11:00"), true);
  assert.equal(q("21:00", "17:59"), false);
  assert.equal(q("21:00", "18:00"), true);
  assert.equal(q("00:15", "18:00"), true);
  assert.equal(q("18:00", "16:59"), false);
  assert.equal(q("18:00", "17:00"), true); // Nochebuena
  assert.equal(q("20:00", "20:30"), true); // va tarde
});

test("quieta: si en su mesa siguen sentados, no se mueve (y sin turno, sí)", () => {
  const sentados = R("s", "19:00", 2, { fijada: ["5"], sentada: true, duracion: 200 }); // siguen hasta las 22:20
  const espera = (quieta: boolean) => R("e", "21:00", 2, { prevista: ["5"], quieta });
  assert.equal(mesaDe([sentados, espera(true)], "e"), "5");
  assert.equal(mesaDe([sentados, espera(true)], "s"), "5");
  assert.notEqual(mesaDe([sentados, espera(false)], "e"), "5");
  // Puesta a mano, igual
  assert.equal(mesaDe([sentados, R("e", "21:00", 2, { fijada: ["5"], quieta: true })], "e"), "5");
});

test("quieta: aunque se libere una mesa abajo o en la fila, no cambia de sitio", () => {
  const rs = (quieta: boolean) => [R("arriba", "21:00", 2, { prevista: ["10"], quieta }), R("en7", "21:00", 2, { prevista: ["7A"], quieta })];
  assert.equal(mesaDe(rs(true), "arriba"), "10");
  assert.equal(mesaDe(rs(true), "en7"), "7A");
  assert.notEqual(mesaDe(rs(false), "arriba"), "10");
  assert.notEqual(mesaDe(rs(false), "en7"), "7A");
});

test("quieta: una reserva nueva solo entra si cabe sin mover a nadie", () => {
  // Fila de abajo y 7 llenas de parejas; arriba solo quedan sueltas 10 y 12: 4 personas ahí sí caben (se juntan)
  const lleno = ["1", "2", "3", "4", "5", "6", "7A", "7B", "8", "9", "11", "13"].map((m, i) => R("r" + i, "21:00", 2, { prevista: [m], quieta: true }));
  assert.ok(cabe(lleno, R("n", "21:00", 2), ops));
  assert.ok(cabe(lleno, R("n", "21:00", 6), ops));
  assert.ok(!cabe(lleno, R("n", "21:00", 7), ops));
  const sinSueltas = [...lleno, R("x", "21:00", 2, { prevista: ["10"], quieta: true }), R("y", "21:00", 2, { prevista: ["12"], quieta: true })];
  assert.ok(!cabe(sinSueltas, R("n", "21:00", 2), ops));
  // Y las demás siguen donde estaban
  const con = asignar([...lleno, R("n", "21:00", 6)], ops).asignacion;
  for (const r of lleno) assert.deepEqual(con.get(r.id)?.mesas, r.prevista);
});

test("quieta: cede la mesa si alguien pone ahí a otra a mano, y busca sitio si ahora son más", () => {
  const rs = [R("q", "21:00", 2, { prevista: ["3"], quieta: true }), R("m", "21:00", 2, { fijada: ["3"], quieta: true })];
  assert.equal(mesaDe(rs, "m"), "3");
  assert.notEqual(mesaDe(rs, "q"), "3");
  assert.ok(mesaDe(rs, "q"));
  const mas = asignar([R("q", "21:00", 5, { prevista: ["3"], quieta: true })], ops).asignacion.get("q");
  assert.ok(mas && mas.max >= 5);
});
