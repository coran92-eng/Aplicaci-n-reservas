-- Motor de reservas (dic 2026): duración por reserva, mesas fijadas a mano en el planning
-- y reservas que no entran por la app (TheFork, teléfono…), para que el motor cuente con ellas.
-- Se puede aplicar con la app en marcha: el código funciona antes y después de aplicarla.

ALTER TABLE reservas ADD COLUMN IF NOT EXISTS duracion_min INT
  CHECK (duracion_min IS NULL OR duracion_min BETWEEN 15 AND 600);
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS mesas_fijadas TEXT[];

CREATE TABLE IF NOT EXISTS reservas_externas (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fuente        TEXT NOT NULL DEFAULT 'thefork' CHECK (fuente IN ('thefork', 'telefono', 'otra')),
  -- Identificador en TheFork (para no duplicar al importar sus avisos)
  externo_id    TEXT,
  fecha         DATE NOT NULL,
  hora          TIME NOT NULL,
  personas      INT  NOT NULL CHECK (personas BETWEEN 1 AND 60),
  nombre        TEXT NOT NULL DEFAULT '',
  telefono      TEXT,
  estado        TEXT NOT NULL DEFAULT 'confirmada'
                CHECK (estado IN ('confirmada', 'cancelada', 'llegado', 'no_show')),
  notas         TEXT,
  duracion_min  INT CHECK (duracion_min IS NULL OR duracion_min BETWEEN 15 AND 600),
  mesas_fijadas TEXT[],
  datos         JSONB,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_reservas_externas_fuente_id
  ON reservas_externas (fuente, externo_id) WHERE externo_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reservas_externas_fecha ON reservas_externas (fecha);

-- Solo el servidor (service role) la lee y la escribe: tiene nombres y teléfonos.
ALTER TABLE reservas_externas ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "service_role_all_reservas_externas" ON reservas_externas;
CREATE POLICY "service_role_all_reservas_externas" ON reservas_externas
  FOR ALL USING (auth.role() = 'service_role');

-- Duraciones por defecto (minutos), editables en Ajustes; interruptor del bloqueo de la reserva
-- online; y días con la planta de arriba abierta (la abre Coran desde el planning).
INSERT INTO configuracion (clave, valor) VALUES
  ('duracion_desayuno_min', '60'::jsonb),
  ('duracion_comida_min',   '90'::jsonb),
  ('duracion_tarde_min',    '90'::jsonb),
  ('duracion_cena_min',     '135'::jsonb),
  ('duracion_noche_min',    '90'::jsonb),
  ('motor_bloqueo_activo',  'true'::jsonb),
  ('planta_arriba_fechas',  '[]'::jsonb)
ON CONFLICT (clave) DO NOTHING;
