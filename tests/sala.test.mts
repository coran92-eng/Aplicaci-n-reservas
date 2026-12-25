// Pruebas de las ayudas de sala (funciones puras). `npm test`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

register("./_resolver.mjs", import.meta.url);
const {
  alCuarto,
  coincideBusqueda,
  estirarMesas,
  quienesHay,
  destinoAlSoltar,
  mesasPilladas,
  emailPendiente,
  ocupacionReal,
  partirNombre,
  MARGEN_SIGUEN_MIN,
  MAX_PASADO_MIN,
  aplicarCola,
  diaAlQueSaltar,
  encolar,
  horaSalida,
  mesasLibresAhora,
  notasEditables,
  ponerAlDia,
  reservasNuevas,
  resumenDia,
  siguienteEnCola,
  siguienteLlegada,
  sinMarcar,
  textoFicha,
  trasEnviar,
} = await import("../src/lib/sala.ts");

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

// ── Planning del iPad de la barra ──

const res = (x: object) => ({
  id: "a",
  nombre: "Laura",
  fuente: "app",
  estado: "confirmada",
  hora: "21:30",
  inicio: 21 * 60 + 30,
  duracion: 120,
  finPrevisto: 23 * 60 + 30,
  sobre: 0,
  terminada: false,
  personas: 4,
  creada: null as string | null,
  opcion: { id: "3", nombre: "Mesa 3", mesas: ["3"] } as { id: string; nombre: string; mesas: string[] } | null,
  ...x,
});
const sentados = res({ id: "s", nombre: "Pep", estado: "llegado", inicio: 19 * 60, duracion: 135, finPrevisto: 21 * 60 + 15 });

test("sin refrescos (sin red), quien se pasa de su hora sigue ocupando la mesa", () => {
  const r = ponerAlDia(sentados, 21 * 60 + 35);
  assert.equal(r.sobre, 20);
  assert.equal(r.inicio + r.duracion, 21 * 60 + 35 + MARGEN_SIGUEN_MIN);
  assert.equal(horaSalida(r), 21 * 60 + 15); // la hora de salida que se enseña es la prevista
  assert.equal(ponerAlDia({ ...sentados, terminada: true }, 21 * 60 + 35).sobre, 0);
  assert.equal(horaSalida(sentados), 21 * 60 + 15);
});

test("avisa de la reserva que llega en 30 min a una de las mesas ocupadas", () => {
  const laura = res({ opcion: { id: "3+4", nombre: "Mesas 3+4", mesas: ["3", "4"] } });
  const lejos = res({ id: "l", inicio: 22 * 60 + 30, hora: "22:30" });
  const a = siguienteLlegada(sentados, [sentados, lejos, laura], 21 * 60);
  assert.deepEqual(a, { id: "a", mesa: "3", nombre: "Laura", personas: 4, hora: "21:30" });
  assert.equal(siguienteLlegada(sentados, [sentados, laura], 20 * 60 + 30), null); // falta una hora
  assert.equal(siguienteLlegada(sentados, [{ ...laura, estado: "llegado" }], 21 * 60), null);
  assert.equal(siguienteLlegada(sentados, [{ ...laura, opcion: { id: "5", nombre: "Mesa 5", mesas: ["5"] } }], 21 * 60), null);
  assert.equal(siguienteLlegada(sentados, [laura], 21 * 60 + 40)?.nombre, "Laura"); // va tarde: sigue esperando mesa
});

test("la cola sin conexión guarda en orden y no repite el mismo toque", () => {
  const llega = { id: "a", tipo: "app" as const, accion: "llegado" as const, nombre: "Laura" };
  const seVan = { id: "a", tipo: "app" as const, accion: "se_han_ido" as const, nombre: "Laura" };
  let cola = encolar([], llega);
  cola = encolar(cola, seVan);
  cola = encolar(cola, { ...llega, mesas: ["5"] });
  assert.deepEqual(cola.map((x) => x.accion), ["llegado", "se_han_ido"]);
  assert.deepEqual(cola[0].mesas, ["5"]);
  // «No vino» sustituye a un «Ha llegado» que aún no se había enviado
  assert.deepEqual(encolar([llega], { ...llega, accion: "no_show" }).map((x) => x.accion), ["no_show"]);
});

