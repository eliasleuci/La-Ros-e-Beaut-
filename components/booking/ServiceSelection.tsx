import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useConfig } from '@/context/ConfigContext';
import { Check, Search, X } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { parseDuration } from '@/utils/date-helpers';
import { formatDurationLabel, getServicePrice, getTotalDuration } from '@/utils/booking-helpers';
import {
    PROMO_CATEGORY,
    getCategoryLabel,
    getServiceDescription,
    getServiceName,
    getVisibleGroups,
    groupServicesByCategory,
    resolveCategory,
} from '@/utils/service-catalog';
import { btnDark, hideScrollbar } from '@/components/site/styles';

export interface Service {
    id: string;
    name: string; // ES
    price: number;
    duration: string;
    category: string;
    category_en?: string;
    description?: string; // ES
    name_en?: string;
    description_en?: string;
    promo_price?: number | null;
    sort_order?: number;
}

interface ServiceSelectionProps {
    /** Se llama con los servicios elegidos, en el orden en que la clienta los marcó. */
    onContinue: (services: Service[]) => void;
    initialSelected?: Service[];
    /** Avisa cada vez que cambia la selección (para el resumen "Tu cita"). */
    onSelectionChange?: (services: Service[]) => void;
    /** Servicios que no se muestran (los que la cita ya tiene, al añadir servicios). */
    hiddenIds?: string[];
    /** Títulos alternativos (si no se pasan, los de la reserva normal). */
    title?: string;
    subtitle?: string;
}

