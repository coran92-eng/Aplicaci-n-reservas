import { describe, expect, it } from "vitest";
import { avisoCierre, cierreDe, franjasReservables } from "./horario";
import { horaLocal } from "./motor";

// Semana del 14 al 20 de diciembre de 2026
const LUNES = "2026-12-14";
const JUEVES = "2026-12-17";
const VIERNES = "2026-12-18";
const DOMINGO = "2026-12-20";

describe("horario por día de la semana", () => {
  it("cierra a la hora real de cada día", () => {
    expect(horaLocal(cierreDe(LUNES))).toBe("23:00");
    expect(horaLocal(cierreDe(JUEVES))).toBe("00:00");
    expect(horaLocal(cierreDe(VIERNES))).toBe("01:30");
    expect(horaLocal(cierreDe(DOMINGO))).toBe("00:00");
    // El cierre de las 01:30 del viernes es ya sábado de madrugada
    expect(new Date(cierreDe(VIERNES) * 60000).toISOString()).toBe("2026-12-19T00:30:00.000Z");
  });

  it("última reserva online, 1 hora antes del cierre", () => {
    expect(franjasReservables(LUNES).at(-1)).toBe("22:00");
    expect(franjasReservables(JUEVES).at(-1)).toBe("23:00");
    expect(franjasReservables(VIERNES).at(-1)).toBe("00:30");
    expect(franjasReservables(DOMINGO).at(-1)).toBe("23:00");
    expect(franjasReservables(LUNES)[0]).toBe("08:30");
  });

  it("un lunes ya no se ofrecen las 22:15 ni las 00:30", () => {
    const lunes = franjasReservables(LUNES);
    expect(lunes).not.toContain("22:15");
    expect(lunes).not.toContain("00:30");
    // y el viernes sí se ofrecen la 01:00 y la 01:15? No: la última es 00:30
    expect(franjasReservables(VIERNES)).toContain("00:30");
    expect(franjasReservables(VIERNES)).not.toContain("00:45");
  });
});

describe("aviso de cierre", () => {
  it("cena a las 21:00 un lunes: no le da tiempo a 2h15, se le avisa", () => {
    expect(avisoCierre(LUNES, "21:00")).toEqual({ cierra: "23:00", minutosHastaCierre: 120 });
  });

  it("última reserva del lunes (22:00): 1 hora hasta el cierre", () => {
    expect(avisoCierre(LUNES, "22:00")).toEqual({ cierra: "23:00", minutosHastaCierre: 60 });
  });

  it("cena a las 20:30 un lunes: le da tiempo, sin aviso", () => {
    expect(avisoCierre(LUNES, "20:30")).toBeNull();
  });

  it("viernes a las 00:30: cierra a la 01:30", () => {
    expect(avisoCierre(VIERNES, "00:30")).toEqual({ cierra: "01:30", minutosHastaCierre: 60 });
  });

  it("viernes a las 22:00: sin aviso", () => {
    expect(avisoCierre(VIERNES, "22:00")).toBeNull();
  });
});
