import { describe, expect, it } from "vitest";
import {
  cabe,
  conflictos,
  dondeSentar,
  duracionPorDefecto,
  horaLocal,
  huecos,
  intervaloReserva,
  minutosAbsolutos,
  opciones,
  servicioDeHora,
  sugerir,
} from "./motor";
import { SALA_CORTE_DE_MANGA as SALA } from "./sala-corte-de-manga";
import type { Ocupacion } from "./tipos";

const VIERNES = "2026-12-18";
const t = (hora: string, fecha = VIERNES) => minutosAbsolutos(fecha, hora);
const iso = (min: number) => new Date(min * 60000).toISOString();
const SOLO_BAJA = ["baja"];
const AMBAS = ["baja", "arriba"];

function ocupa(id: string, unidades: string[], hora: string, dur = 135, fecha = VIERNES): Ocupacion {
  const inicio = t(hora, fecha);
  return { reservaId: id, unidades, inicio, fin: inicio + dur };
}

describe("servicios y duraciones", () => {
  it("asigna cada hora a su servicio", () => {
    expect(servicioDeHora("08:30").id).toBe("desayuno");
    expect(servicioDeHora("11:59").id).toBe("desayuno");
    expect(servicioDeHora("12:00").id).toBe("comida");
    expect(servicioDeHora("18:59").id).toBe("comida");
    expect(servicioDeHora("19:00").id).toBe("cena");
    expect(servicioDeHora("00:30").id).toBe("cena");
  });

  it("usa 1h, 1h30 y 2h15 por defecto", () => {
    expect(duracionPorDefecto("09:00")).toBe(60);
    expect(duracionPorDefecto("14:00")).toBe(90);
    expect(duracionPorDefecto("21:30")).toBe(135);
  });

  it("respeta la duración propia de la reserva y el 'ya se han ido'", () => {
    const base = intervaloReserva({ fecha: VIERNES, hora: "21:00" });
    expect(base.fin - base.inicio).toBe(135);
    const larga = intervaloReserva({ fecha: VIERNES, hora: "21:00", duracionMin: 180 });
    expect(larga.fin - larga.inicio).toBe(180);
    const seFueron = intervaloReserva({ fecha: VIERNES, hora: "21:00", finReal: base.inicio + 70 });
    expect(seFueron.fin - seFueron.inicio).toBe(70);
  });
});

describe("hora de Barcelona y madrugada", () => {
  it("las 00:30 del viernes son la madrugada del viernes al sábado", () => {
    expect(iso(t("00:30"))).toBe("2026-12-18T23:30:00.000Z");
    expect(horaLocal(t("00:30"))).toBe("00:30");
  });

  it("aguanta los cambios de hora", () => {
    // Noche del sábado 24-oct-2026 (aún verano, UTC+2)
    expect(iso(t("00:30", "2026-10-24"))).toBe("2026-10-24T22:30:00.000Z");
    // Noche del sábado 27-mar-2027 (aún invierno, UTC+1)
    expect(iso(t("00:30", "2027-03-27"))).toBe("2027-03-27T23:30:00.000Z");
    expect(iso(t("21:00", "2027-03-28"))).toBe("2027-03-28T19:00:00.000Z");
  });

  it("una cena a las 23:00 choca con otra a las 00:30 en la misma mesa", () => {
    const a = ocupa("a", ["m1"], "23:00");
    const b = ocupa("b", ["m1"], "00:30");
    expect(conflictos([a, b])).toEqual([{ a: "a", b: "b", unidad: "m1" }]);
  });
});

describe("sala de Corte de Manga", () => {
  const porId = new Map(opciones(SALA).map((o) => [o.id, o]));

  it("tiene las mesas y combinaciones descritas", () => {
    expect(SALA.unidades).toHaveLength(14); // 1–6, 7A, 7B, 8, 9, 10–13
    expect(porId.get("c-1-2")).toMatchObject({ capMin: 3, capMax: 6 });
    expect(porId.get("c-1-2-3-4-5-6")).toMatchObject({ capMin: 11, capMax: 14 });
    expect(porId.get("c-7")).toMatchObject({ capMin: 6, capMax: 14, unidades: ["m7a", "m7b"] });
    expect(porId.get("c-10-11-12-13")).toMatchObject({ capMin: 7, capMax: 10 }); // con cabeceras
    // Las de abajo solo se juntan con la de al lado
    expect(porId.has("c-1-3")).toBe(false);
    // Las móviles de arriba, en cualquier combinación
    expect(porId.has("c-10-12")).toBe(true);
    // La 8 y la 9 no se juntan
    expect([...porId.values()].some((o) => o.unidades.includes("m8") && o.unidades.length > 1)).toBe(false);
  });

  it("si arriba está cerrado, no ofrece nada de arriba", () => {
    expect(opciones(SALA, SOLO_BAJA).every((o) => o.zona === "baja")).toBe(true);
  });
});

