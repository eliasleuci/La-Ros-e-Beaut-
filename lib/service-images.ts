/**
 * Fotos de los tratamientos. Los archivos van a Storage y la tabla service_images dice cuál es la de
 * cada servicio. Está separada de `services` a propósito: editar u ordenar servicios reescribe esa tabla
 * completa, y así nunca puede perder una foto.
 */
import type { SupabaseClient } from '@supabase/supabase-js';

const TABLE = 'service_images';
const BUCKET = 'tratamientos';

/** id del servicio → ruta del archivo en Storage */
export type ServiceImages = Record<string, string>;

export type ServiceImageResult = { ok: true; path: string | null } | { ok: false; message: string };

/** null si la base todavía no tiene las fotos activadas (o no se pudieron leer): la web sigue sin fotos. */
export async function fetchServiceImages(db: SupabaseClient): Promise<ServiceImages | null> {
    try {
        const { data, error } = await db.from(TABLE).select('service_id,image_path');
        if (error || !data) return null;
        return Object.fromEntries(data.map(row => [row.service_id as string, row.image_path as string]));
    } catch {
        return null;
    }
}

export function getServiceImageUrl(db: SupabaseClient, path: string): string {
    return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** Borra un archivo que ya no se usa. Si falla solo queda ocupando espacio: no es un error para la dueña. */
async function discardFile(db: SupabaseClient, path: string | undefined) {
    if (!path) return;
    const { error } = await db.storage.from(BUCKET).remove([path]);
    if (error) console.warn('No se pudo borrar la foto anterior:', error.message);
}

export async function saveServiceImage(db: SupabaseClient, serviceId: string, photo: Blob, previousPath?: string): Promise<ServiceImageResult> {
    // Nombre nuevo en cada subida: así nadie ve la foto anterior guardada en la caché del navegador.
    const path = `${serviceId.replace(/[^A-Za-z0-9_-]/g, '_')}/${Date.now()}.jpg`;
    const upload = await db.storage.from(BUCKET).upload(path, photo, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (upload.error) return { ok: false, message: upload.error.message };

    const { error } = await db.from(TABLE).upsert(
        { service_id: serviceId, image_path: path, updated_at: new Date().toISOString() },
        { onConflict: 'service_id' }
    );
    if (error) {
        await discardFile(db, path);
        return { ok: false, message: error.message };
    }
    await discardFile(db, previousPath);
    return { ok: true, path };
}

export async function removeServiceImage(db: SupabaseClient, serviceId: string, previousPath?: string): Promise<ServiceImageResult> {
    const { error } = await db.from(TABLE).delete().eq('service_id', serviceId);
    if (error) return { ok: false, message: error.message };
    await discardFile(db, previousPath);
    return { ok: true, path: null };
}