test("lo que está en la cola se ve como pendiente de guardar", () => {
  const opciones = [{ id: "5", nombre: "Mesa 5", mesas: ["5"], max: 4 }];
  const [a] = aplicarCola([res({})], [{ id: "a", tipo: "app", accion: "llegado", nombre: "Laura", mesas: ["5"] }], opciones);
  assert.equal(a.estado, "llegado");
  assert.equal(a.opcion?.nombre, "Mesa 5");
  assert.equal(a.pendiente, "llegado");
  const [b] = aplicarCola([res({})], [{ id: "a", tipo: "app", accion: "no_show", nombre: "Laura" }], opciones);
  assert.equal(b.estado, "confirmada");
  assert.equal(b.pendiente, "no_show");
  const [c] = aplicarCola([sentados], [{ id: "s", tipo: "app", accion: "se_han_ido", nombre: "Pep" }], opciones);
  assert.equal(c.pendiente, "se_han_ido");
  assert.equal(c.sobre, 0);
});

test("al reenviar: hecho, descartar si había cambiado, esperar si no hay respuesta", () => {
  assert.equal(trasEnviar({ ok: true }), "hecho");
  assert.equal(trasEnviar({ ok: false, error: "estado_cambiado" }), "descartar");
  assert.equal(trasEnviar({ ok: false, error: "no_es_hoy" }), "descartar");
  assert.equal(trasEnviar({ ok: false, error: "por_aprobar" }), "descartar");
  assert.equal(trasEnviar({ ok: false, error: "aun_no_es_hoy" }), "descartar");
  assert.equal(trasEnviar({ ok: false, error: "fetch failed" }), "esperar"); // fallo del servidor: se reintenta
  assert.equal(trasEnviar(null), "esperar");
});

test("al reenviar: tres respuestas con un error raro y se deja, para no bloquear lo de detrás", () => {
  const fallo = { ok: false, error: "algo_raro" };
  assert.equal(trasEnviar(fallo, 0), "esperar");
  assert.equal(trasEnviar(fallo, 1), "esperar");
  assert.equal(trasEnviar(fallo, 2), "rendirse");
  assert.equal(trasEnviar(null, 50), "esperar"); // sin respuesta se espera lo que haga falta
  assert.equal(trasEnviar({ ok: true }, 2), "hecho");
});

test("la ficha del cliente en una línea", () => {
  assert.equal(
    textoFicha({ visitas: 2, noShows: 0, notas: null, ultimaNota: "Alergia a los frutos secos" }),
    "3ª visita · la última vez: Alergia a los frutos secos",
  );
  assert.equal(textoFicha({ visitas: 0, noShows: 2, notas: "Cliente habitual", ultimaNota: null }), "Cliente habitual · no vino 2 veces");
  assert.equal(textoFicha({ visitas: 0, noShows: 0, notas: null, ultimaNota: null }), null);
  assert.equal(textoFicha(null), null);
});

test("cerrar servicio: las confirmadas cuya hora ya pasó y nadie marcó", () => {
  const pasada = res({ id: "p", inicio: 20 * 60 });
  const futura = res({ id: "f", inicio: 23 * 60 });
  const validar = res({ id: "v", inicio: 20 * 60, estado: "pendiente_aprobacion" });
  const todas = [futura, pasada, validar, sentados];
  assert.deepEqual(sinMarcar(todas, 21 * 60).map((r) => r.id), ["p"]);
  assert.deepEqual(sinMarcar(todas, Infinity).map((r) => r.id), ["p", "f"]); // día pasado
  assert.deepEqual(sinMarcar(todas, null), []); // día futuro
});

