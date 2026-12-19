// Tipos del planificador de mesas.
// El motor trabaja con minutos absolutos (minutos desde 1970 en UTC) para que
// las reservas pasada la medianoche y los cambios de hora no den sorpresas.

export type ServicioId = "desayuno" | "comida" | "cena";

export interface ServicioCfg {
  id: ServicioId;
  /** Hora de inicio del servicio, "HH:MM" en hora de Barcelona. */
  desde: string;
  /** Duración por defecto de una reserva que empieza en este servicio. */
  duracionMin: number;
}

/** Una mesa física (o un extremo de la mesa grande) que se puede ocupar. */
export interface Unidad {
  id: string;
  nombre: string;
  zona: string;
  capMin: number;
  capMax: number;
  /** Orden para pintar filas y desempatar sugerencias. */
  orden: number;
  /**
   * Mesa física a la que pertenece (p. ej. los dos extremos de la mesa 7 son la
   * misma mesa). Si falta, la unidad es una mesa por sí sola.
   */
  mesa?: string;
}

/** Una forma válida de juntar varias unidades. */
export interface Combinacion {
  id: string;
  nombre: string;
  zona: string;
  unidades: string[];
  capMin: number;
  capMax: number;
}

export interface Zona {
  id: string;
  nombre: string;
  /** 0 = se ofrece primero. */
  prioridad: number;
}

/** Una reserva (o walk-in) que ya ocupa unidades durante un intervalo. */
export interface Ocupacion {
  reservaId: string;
  unidades: string[];
  /** Minutos absolutos, intervalo semiabierto [inicio, fin). */
  inicio: number;
  fin: number;
}

/** Una mesa sola o una combinación: lo que se le puede dar a un grupo. */
export interface Opcion {
  id: string;
  nombre: string;
  zona: string;
  unidades: string[];
  capMin: number;
  capMax: number;
  esCombinacion: boolean;
}

export interface Sala {
  zonas: Zona[];
  unidades: Unidad[];
  combinaciones: Combinacion[];
}

export interface Sugerencia {
  opcion: Opcion;
  puntuacion: number;
  motivos: string[];
}

export interface Hueco {
  /** Minuto absoluto de inicio de la franja. */
  inicio: number;
  /** Grupo más grande que aún cabe empezando aquí con la duración por defecto. */
  maxGrupo: number;
  /** Unidades libres en ese momento exacto. */
  unidadesLibres: string[];
}
