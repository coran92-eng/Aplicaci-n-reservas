-- Correo de opinión después de la visita (src/app/api/cron/resenas) y escaneos de los QR de las mesas.
-- Las tres tablas son solo del servidor: RLS activado y sin políticas (solo entra la service role).
-- Mientras no exista esta migración, el cron no envía nada y el panel no muestra el contador.
-- El envío automático se enciende y se apaga en el panel (Registro → Opiniones): configuracion.resenas_email_activo.

-- Un envío por reserva. El token va en los enlaces del correo: cuenta el clic del botón y sirve para la baja.
CREATE TABLE IF NOT EXISTS resena_envios (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reserva_id  uuid NOT NULL UNIQUE REFERENCES reservas(id) ON DELETE CASCADE,
  email       text NOT NULL CHECK (email = lower(btrim(email))),
  idioma      text NOT NULL CHECK (idioma IN ('es', 'ca', 'en')),
  servicio    text NOT NULL CHECK (servicio IN ('desayuno', 'comida', 'tarde', 'cena', 'noche')),
  destino     text NOT NULL CHECK (destino IN ('google', 'tripadvisor')),
  token       text NOT NULL UNIQUE CHECK (token ~ '^[A-Za-z0-9_-]{16,64}$'),
  enviado_at  timestamptz NOT NULL DEFAULT now(),
  clic_at     timestamptz
);
-- El límite de «uno cada seis meses» busca por email y fecha
CREATE INDEX IF NOT EXISTS idx_resena_envios_email ON resena_envios (email, enviado_at DESC);
CREATE INDEX IF NOT EXISTS idx_resena_envios_enviado ON resena_envios (enviado_at DESC);

-- Quien se da de baja no vuelve a recibir el correo de opinión (los de su reserva, sí).
CREATE TABLE IF NOT EXISTS email_bajas (
  email       text PRIMARY KEY CHECK (email = lower(btrim(email))),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Cada vez que alguien abre un QR o el enlace del grupo (/api/o/<origen>). Sin datos personales.
CREATE TABLE IF NOT EXISTS opinion_clics (
  id          bigserial PRIMARY KEY,
  origen      text NOT NULL CHECK (origen ~ '^[a-z0-9-]{2,32}$'),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_opinion_clics_created ON opinion_clics (created_at DESC);

ALTER TABLE resena_envios ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_bajas   ENABLE ROW LEVEL SECURITY;
ALTER TABLE opinion_clics ENABLE ROW LEVEL SECURITY;

-- Interruptor del correo automático (panel → Registro → Opiniones). Empieza apagado.
INSERT INTO configuracion (clave, valor) VALUES ('resenas_email_activo', 'false'::jsonb)
ON CONFLICT (clave) DO NOTHING;