test("resumen del día", () => {
  const r = resumenDia(
    [res({ personas: 4 }), res({ id: "w", fuente: "walkin", personas: 3 }), res({ id: "g", personas: 16 })],
    [{ estado: "no_show" }, { estado: "cancelada" }, { estado: "cancelada" }],
  );
  assert.deepEqual(r, { reservas: 2, personas: 20, sinReserva: 1, personasSinReserva: 3, noVinieron: 1, canceladas: 2 });
});

test("«Otra mesa»: las libres ahora, primero las que no esperan a nadie", () => {
  const opciones = [
    { id: "2", nombre: "Mesa 2", mesas: ["2"], max: 4 },
    { id: "3", nombre: "Mesa 3", mesas: ["3"], max: 4 },
    { id: "4", nombre: "Mesa 4", mesas: ["4"], max: 4 },
    { id: "5", nombre: "Mesa 5", mesas: ["5"], max: 2 },
  ];
  const luego = res({ id: "b", inicio: 21 * 60 + 45, hora: "21:45", opcion: { id: "2", nombre: "Mesa 2", mesas: ["2"] } });
  const libres = mesasLibresAhora(opciones, [sentados, luego, res({ id: "yo", inicio: 21 * 60 })], 21 * 60, { id: "yo", personas: 4, duracion: 120 });
  assert.deepEqual(libres.map((o) => [o.id, o.llega]), [["4", null], ["2", "21:45"]]);
  // Los que ya se han ido no ocupan, aunque el toque siga en la cola o se fueran antes de su hora
  const idos = [{ ...sentados, terminada: true }, { ...luego, terminada: true }];
  assert.deepEqual(
    mesasLibresAhora(opciones, idos, 21 * 60, { id: "yo", personas: 4, duracion: 120 }).map((o) => [o.id, o.llega]),
    [["2", null], ["3", null], ["4", null]],
  );
});

test("«Otra mesa»: a igualdad, primero las de abajo", () => {
  const opciones = [
    { id: "10", nombre: "Mesa 10", mesas: ["10"], max: 4, zona: "arriba" },
    { id: "7B", nombre: "7 · extremo B", mesas: ["7B"], max: 5, zona: "baja" },
  ];
  const libres = mesasLibresAhora(opciones, [], 21 * 60, { id: "yo", personas: 2, duracion: 120 });
  assert.deepEqual(libres.map((o) => o.id), ["7B", "10"]);
});

test("al editar las notas no salen los avisos del sistema, y se conservan los saltos de línea", () => {
  assert.equal(notasEditables("Trona\n[EMAIL_PENDIENTE] Error 500\nVentana"), "Trona\nVentana");
  assert.equal(notasEditables(null), "");
});

test("reservas nuevas: las posteriores a la última vista, sin las de la puerta", () => {
  const vieja = res({ id: "v", creada: "2026-12-22T18:00:00.000+00:00" });
  const nueva = res({ id: "n", creada: "2026-12-22T20:00:00.000000+00:00" });
  const puerta = res({ id: "w", fuente: "walkin", creada: "2026-12-22T20:00:00+00:00" });
  assert.deepEqual(reservasNuevas([vieja, nueva, puerta], "2026-12-22T19:00:00Z").map((r) => r.id), ["n"]);
});

test("al cambiar el día de servicio, la pantalla de «hoy» pasa al día nuevo", () => {
  assert.equal(diaAlQueSaltar("2026-12-22", "2026-12-23", "2026-12-22"), "2026-12-23");
  assert.equal(diaAlQueSaltar("2026-12-22", "2026-12-23", "2026-12-30"), null); // se estaba mirando otro día
  assert.equal(diaAlQueSaltar("2026-12-22", "2026-12-22", "2026-12-22"), null);
});

