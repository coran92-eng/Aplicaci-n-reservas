-- Ajustes privados (dic 2026): lo que no puede leer nadie desde fuera, como el PIN de los camareros.
-- La tabla «configuracion» se puede leer con la clave pública de la web (la usa la página de reservas),
-- así que los secretos van aquí. Sin políticas: solo el servidor (service_role) la lee y la escribe.

CREATE TABLE IF NOT EXISTS ajustes_privados (
  clave      TEXT PRIMARY KEY,
  valor      JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE ajustes_privados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ajustes_privados FROM anon, authenticated;
