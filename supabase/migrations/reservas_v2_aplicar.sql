-- =====================================================================
-- RESERVAS v2 — "Modificar mi turno" + duración por turno
-- ---------------------------------------------------------------------
-- Se puede correr más de una vez sin problema.
-- Va todo en una sola transacción: o se aplica completo, o no se aplica nada.
-- NO borra ni modifica ningún turno existente.
--
-- Qué hace:
--   1. Agrega 3 columnas a la tabla bookings:
--        duration_minutes    duración del turno en minutos (vacío = la del servicio)
--        group_id            agrupa los turnos de una misma cita (reserva web de varios servicios)
--        modified_by_client  la clienta cambió o canceló la cita desde su link (false por defecto)
--   2. Un índice para buscar rápido los turnos de una cita (group_id).
--   3. Permite el estado 'cancelled':
--        - si la columna status tiene una restricción (CHECK) de valores, se quita;
--        - si status es un tipo enum, se le agrega el valor 'cancelled'.
--
-- Para deshacerlo: reservas_v2_deshacer.sql
-- =====================================================================

BEGIN;

-- 1. Columnas nuevas (las filas existentes quedan con duración vacía y modified_by_client = false)
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS duration_minutes integer;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS group_id text;
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS modified_by_client boolean NOT NULL DEFAULT false;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.bookings'::regclass AND conname = 'bookings_duration_minutes_check'
    ) THEN
        ALTER TABLE public.bookings
            ADD CONSTRAINT bookings_duration_minutes_check
            CHECK (duration_minutes IS NULL OR duration_minutes BETWEEN 1 AND 720);
    END IF;
END $$;

-- 2. Índice
CREATE INDEX IF NOT EXISTS bookings_group_id_idx ON public.bookings (group_id) WHERE group_id IS NOT NULL;

-- 3. Estado 'cancelled'
DO $$
DECLARE
    status_attnum smallint;
    status_type   oid;
    status_kind   "char";
    r             record;
BEGIN
    SELECT a.attnum, a.atttypid, t.typtype
      INTO status_attnum, status_type, status_kind
      FROM pg_attribute a
      JOIN pg_type t ON t.oid = a.atttypid
     WHERE a.attrelid = 'public.bookings'::regclass
       AND a.attname = 'status'
       AND NOT a.attisdropped;

    IF status_attnum IS NULL THEN
        RAISE EXCEPTION 'La tabla bookings no tiene columna status: no se aplicó nada.';
    END IF;

    -- a) Restricciones CHECK sobre status (por ejemplo status IN (''pending'', ''confirmed'', ...))
    FOR r IN
        SELECT c.conname, pg_get_constraintdef(c.oid) AS def
          FROM pg_constraint c
         WHERE c.conrelid = 'public.bookings'::regclass
           AND c.contype = 'c'
           AND status_attnum = ANY (c.conkey)
    LOOP
        RAISE NOTICE 'Se quita la restricción % (era: %)', r.conname, r.def;
        EXECUTE format('ALTER TABLE public.bookings DROP CONSTRAINT %I', r.conname);
    END LOOP;

    -- b) status como enum: se agrega el valor
    IF status_kind = 'e' THEN
        IF NOT EXISTS (SELECT 1 FROM pg_enum WHERE enumtypid = status_type AND enumlabel = 'cancelled') THEN
            RAISE NOTICE 'Se agrega el valor cancelled al enum %', status_type::regtype;
            EXECUTE format('ALTER TYPE %s ADD VALUE %L', status_type::regtype, 'cancelled');
        END IF;
    ELSIF status_kind = 'd' THEN
        RAISE EXCEPTION 'status usa un dominio (%): revisar a mano antes de aplicar. No se aplicó nada.', status_type::regtype;
    END IF;
END $$;

COMMIT;

-- Que la API de Supabase vea las columnas nuevas enseguida
NOTIFY pgrst, 'reload schema';

-- Verificación: tiene que dar columnas_nuevas = 3 y restricciones_de_status = 0.
-- turnos_totales tiene que ser el mismo número que antes de correr esto.
SELECT
    (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bookings'
        AND column_name IN ('duration_minutes', 'group_id', 'modified_by_client')) AS columnas_nuevas,
    (SELECT count(*) FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.conrelid = 'public.bookings'::regclass AND c.contype = 'c' AND a.attname = 'status') AS restricciones_de_status,
    (SELECT count(*) FROM public.bookings) AS turnos_totales;