test("un «Ha llegado» parado por mesa ocupada no se pinta, ni lo que venga detrás de esa reserva", () => {
  const ocupante = { id: "o", tipo: "app" as const, nombre: "Pep", mesas: ["3"] };
  const cola = [
    { id: "a", tipo: "app" as const, accion: "llegado" as const, nombre: "Laura", ocupante },
    { id: "a", tipo: "app" as const, accion: "se_han_ido" as const, nombre: "Laura" },
  ];
  const [a] = aplicarCola([res({})], cola, []);
  assert.equal(a.estado, "confirmada");
  assert.equal(a.pendiente, undefined);
  assert.equal(siguienteEnCola(cola), undefined);
  assert.equal(siguienteEnCola([...cola, { id: "b", tipo: "app", accion: "no_show", nombre: "Kim" }])?.id, "b");
});

test("al sentar en mesas juntadas sin red, sale el número de la mesa, no su id", () => {
  const [r] = aplicarCola([res({ id: "a" })], [{ id: "a", accion: "llegado", mesas: ["8", "9"] } as never], [], 21 * 60);
  assert.equal((r as { opcion: { id: string; nombre: string } }).opcion.nombre, "Mesas 26+27");
  assert.equal((r as { opcion: { id: string; nombre: string } }).opcion.id, "8+9");
});

