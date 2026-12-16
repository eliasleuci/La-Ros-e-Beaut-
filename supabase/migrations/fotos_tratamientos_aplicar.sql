-- =====================================================================
-- FOTOS DE LOS TRATAMIENTOS (se cargan desde el panel, en cada servicio)
-- ---------------------------------------------------------------------
-- Se puede correr más de una vez sin problema.
-- Va todo en una sola transacción: o se aplica completo, o no se aplica nada.
-- NO toca los servicios ni los turnos: las fotos van en una tabla aparte.
--
-- Qué hace:
--   1. Crea la tabla service_images: qué foto corresponde a cada servicio.
--   2. Crea el espacio "tratamientos" en Storage, donde se guardan los archivos
--      (público para verlos, solo JPG, máximo 2 MB por foto; el panel las achica antes de subir).
--   3. Da permiso para verlas, subirlas y borrarlas desde la web.
--      El panel usa la clave pública, como en la galería: es el mismo nivel de
--      protección que tiene hoy el resto de la base.
--
-- Para deshacerlo: ver el final del archivo.
-- =====================================================================

BEGIN;

-- 1. Tabla: una fila por servicio con foto
CREATE TABLE IF NOT EXISTS public.service_images (
    service_id text PRIMARY KEY,
    image_path text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.service_images ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS service_images_todo ON public.service_images;
CREATE POLICY service_images_todo ON public.service_images
    FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_images TO anon, authenticated;

-- 2. Espacio de archivos
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('tratamientos', 'tratamientos', true, 2097152, ARRAY['image/jpeg'])
ON CONFLICT (id) DO UPDATE
    SET public = EXCLUDED.public,
        file_size_limit = EXCLUDED.file_size_limit,
        allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 3. Permisos, solo dentro de ese espacio
DROP POLICY IF EXISTS tratamientos_ver ON storage.objects;
DROP POLICY IF EXISTS tratamientos_subir ON storage.objects;
DROP POLICY IF EXISTS tratamientos_borrar ON storage.objects;
CREATE POLICY tratamientos_ver ON storage.objects
    FOR SELECT TO anon, authenticated USING (bucket_id = 'tratamientos');
CREATE POLICY tratamientos_subir ON storage.objects
    FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'tratamientos');
CREATE POLICY tratamientos_borrar ON storage.objects
    FOR DELETE TO anon, authenticated USING (bucket_id = 'tratamientos');

COMMIT;

-- Que la API de Supabase vea la tabla nueva enseguida
NOTIFY pgrst, 'reload schema';

-- Verificación: tiene que dar tabla = 1, espacio = 1 y permisos = 4.
SELECT
    (SELECT count(*) FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'service_images') AS tabla,
    (SELECT count(*) FROM storage.buckets WHERE id = 'tratamientos' AND public) AS espacio,
    (SELECT count(*) FROM pg_policies
      WHERE policyname IN ('service_images_todo', 'tratamientos_ver', 'tratamientos_subir', 'tratamientos_borrar')) AS permisos;

-- ---------------------------------------------------------------------
-- PARA DESHACERLO (la web vuelve sola a las tarjetas sin foto). Correr solo estas líneas, sin los "--":
--
-- BEGIN;
-- DROP POLICY IF EXISTS tratamientos_ver ON storage.objects;
-- DROP POLICY IF EXISTS tratamientos_subir ON storage.objects;
-- DROP POLICY IF EXISTS tratamientos_borrar ON storage.objects;
-- DROP TABLE IF EXISTS public.service_images;
-- COMMIT;
-- NOTIFY pgrst, 'reload schema';
--
-- Los archivos quedan en Storage > tratamientos; se borran a mano desde ahí.
-- ---------------------------------------------------------------------