describe("sugerencias", () => {
  const inicio = t("21:00");
  const fin = inicio + 135;
  const mejor = (personas: number, ocupaciones: Ocupacion[] = [], zonas = SOLO_BAJA) =>
    sugerir({ sala: SALA, ocupaciones, personas, inicio, fin, zonasAbiertas: zonas })[0]?.opcion.id;

  it("una pareja va a una mesa de la punta, no del medio de la fila", () => {
    expect(["m1", "m6"]).toContain(mejor(2));
  });

  it("4 o 5 personas: un extremo de la mesa 7", () => {
    expect(mejor(5)).toBe("m7a");
    expect(mejor(4)).toBe("m7a");
  });

  it("6 personas solo abajo: junta dos mesas de la punta", () => {
    expect(mejor(6)).toBe("c-1-2");
  });

  it("6 personas con arriba abierto: una mesa de 6", () => {
    expect(mejor(6, [], AMBAS)).toBe("m8");
  });

  it("12 personas: la mesa 7 entera", () => {
    expect(mejor(12)).toBe("c-7");
  });

  it("si un extremo de la 7 está ocupado, 12 personas van a la fila (5 mesas con cabeceras) y dejan la 6 libre", () => {
    expect(mejor(12, [ocupa("x", ["m7a"], "20:30")])).toBe("c-1-2-3-4-5");
  });

  it("más de 18 personas no caben en ninguna opción: se asigna a mano", () => {
    expect(mejor(19)).toBeUndefined();
  });

  it("una mesa queda libre justo cuando termina la anterior", () => {
    const antes = ocupa("x", ["m7a"], "18:45"); // 18:45 + 2h15 = 21:00
    expect(mejor(5, [antes])).toBe("m7a");
  });

  it("al recolocar una reserva no choca consigo misma", () => {
    const propia = ocupa("r1", ["m7a"], "21:00");
    const s = sugerir({ sala: SALA, ocupaciones: [propia], personas: 5, inicio, fin, zonasAbiertas: SOLO_BAJA, excluirReservaId: "r1" });
    expect(s[0].opcion.id).toBe("m7a");
  });

  it("explica por qué", () => {
    const s = sugerir({ sala: SALA, ocupaciones: [], personas: 4, inicio, fin, zonasAbiertas: SOLO_BAJA });
    expect(s[0].motivos.join(" · ")).toMatch(/Sobran 1 sitio/);
  });
});

describe("huecos por franja", () => {
  it("dice qué grupo cabe en cada momento", () => {
    // Todo abajo ocupado de 21:00 a 23:15 salvo la mesa 6
    const ocup = [
      ocupa("a", ["m1", "m2", "m3", "m4", "m5"], "21:00"),
      ocupa("b", ["m7a", "m7b"], "21:00"),
    ];
    const h = huecos({ sala: SALA, ocupaciones: ocup, desde: t("20:00"), hasta: t("23:30"), zonasAbiertas: SOLO_BAJA });
    const a = (hora: string) => h.find((x) => horaLocal(x.inicio) === hora)!;
    expect(a("20:00").maxGrupo).toBe(2); // a las 20:00 cabría más, pero se cruzaría con las 21:00
    expect(a("21:30").maxGrupo).toBe(2);
    expect(a("21:30").unidadesLibres).toEqual(["m6"]);
    expect(a("23:15").maxGrupo).toBe(18); // la 7 ampliada con auxiliares

    const conArriba = huecos({ sala: SALA, ocupaciones: ocup, desde: t("21:30"), hasta: t("21:45"), zonasAbiertas: AMBAS });
    expect(conArriba[0].maxGrupo).toBe(10);
  });

  it("'¿cabe un grupo de 6 a las 21:30?'", () => {
    const ocup = [ocupa("a", ["m7a", "m7b"], "21:00")];
    expect(cabe({ sala: SALA, ocupaciones: ocup, personas: 6, inicio: t("21:30"), zonasAbiertas: SOLO_BAJA })?.opcion.id).toBe("c-1-2");
    expect(cabe({ sala: SALA, ocupaciones: ocup, personas: 15, inicio: t("21:30"), zonasAbiertas: SOLO_BAJA })).toBeNull();
  });
});

