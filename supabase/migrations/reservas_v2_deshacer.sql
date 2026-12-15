-- =====================================================================
-- RESERVAS v2 — DESHACER (vuelve la tabla bookings a como estaba)
-- ---------------------------------------------------------------------
-- Se puede correr más de una vez sin problema. Va todo en una sola transacción.
-- NO borra ningún turno.
--
-- Antes de correrlo, ten en cuenta que se pierde:
--   - las duraciones cargadas a mano en los turnos (vuelven a usar la del servicio);
--   - la marca "Modificado por la clienta";
--   - el agrupamiento de las citas de varios servicios (la app las vuelve a agrupar por
--     teléfono + día + momento de creación; los servicios que la clienta añadió después
--     quedan como turnos sueltos, pero siguen ocupando su horario).
--
-- Lo que NO se deshace (a propósito):
--   - Los turnos cancelados siguen con estado 'cancelled'. La app los sigue tratando como
--     horario libre, igual que antes.
--   - No se vuelve a poner la restricción de valores de status (la app nunca envía valores raros).
--
-- Para volver a activarlo: correr de nuevo reservas_v2_aplicar.sql
-- =====================================================================

BEGIN;

DROP INDEX IF EXISTS public.bookings_group_id_idx;
ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS bookings_duration_minutes_check;
ALTER TABLE public.bookings DROP COLUMN IF EXISTS modified_by_client;
ALTER TABLE public.bookings DROP COLUMN IF EXISTS group_id;
ALTER TABLE public.bookings DROP COLUMN IF EXISTS duration_minutes;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- Verificación: columnas_nuevas tiene que dar 0. turnos_totales, el mismo número que antes.
SELECT
    (SELECT count(*) FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'bookings'
        AND column_name IN ('duration_minutes', 'group_id', 'modified_by_client')) AS columnas_nuevas,
    (SELECT count(*) FROM public.bookings) AS turnos_totales,
    (SELECT count(*) FROM public.bookings WHERE status::text = 'cancelled') AS turnos_cancelados;