// ── Arrastrar reservas ──
{
  const { opcionesSala, nombreOpcion, MESAS_BAJA, MESAS_ARRIBA } = await import("../src/lib/motor.ts");
  const orden = [...MESAS_BAJA, ...MESAS_ARRIBA];
  const ops = opcionesSala(true).map((o) => ({ mesas: o.mesas, nombre: nombreOpcion(o), max: o.max }));
  const G = (id: string, mesas: string[], personas: number, h = 21, extra: Record<string, unknown> = {}) => ({
    id, nombre: id, personas, estado: "confirmada", hora: `${h}:00`, inicio: h * 60, duracion: 135, opcion: { mesas }, ...extra,
  });
  const soltar = (r: ReturnType<typeof G>, mesa: string, rs: ReturnType<typeof G>[]) => destinoAlSoltar(r, mesa, rs, ops, orden);

  test("arrastrar a una mesa libre: se queda ahí; en la suya, no pasa nada", () => {
    const a = G("a", ["10"], 2);
    assert.deepEqual(soltar(a, "3", [a]), { tipo: "libre", mesas: ["3"], nombre: "Mesa 3" });
    assert.deepEqual(soltar(a, "8", [a]), { tipo: "libre", mesas: ["8"], nombre: "Mesa 27" });
    assert.deepEqual(soltar(a, "10", [a]), { tipo: "igual" });
  });

  test("arrastrar un grupo que no cabe en una mesa: junta la de al lado que esté libre", () => {
    const a = G("a", ["8"], 4), b = G("b", ["3"], 2);
    assert.deepEqual(soltar(a, "1", [a, b]), { tipo: "libre", mesas: ["1", "2"], nombre: "Mesas 1+2" });
    assert.deepEqual(soltar(a, "2", [a, b]), { tipo: "libre", mesas: ["1", "2"], nombre: "Mesas 1+2" }); // la 3 está cogida
    const seis = G("s", ["8"], 6);
    const d = soltar(seis, "7A", [seis]);
    assert.ok(d.tipo === "libre" && d.mesas.join() === "7A,7B");
    assert.equal(soltar(G("z", ["7A", "7B"], 25), "1", []).tipo, "no_caben");
  });

  test("arrastrar encima de otra reserva: se cambian una por otra si caben las dos", () => {
    const a = G("a", ["10"], 2), b = G("b", ["3"], 2);
    const d = soltar(a, "3", [a, b]);
    assert.ok(d.tipo === "cambio" && d.con.id === "b" && d.suyas.join() === "10" && d.suyo === "Mesa 25");
    // Si comparten una mesa, la otra se queda con la que sobra: 11+12 encima de la 13 → 12+13, y la otra a la 11
    const cuatro = G("c", ["11", "12"], 4), dos = G("d", ["13"], 2);
    const e = soltar(cuatro, "13", [cuatro, dos]);
    assert.ok(e.tipo === "cambio" && e.mesas.join() === "12,13" && e.suyas.join() === "11");
    // A otra hora no estorba
    assert.equal(soltar(a, "3", [a, G("b", ["3"], 2, 13)]).tipo, "libre");
    // La otra no cabe en la mía: no se propone
    const grande = G("g", ["7A"], 5);
    assert.equal(soltar(a, "7A", [a, grande]).tipo, "ocupada");
    // Ni si en la mía, a la hora de la otra, hay alguien más
    const tarde = G("t", ["10"], 2, 19), antes = G("p", ["3"], 2, 20);
    assert.equal(soltar(a, "3", [a, antes, tarde]).tipo, "ocupada");
  });

  test("arrastrar donde siguen sentados: no se puede", () => {
    const a = G("a", ["10"], 2), s = G("s", ["3"], 2, 20, { estado: "llegado" });
    const d = soltar(a, "3", [a, s]);
    assert.ok(d.tipo === "sentados" && d.con.id === "s");
    assert.equal(soltar(a, "3", [a, { ...s, terminada: true }]).tipo, "libre"); // ya se han ido
  });

  test("aviso cuando en la mesa de quien llega siguen otros", () => {
    const s = G("s", ["5"], 2, 19, { estado: "llegado", duracion: 125 }); // hasta las 21:05
    const e = G("e", ["5"], 2, 21);
    assert.equal(mesasPilladas([s, e], 20 * 60 + 20).length, 0); // falta más de media hora
    assert.deepEqual(mesasPilladas([s, e], 20 * 60 + 40).map((x) => [x.espera.id, x.sentados.id, x.mesa]), [["e", "s", "5"]]);
    assert.equal(mesasPilladas([{ ...s, terminada: true }, e], 20 * 60 + 40).length, 0);
    assert.equal(mesasPilladas([{ ...s, duracion: 100 }, e], 20 * 60 + 40).length, 0); // se van antes
  });

  test("tocar un hueco: cuarto de hora de antes; estirar: el más cercano", () => {
    assert.equal(alCuarto(21 * 60 + 14, "antes"), 21 * 60);
    assert.equal(alCuarto(21 * 60 + 8), 21 * 60 + 15);
    assert.equal(alCuarto(21 * 60 + 7), 21 * 60);
  });

  test("estirar a más mesas: solo las que se pueden juntar", () => {
    const de = (m: string) => orden.indexOf(m);
    const e = (fija: string, hasta: string) => estirarMesas(de(fija), de(hasta), orden, ops).join();
    assert.equal(e("4", "5"), "4,5");
    assert.equal(e("4", "4"), "4"); // y volver a una sola
    assert.equal(e("5", "3"), "3,4,5"); // hacia arriba
    assert.equal(e("4", "7A"), "4,5,6"); // la 7 no se junta con la 6
    assert.equal(e("7A", "7B"), "7A,7B");
    assert.equal(e("8", "9"), "8"); // la 27 y la 26 no se juntan
    assert.equal(e("13", "9"), "10,11,12,13");
  });

  test("con quién choca un hueco o una reserva estirada", () => {
    const m = G("m", ["5"], 2), dos = G("d", ["4", "5"], 4, 19, { duracion: 90 }), ido = G("i", ["5"], 2, 21, { estado: "llegado", terminada: true });
    const hay = (mesas: string[], inicio: number, duracion: number, menos?: string) => quienesHay({ mesas, inicio, duracion }, [m, dos, ido], menos).map((x) => x.id).join();
    assert.equal(hay(["4", "5"], 20 * 60, 90), "d,m");
    assert.equal(hay(["4", "5"], 20 * 60 + 30, 30), ""); // justo entre las dos
    assert.equal(hay(["4"], 21 * 60, 135), "");
    assert.equal(hay(["5"], 21 * 60, 200, "m"), ""); // ella misma no cuenta, ni los que se han ido
  });
}