describe("¿dónde los siento? (camareros)", () => {
  it("una pareja que entra ahora: mesa de la punta y hasta cuándo está libre", () => {
    const ocup = [ocupa("r", ["m1"], "23:00")];
    const r = dondeSentar({ sala: SALA, ocupaciones: ocup, personas: 2, inicio: t("20:00"), zonasAbiertas: SOLO_BAJA });
    // 20:00 + 2h15 = 22:15: la mesa 1 vale, y avisa de que a las 23:00 llega otra reserva
    expect(r.completos[0].opcion.id).toBe("m1");
    expect(r.completos[0].completo).toBe(true);
    expect(horaLocal(r.completos[0].libreHasta)).toBe("23:00");
    expect(r.completos[0].motivos).toContain("Libre hasta las 23:00");
    // Si se quedan más (cena larga de 3h30), la mesa 1 ya no sirve entera: va a la 2,
    // pegada a la que estará ocupada, y deja la fila 3–6 libre para juntar
    const larga = dondeSentar({ sala: SALA, ocupaciones: ocup, personas: 2, inicio: t("20:00"), duracionMin: 210, zonasAbiertas: SOLO_BAJA });
    expect(larga.completos[0].opcion.id).toBe("m2");
  });

  it("6 personas a las 20:15 con todo lleno: ofrece la mesa 7 hasta las 21:00", () => {
    const ocup = [
      ocupa("fila", ["m1", "m2", "m3", "m4", "m5", "m6"], "19:30"),
      ocupa("grupo", ["m7a", "m7b"], "21:00"),
    ];
    const r = dondeSentar({ sala: SALA, ocupaciones: ocup, personas: 6, inicio: t("20:15"), zonasAbiertas: SOLO_BAJA });
    expect(r.completos).toHaveLength(0);
    expect(r.cortos[0].opcion.id).toBe("c-7");
    expect(horaLocal(r.cortos[0].libreHasta)).toBe("21:00");
    expect(r.cortos[0].motivos[0]).toMatch(/Solo hasta las 21:00 \(45 min\)/);
  });

  it("con arriba abierto, el mismo grupo tiene sitio completo en la mesa 8", () => {
    const ocup = [
      ocupa("fila", ["m1", "m2", "m3", "m4", "m5", "m6"], "19:30"),
      ocupa("grupo", ["m7a", "m7b"], "21:00"),
    ];
    const r = dondeSentar({ sala: SALA, ocupaciones: ocup, personas: 6, inicio: t("20:15"), zonasAbiertas: AMBAS });
    expect(r.completos[0].opcion.id).toBe("m8");
  });

  it("no ofrece huecos de menos de 45 minutos", () => {
    const ocup = [ocupa("grupo", ["m7a", "m7b"], "20:45")];
    const r = dondeSentar({
      sala: SALA,
      ocupaciones: [...ocup, ocupa("fila", ["m1", "m2", "m3", "m4", "m5", "m6"], "19:30")],
      personas: 6,
      inicio: t("20:15"),
      zonasAbiertas: SOLO_BAJA,
    });
    expect(r.cortos).toHaveLength(0);
  });
});

describe("«si abrís arriba…»", () => {
  const llena = [
    ocupa("fila", ["m1", "m2", "m3", "m4", "m5", "m6"], "19:30"),
    ocupa("grupo", ["m7a", "m7b"], "21:00"),
  ];

  it("con arriba cerrado y abajo sin sitio, avisa de que cabrían en la mesa 8", () => {
    const r = dondeSentar({ sala: SALA, ocupaciones: llena, personas: 6, inicio: t("20:15"), zonasAbiertas: SOLO_BAJA });
    expect(r.siAbres?.opcion.id).toBe("m8");
    expect(r.siAbres?.motivos[0]).toBe("Si abrís planta arriba: Mesa 8");
  });

  it("si abajo hay buen sitio, no molesta con arriba", () => {
    const r = dondeSentar({ sala: SALA, ocupaciones: [], personas: 2, inicio: t("20:00"), zonasAbiertas: SOLO_BAJA });
    expect(r.siAbres).toBeNull();
  });

  it("con arriba abierto no hay aviso", () => {
    const r = dondeSentar({ sala: SALA, ocupaciones: llena, personas: 6, inicio: t("20:15"), zonasAbiertas: AMBAS });
    expect(r.siAbres).toBeNull();
  });

  it("10 personas arriba: las cuatro mesas móviles con cabeceras", () => {
    const r = dondeSentar({ sala: SALA, ocupaciones: llena, personas: 10, inicio: t("21:30"), zonasAbiertas: AMBAS });
    expect(r.completos[0].opcion.id).toBe("c-10-11-12-13");
  });
});

describe("mesa 7 ampliada", () => {
  it("16 o 18 personas: la 7 con mesitas auxiliares", () => {
    const s = (p: number) =>
      sugerir({ sala: SALA, ocupaciones: [], personas: p, inicio: t("21:00"), fin: t("21:00") + 135, zonasAbiertas: SOLO_BAJA })[0]?.opcion.id;
    expect(s(16)).toBe("c-7-aux");
    expect(s(18)).toBe("c-7-aux");
    expect(s(14)).toBe("c-7");
    expect(s(19)).toBeUndefined();
  });
});
