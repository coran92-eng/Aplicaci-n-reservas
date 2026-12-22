-- Inserción segura (dic 2026): las reservas de la web las guarda solo el servidor.
-- Antes, con la clave pública de la web se podían insertar reservas directamente en la base de datos,
-- sin límites ni comprobación de mesa, y rellenar campos internos (señal pagada, mesas, notas).
--
-- IMPORTANTE: aplicar DESPUÉS de publicar la versión de la app que inserta desde el servidor
-- (rama sala-fiable). Con la versión anterior publicada, la web dejaría de aceptar reservas.

DROP POLICY IF EXISTS "anon_insert_reservas" ON reservas;
REVOKE INSERT, UPDATE, DELETE ON reservas FROM anon, authenticated;

-- Funciones públicas que ya no usa nadie (todas sus versiones). La de cancelar con token uuid se queda:
-- es la que usa el enlace del email.
DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN
    SELECT p.oid::regprocedure FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND (p.proname = 'crear_reserva_pub'
           OR (p.proname = 'cancelar_reserva' AND p.proargtypes[0] = 'text'::regtype))
  LOOP
    EXECUTE format('DROP FUNCTION %s', f);
  END LOOP;
END $$;
