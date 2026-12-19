/** Dominio propio de la web. */
export const PUBLIC_SITE_URL = 'https://beautyroommarbella.es';

/**
 * Dirección para los links que se mandan por WhatsApp (por ejemplo "Modificar mi turno").
 * En la web publicada es siempre el dominio propio, aunque la clienta haya entrado por
 * la dirección de Netlify; en pruebas locales, la de la propia página.
 */
export function shareableOrigin(location: Pick<Location, 'hostname' | 'origin'> = window.location): string {
    const host = location.hostname.toLowerCase();
    const published = host.endsWith('.netlify.app') || host === 'beautyroommarbella.es' || host.endsWith('.beautyroommarbella.es');
    return published ? PUBLIC_SITE_URL : location.origin;
}
