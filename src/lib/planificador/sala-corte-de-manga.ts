// Sala por defecto de Corte de Manga (dic 2026), tal como la describió el dueño.
// Es solo el punto de partida: en producción vivirá en la base de datos y se
// podrá editar desde Ajustes sin tocar código.
//
// Planta baja
//   Mesas 1–6: de 2, en fila, se juntan con la de al lado. Juntas admiten
//   cabeceras (k mesas => hasta 2k + 2 personas).
//   Mesa 7: la grande de 14. Puede ir entera o con dos grupos, uno en cada
//   extremo (hasta 5 por extremo).
// Planta arriba (solo cuando se abre)
//   Mesas 8 y 9: de 6, fijas, no se juntan.
//   Mesas 10–13: de 2, móviles, se juntan en cualquier combinación y admiten
//   cabeceras como las de abajo (k mesas => hasta 2k + 2; las 4 juntas = 10).
//
//   Mesa 7 ampliada: con mesitas auxiliares llega a 16–18 personas (grupos
//   de 15 o más). La fila 1–6 no se junta con la 7.
//
// Confirmado por el dueño el 19-dic-2026. Pendiente: si las mesitas
// auxiliares quitan sitio a alguna otra mesa.

import type { Combinacion, Sala, Unidad, Zona } from "./tipos";

export const ZONAS: Zona[] = [
  { id: "baja", nombre: "Planta baja", prioridad: 0 },
  { id: "arriba", nombre: "Planta arriba", prioridad: 1 },
];

const fila16 = ["m1", "m2", "m3", "m4", "m5", "m6"];
const moviles = ["m10", "m11", "m12", "m13"];

export const UNIDADES: Unidad[] = [
  ...fila16.map((id, i) => ({
    id,
    nombre: `Mesa ${i + 1}`,
    zona: "baja",
    capMin: 1,
    capMax: 2,
    orden: i + 1,
  })),
  { id: "m7a", nombre: "Mesa 7 · extremo A", zona: "baja", capMin: 1, capMax: 5, orden: 7, mesa: "m7" },
  { id: "m7b", nombre: "Mesa 7 · extremo B", zona: "baja", capMin: 1, capMax: 5, orden: 7.5, mesa: "m7" },
  { id: "m8", nombre: "Mesa 8", zona: "arriba", capMin: 1, capMax: 6, orden: 8 },
  { id: "m9", nombre: "Mesa 9", zona: "arriba", capMin: 1, capMax: 6, orden: 9 },
  ...moviles.map((id, i) => ({
    id,
    nombre: `Mesa ${10 + i}`,
    zona: "arriba",
    capMin: 1,
    capMax: 2,
    orden: 10 + i,
  })),
];

function num(id: string): string {
  return id.replace("m", "");
}

/** Tramos seguidos de la fila 1–6 (de 2 a 6 mesas). */
function combinacionesFila(): Combinacion[] {
  const out: Combinacion[] = [];
  for (let k = 2; k <= fila16.length; k++) {
    for (let i = 0; i + k <= fila16.length; i++) {
      const ids = fila16.slice(i, i + k);
      out.push({
        id: `c-${ids.map(num).join("-")}`,
        nombre: `Mesas ${num(ids[0])}–${num(ids[ids.length - 1])}`,
        zona: "baja",
        unidades: ids,
        // Más gente de la que cabe en k-1 mesas sin cabeceras.
        capMin: 2 * k - 1,
        // Con cabeceras.
        capMax: 2 * k + 2,
      });
    }
  }
  return out;
}

/** Cualquier subconjunto de 2 a 4 de las mesas móviles 10–13. */
function combinacionesMoviles(): Combinacion[] {
  const out: Combinacion[] = [];
  const n = moviles.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const ids = moviles.filter((_, i) => mask & (1 << i));
    const k = ids.length;
    if (k < 2) continue;
    out.push({
      id: `c-${ids.map(num).join("-")}`,
      nombre: `Mesas ${ids.map(num).join("+")}`,
      zona: "arriba",
      unidades: ids,
      capMin: 2 * k - 1,
      capMax: 2 * k + 2,
    });
  }
  return out;
}

export const COMBINACIONES: Combinacion[] = [
  ...combinacionesFila(),
  {
    id: "c-7",
    nombre: "Mesa 7 entera",
    zona: "baja",
    unidades: ["m7a", "m7b"],
    capMin: 6,
    capMax: 14,
  },
  {
    id: "c-7-aux",
    nombre: "Mesa 7 ampliada (con auxiliares)",
    zona: "baja",
    unidades: ["m7a", "m7b"],
    capMin: 15,
    capMax: 18,
  },
  ...combinacionesMoviles(),
];

export const SALA_CORTE_DE_MANGA: Sala = {
  zonas: ZONAS,
  unidades: UNIDADES,
  combinaciones: COMBINACIONES,
};
