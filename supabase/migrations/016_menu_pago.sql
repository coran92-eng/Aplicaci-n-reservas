-- Menú y pago por reserva (dic 2026): qué menú tiene cada reserva y si ha pagado la señal,
-- para verlo en el planning. Y WhatsApp como canal de las reservas que no entran por la web.
-- Se puede aplicar con la app en marcha: el código funciona antes y después de aplicarla.

ALTER TABLE reservas ADD COLUMN IF NOT EXISTS menu TEXT;
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS pago TEXT
  CHECK (pago IS NULL OR pago IN ('sin_senal', 'pendiente', 'pagado'));
ALTER TABLE reservas ADD COLUMN IF NOT EXISTS senal_eur NUMERIC(8,2)
  CHECK (senal_eur IS NULL OR senal_eur >= 0);

ALTER TABLE reservas_externas ADD COLUMN IF NOT EXISTS menu TEXT;
ALTER TABLE reservas_externas ADD COLUMN IF NOT EXISTS pago TEXT
  CHECK (pago IS NULL OR pago IN ('sin_senal', 'pendiente', 'pagado'));
ALTER TABLE reservas_externas ADD COLUMN IF NOT EXISTS senal_eur NUMERIC(8,2)
  CHECK (senal_eur IS NULL OR senal_eur >= 0);

ALTER TABLE reservas_externas DROP CONSTRAINT IF EXISTS reservas_externas_fuente_check;
ALTER TABLE reservas_externas ADD CONSTRAINT reservas_externas_fuente_check
  CHECK (fuente IN ('thefork', 'telefono', 'whatsapp', 'otra'));
