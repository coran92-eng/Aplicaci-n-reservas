-- Sala fiable (dic 2026): cuándo se fue cada grupo, la mesa prevista de cada reserva, y el horario
-- de cierre por día.
--
-- ORDEN: publicar la rama sala-fiable → esta (018) → 019, con el bar cerrado. La app nueva funciona
-- antes y después de esta migración. Con la app ANTERIOR en marcha, un «Se han ido» tocado después de
-- aplicarla no apuntaría la hora de salida, y la mesa saldría ocupada al publicar.

-- «Se han ido»: hasta que se toca, la mesa sigue ocupada aunque el grupo se pase de su tiempo.
-- Hasta ahora ese botón solo acortaba la duración: las que ya la tienen puesta están terminadas.
-- Eso se apunta una sola vez, al crear la columna (se puede ejecutar el archivo otra vez sin riesgo).
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['reservas', 'reservas_externas'] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = t AND column_name = 'salida_at'
    ) THEN
      EXECUTE format('ALTER TABLE %I ADD COLUMN salida_at TIMESTAMPTZ', t);
      EXECUTE format('UPDATE %I SET salida_at = now() WHERE estado = ''llegado'' AND duracion_min IS NOT NULL', t);
    END IF;
  END LOOP;
END $$;

-- Mesa que el motor le da a cada reserva: la conserva para que la distribución no se baraje.
ALTER TABLE reservas          ADD COLUMN IF NOT EXISTS mesas_previstas TEXT[];
ALTER TABLE reservas_externas ADD COLUMN IF NOT EXISTS mesas_previstas TEXT[];

-- El historial de cambios no guarda una copia cada vez que el motor recoloca una mesa.
CREATE OR REPLACE FUNCTION _log_reserva_update()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(OLD) - 'mesas_previstas' - 'updated_at') = (to_jsonb(NEW) - 'mesas_previstas' - 'updated_at') THEN
    RETURN NEW;
  END IF;
  INSERT INTO audit_log(tabla, registro_id, accion, antes, despues)
  VALUES ('reservas', NEW.id, 'UPDATE', to_jsonb(OLD), to_jsonb(NEW));
  RETURN NEW;
END;
$$;

-- Hora de cierre por día de la semana (0 = domingo … 6 = sábado); la última reserva online es una
-- hora antes. Y desde cuántas personas un grupo va primero a la mesa 7 entera.
INSERT INTO configuracion (clave, valor) VALUES
  ('cierres_semana', '{"0":"00:00","1":"23:00","2":"23:00","3":"23:00","4":"00:00","5":"01:30","6":"01:30"}'::jsonb),
  ('mesa7_desde',    '7'::jsonb)
ON CONFLICT (clave) DO NOTHING;