export function ServiceSelection({ onContinue, initialSelected = [], onSelectionChange, hiddenIds = [], title, subtitle }: ServiceSelectionProps) {
    const { activeServices: allServices, categoryOrder } = useConfig();
    const services = hiddenIds.length > 0 ? allServices.filter(s => !hiddenIds.includes(s.id)) : allServices;
    const { t, language } = useLanguage();
    const [query, setQuery] = useState('');
    // Si ya viene con servicios marcados, abre en la categoría del primero.
    const [chosen, setChosen] = useState<string | null>(() => (initialSelected[0] ? initialSelected[0].category || 'Otros' : null));
    const [selectedIds, setSelectedIds] = useState<string[]>(() => initialSelected.map(s => s.id));
    // La lista tiene su propio scroll: al filtrar, volver arriba.
    const listRef = useRef<HTMLDivElement>(null);
    const listToTop = () => listRef.current?.scrollTo({ top: 0 });
    const chipsRef = useRef<HTMLDivElement>(null);

    // Al abrir: dejar a la vista el servicio que ya viene marcado y su categoría (sin mover la página).
    useEffect(() => {
        const list = listRef.current;
        const picked = list?.querySelector('[aria-pressed="true"]');
        if (list && picked) list.scrollTop += picked.getBoundingClientRect().top - list.getBoundingClientRect().top - 48;
        const chips = chipsRef.current;
        const current = chips?.querySelector('[aria-pressed="true"]');
        if (chips && current) chips.scrollLeft += current.getBoundingClientRect().left - chips.getBoundingClientRect().left - 24;
    }, []);

    const toServices = (ids: string[]) => ids
        .map(id => services.find(s => s.id === id))
        .filter((s): s is Service => !!s);

    const selectedServices = toServices(selectedIds);
    const totalDuration = getTotalDuration(selectedServices);
    const totalPrice = selectedServices.reduce((sum, s) => sum + getServicePrice(s), 0);

    // El orden en que se marcan es el orden en que se encadenan los turnos.
    const toggleService = (id: string) => {
        const next = selectedIds.includes(id) ? selectedIds.filter(x => x !== id) : [...selectedIds, id];
        setSelectedIds(next);
        onSelectionChange?.(toServices(next));
    };

    const groups = useMemo(() => groupServicesByCategory(services, categoryOrder), [services, categoryOrder]);
    const active = resolveCategory(groups, chosen);
    const searching = query.trim() !== '';
    const visible = getVisibleGroups(groups, active, query);

    const chip = (key: string, label: string) => (
        <button
            key={key}
            type="button"
            onClick={() => { setChosen(key); setQuery(''); listToTop(); }}
            aria-pressed={!searching && active === key}
            className={`shrink-0 rounded-full border px-4 py-2 text-[10px] font-bold uppercase tracking-[0.18em] transition-all ${!searching && active === key
                ? 'border-stone-800 bg-stone-800 text-cream-50'
                : key === PROMO_CATEGORY
                    ? 'border-gold-400/60 bg-gold-500/5 text-gold-600 hover:border-gold-500'
                    : 'border-stone-200 bg-white text-stone-600 hover:border-gold-400'}`}
        >
            {label}
        </button>
    );

    return (
        <div className="space-y-6">
            <div>
                <h2 className="font-serif text-2xl text-stone-800 md:text-3xl">{title || t('common.choose_treatment')}</h2>
                <p className="mt-1.5 text-sm text-stone-500">{subtitle || t('booking_multi.hint')}</p>
            </div>

            {/* Buscador + categorías */}
            <div>
                <label className="flex items-center gap-3 border-b border-stone-300 pb-3 transition-colors focus-within:border-gold-500">
                    <Search className="h-4 w-4 text-stone-400" strokeWidth={1.5} />
                    <input
                        type="search"
                        value={query}
                        onChange={e => { setQuery(e.target.value); listToTop(); }}
                        placeholder={t('site.search_placeholder')}
                        className="w-full bg-transparent text-sm text-stone-700 outline-none placeholder:text-stone-400"
                    />
                    {query && (
                        <button type="button" onClick={() => { setQuery(''); listToTop(); }} aria-label={t('site.clear_search')} className="text-stone-400 hover:text-stone-700">
                            <X className="h-4 w-4" />
                        </button>
                    )}
                </label>
                {groups.length > 1 && (
                    <div ref={chipsRef} className={`-mx-6 mt-4 flex gap-2 overflow-x-auto px-6 md:mx-0 md:flex-wrap md:overflow-visible md:px-0 ${hideScrollbar}`}>
                        {groups.map(g => chip(g.key, getCategoryLabel(g.key, g.services, language, t)))}
                    </div>
                )}
            </div>

            {/* Servicios agrupados por categoría, con scroll propio */}
            <div
                ref={listRef}
                data-service-list
                className="-mr-3 max-h-[max(16rem,calc(100svh_-_30rem))] overflow-y-auto pr-3 md:-mr-4 md:max-h-[max(16rem,calc(100svh_-_32rem))] md:pr-4 [scrollbar-color:#D4B65B_transparent] [scrollbar-width:thin]"
            >
            {visible.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-stone-300 p-8 text-center">
                    <p className="text-sm text-stone-500">{t('site.no_results')}</p>
                    <button
                        type="button"
                        onClick={() => setQuery('')}
                        className="mt-3 text-[11px] font-bold uppercase tracking-[0.22em] text-gold-600 underline underline-offset-4"
                    >
                        {t('site.clear_search')}
                    </button>
                </div>
            ) : (
                <div className="space-y-8">
                    {visible.map(group => (
                        <div key={group.key}>
                            <p className="mb-1 py-2 text-[10px] font-bold uppercase tracking-[0.28em] text-gold-600 sticky top-0 z-[1] bg-white">
                                {group.key === PROMO_CATEGORY && <span aria-hidden>✦ </span>}
                                {getCategoryLabel(group.key, group.services, language, t)}
                            </p>
                            <div className="divide-y divide-stone-100 overflow-hidden rounded-2xl border border-stone-200/80 bg-white">
                                {group.services.map(service => {
                                    const isSelected = selectedIds.includes(service.id);
                                    const minutes = parseDuration(service.duration);
                                    const description = getServiceDescription(service, language);
                                    return (
                                        <button
                                            key={`${group.key}-${service.id}`}
                                            type="button"
                                            onClick={() => toggleService(service.id)}
                                            aria-pressed={isSelected}
                                            className={`flex w-full items-start gap-4 p-4 text-left transition-colors sm:p-5 ${isSelected ? 'bg-gold-500/[0.07]' : 'hover:bg-cream-50'}`}
                                        >
                                            <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${isSelected ? 'border-gold-500 bg-gold-500 text-white' : 'border-stone-300 text-transparent'}`}>
                                                <Check className="h-3.5 w-3.5" strokeWidth={3} />
                                            </span>
                                            <span className="min-w-0 flex-1">
                                                <span className="flex items-start gap-2">
                                                    <h4 className="font-serif text-[17px] leading-snug text-stone-800">
                                                        {getServiceName(service, language)}
                                                    </h4>
                                                    {service.promo_price ? (
                                                        <span className="mt-0.5 shrink-0 rounded-full bg-gold-500 px-2 py-0.5 text-[8px] font-bold uppercase tracking-[0.2em] text-white">Promo</span>
                                                    ) : null}
                                                </span>
                                                {description && (
                                                    // Dos líneas para no cargar la lista; completa al marcarlo.
                                                    <span className={`mt-1 text-[13px] leading-snug text-stone-500 ${isSelected ? 'block' : 'line-clamp-2'}`}>{description}</span>
                                                )}
                                                {minutes > 0 && (
                                                    <span className="mt-1.5 block text-[11px] uppercase tracking-wider text-stone-400">{formatDurationLabel(minutes)}</span>
                                                )}
                                            </span>
                                            <span className="shrink-0 text-right">
                                                {service.promo_price ? (
                                                    <>
                                                        <span className="block text-xs text-stone-400 line-through">€{service.price.toLocaleString()}</span>
                                                        <span className="block font-serif text-xl text-gold-600">€{service.promo_price.toLocaleString()}</span>
                                                    </>
                                                ) : (
                                                    <span className="block font-serif text-xl text-stone-800">€{service.price.toLocaleString()}</span>
                                                )}
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    ))}
                </div>
            )}
            </div>

            {/* Resumen de la selección */}
            <div className="sticky bottom-0 z-10 -mx-6 -mb-6 rounded-b-3xl border-t border-stone-200/80 bg-white/95 px-6 py-4 backdrop-blur-sm md:-mx-8 md:-mb-8 md:px-8">
                {selectedServices.length > 0 ? (
                    <div className="flex items-center justify-between gap-4">
                        <div className="min-w-0">
                            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-stone-500">
                                {selectedServices.length} {selectedServices.length === 1 ? t('booking_multi.service_one') : t('booking_multi.service_other')} · {formatDurationLabel(totalDuration)}
                            </p>
                            <p className="font-serif text-2xl text-stone-800">€{totalPrice.toLocaleString()}</p>
                        </div>
                        <button type="button" className={`${btnDark} shrink-0`} onClick={() => onContinue(selectedServices)}>
                            {t('booking_multi.continue')}
                        </button>
                    </div>
                ) : (
                    <p className="py-2 text-center text-xs text-stone-400">{t('booking_multi.hint')}</p>
                )}
            </div>
        </div>
    );
}
