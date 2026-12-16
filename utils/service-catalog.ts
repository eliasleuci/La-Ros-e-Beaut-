/**
 * Cómo se muestran los servicios al público (catálogo del inicio y selección de la reserva):
 * orden de categorías, nombres traducidos y búsqueda. Misma lógica que usaba la reserva.
 */
import type { Service } from '@/components/booking/ServiceSelection';

export const PROMO_CATEGORY = 'VIRTUAL_PROMO';

const LEGACY_ORDER = ['Micropigmentación', 'Lifting y Cejas', 'Tratamiento Facial', 'Tratamiento Corporal'];

export interface CategoryGroup {
    key: string;
    services: Service[];
}

/** Categorías en el orden que configuró la dueña (Promociones primero si hay servicios en promo). */
export function groupServicesByCategory(services: Service[], categoryOrder: string[]): CategoryGroup[] {
    const grouped: Record<string, Service[]> = {};
    services.forEach(service => {
        if (service.promo_price) (grouped[PROMO_CATEGORY] ||= []).push(service);
        (grouped[service.category || 'Otros'] ||= []).push(service);
    });

    const real = Object.keys(grouped).filter(c => c !== PROMO_CATEGORY);
    const order = categoryOrder.length > 0
        ? [...categoryOrder, ...real.filter(c => !categoryOrder.includes(c))]
        : [...LEGACY_ORDER, ...real.filter(c => ![...LEGACY_ORDER, 'Otros'].includes(c)), 'Otros'];

    return [...(grouped[PROMO_CATEGORY] ? [PROMO_CATEGORY] : []), ...order]
        .filter((key, i, arr) => grouped[key] && arr.indexOf(key) === i)
        .map(key => ({ key, services: grouped[key] }));
}

/** Categoría que se está mostrando: la elegida o, si no hay o ya no existe, la primera. */
export function resolveCategory(groups: CategoryGroup[], chosen: string | null): string | undefined {
    return groups.some(g => g.key === chosen) ? chosen! : groups[0]?.key;
}

/**
 * Lo que se ve en pantalla: una sola categoría por vez. Al buscar se recorren todas, cada una una vez
 * (los servicios en promo ya aparecen en su categoría, con su precio rebajado).
 */
export function getVisibleGroups(groups: CategoryGroup[], activeKey: string | undefined, query: string): CategoryGroup[] {
    if (!query.trim()) return groups.filter(g => g.key === activeKey);
    return groups
        .filter(g => g.key !== PROMO_CATEGORY)
        .map(g => ({ ...g, services: g.services.filter(s => serviceMatches(s, query)) }))
        .filter(g => g.services.length > 0);
}

/** Nombre visible de una categoría, en el idioma elegido. */
export function getCategoryLabel(key: string, items: Service[], language: 'es' | 'en', t: (k: string) => string): string {
    if (key === PROMO_CATEGORY) return t('common.categories.promotions') || (language === 'en' ? 'Promotions' : 'Promociones');
    if (language === 'en') {
        const withEn = items.find(s => s.category_en && s.category === key);
        if (withEn?.category_en) return withEn.category_en;
    }
    if (key === 'Micropigmentación') return t('common.categories.micropig');
    if (key === 'Lifting y Cejas') return t('common.categories.lifting');
    if (key === 'Tratamiento Facial') return t('common.categories.facial');
    if (key === 'Tratamiento Corporal') return t('common.categories.corporal');
    if (key === 'Otros') return t('common.categories.others');
    return key.trim();
}

export function getServiceName(service: Service, language: 'es' | 'en'): string {
    return (language === 'en' && service.name_en ? service.name_en : service.name).trim();
}

export function getServiceDescription(service: Service, language: 'es' | 'en'): string {
    return ((language === 'en' && service.description_en ? service.description_en : service.description) || '').trim();
}

/** Texto sin tildes ni mayúsculas, para buscar ("depilacion" encuentra "Depilación"). */
export function normalizeText(text: string): string {
    return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

export function serviceMatches(service: Service, query: string): boolean {
    const q = normalizeText(query);
    if (!q) return true;
    const haystack = normalizeText([
        service.name, service.name_en, service.description, service.description_en, service.category, service.category_en,
    ].filter(Boolean).join(' '));
    return q.split(/\s+/).every(word => haystack.includes(word));
}
