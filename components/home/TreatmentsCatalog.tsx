"use client";

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Search, X } from 'lucide-react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import type { Service } from '@/components/booking/ServiceSelection';
import { SectionHeading } from '@/components/site/SectionHeading';
import { hideScrollbar } from '@/components/site/styles';
import { formatDurationLabel } from '@/utils/booking-helpers';
import { parseDuration } from '@/utils/date-helpers';
import {
    PROMO_CATEGORY,
    getCategoryLabel,
    getServiceDescription,
    getServiceName,
    groupServicesByCategory,
    serviceMatches,
} from '@/utils/service-catalog';

export function TreatmentsCatalog() {
    const { services, categoryOrder, isLoaded, getServiceImage } = useConfig();
    const { t, language } = useLanguage();
    const [query, setQuery] = useState('');
    const [active, setActive] = useState<string>('all');

    const groups = useMemo(() => groupServicesByCategory(services, categoryOrder), [services, categoryOrder]);

    // "Todos" muestra cada categoría una vez (los servicios en promo ya aparecen en su categoría, con su precio rebajado).
    const visible = groups
        .filter(g => (active === 'all' ? g.key !== PROMO_CATEGORY : g.key === active))
        .map(g => ({ ...g, services: g.services.filter(s => serviceMatches(s, query)) }))
        .filter(g => g.services.length > 0)
        // Si alguno de la categoría tiene foto, los demás llevan el mármol de la marca para que la grilla quede pareja.
        .map(g => ({ ...g, withPhotos: g.services.some(s => getServiceImage(s.id)) }));

    const chip = (key: string, label: string) => (
        <button
            key={key}
            onClick={() => setActive(key)}
            aria-pressed={active === key}
            className={`shrink-0 rounded-full border px-5 py-2.5 text-[11px] font-bold uppercase tracking-[0.18em] transition-all ${active === key
                ? 'border-stone-800 bg-stone-800 text-cream-50'
                : key === PROMO_CATEGORY
                    ? 'border-gold-400/60 bg-gold-500/5 text-gold-600 hover:border-gold-500'
                    : 'border-stone-200 bg-white/60 text-stone-600 hover:border-gold-400'}`}
        >
            {label}
        </button>
    );

    return (
        <section id="tratamientos" className="scroll-mt-20 py-20 md:py-28">
            <div className="mx-auto max-w-6xl px-6">
                <SectionHeading
                    eyebrow={t('site.treatments_eyebrow')}
                    title={t('site.treatments_title')}
                    accent={t('site.treatments_title_accent')}
                    subtitle={t('site.treatments_subtitle')}
                />

                {/* Buscador + categorías */}
                <div className="mt-10 sticky top-[72px] z-20 -mx-6 bg-cream-50/85 px-6 pb-4 pt-3 backdrop-blur-md md:static md:mx-0 md:bg-transparent md:p-0 md:backdrop-blur-none">
                    <label className="flex max-w-md items-center gap-3 border-b border-stone-300 pb-3 focus-within:border-gold-500 transition-colors">
                        <Search className="h-4 w-4 text-stone-400" strokeWidth={1.5} />
                        <input
                            type="search"
                            value={query}
                            onChange={e => setQuery(e.target.value)}
                            placeholder={t('site.search_placeholder')}
                            className="w-full bg-transparent text-sm text-stone-700 placeholder:text-stone-400 outline-none"
                        />
                        {query && (
                            <button onClick={() => setQuery('')} aria-label={t('site.clear_search')} className="text-stone-400 hover:text-stone-700">
                                <X className="h-4 w-4" />
                            </button>
                        )}
                    </label>
                    <div className={`mt-5 -mx-6 flex gap-2 overflow-x-auto px-6 md:mx-0 md:flex-wrap md:px-0 ${hideScrollbar}`}>
                        {chip('all', t('site.all'))}
                        {groups.map(g => chip(g.key, getCategoryLabel(g.key, g.services, language, t)))}
                    </div>
                </div>

                {!isLoaded ? (
                    <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden>
                        {[0, 1, 2].map(i => <div key={i} className="h-56 rounded-3xl bg-champagne-50/70 border border-champagne-200/60 animate-pulse" />)}
                    </div>
                ) : visible.length === 0 ? (
                    <div className="mt-14 rounded-3xl border border-dashed border-stone-300 p-12 text-center">
                        <p className="text-stone-500">{t('site.no_results')}</p>
                        <button onClick={() => { setQuery(''); setActive('all'); }} className="mt-4 text-[11px] font-bold uppercase tracking-[0.22em] text-gold-600 underline underline-offset-4">
                            {t('site.clear_search')}
                        </button>
                    </div>
                ) : (
                    <div className="mt-8 md:mt-14 space-y-16 md:space-y-20">
                        {visible.map((group, index) => (
                            <div key={group.key}>
                                <div className="flex items-end gap-4 border-b border-stone-200 pb-5 md:gap-6">
                                    <span className="font-serif text-4xl italic leading-none text-gold-500/80 md:text-5xl">
                                        {group.key === PROMO_CATEGORY ? '✦' : String(index + 1).padStart(2, '0')}
                                    </span>
                                    <h3 className="flex-1 font-serif text-2xl leading-tight text-stone-800 md:text-4xl">
                                        {getCategoryLabel(group.key, group.services, language, t)}
                                    </h3>
                                    <span className="hidden pb-1 text-[11px] font-bold uppercase tracking-[0.25em] text-gold-600 sm:block">
                                        {group.services.length} {group.services.length === 1 ? t('site.service_one') : t('site.service_other')}
                                    </span>
                                </div>
                                <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                                    {group.services.map(service => (
                                        <TreatmentCard
                                            key={`${group.key}-${service.id}`}
                                            service={service}
                                            photo={getServiceImage(service.id)}
                                            showPhoto={group.withPhotos}
                                            categoryLabel={getCategoryLabel(service.category || 'Otros', [service], language, t)}
                                        />
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </section>
    );
}

interface TreatmentCardProps {
    service: Service;
    categoryLabel: string;
    photo?: string;
    /** Reservar el espacio de la foto aunque este servicio no tenga. */
    showPhoto: boolean;
}

function TreatmentCard({ service, categoryLabel, photo, showPhoto }: TreatmentCardProps) {
    const { t, language } = useLanguage();
    const minutes = parseDuration(service.duration);
    const description = getServiceDescription(service, language);

    return (
        <article className="group relative flex flex-col rounded-3xl border border-champagne-200 bg-linear-160 from-champagne-50 to-champagne-100 p-6 md:p-7 transition-all duration-300 hover:-translate-y-1 hover:border-gold-500 hover:shadow-[0_24px_50px_-28px_rgba(120,90,40,0.45)]">
            {showPhoto && (
                <div className="-mx-6 -mt-6 mb-6 aspect-[4/3] overflow-hidden rounded-t-3xl bg-cream-100 md:-mx-7 md:-mt-7">
                    <img
                        src={photo || '/branding/marble-bg.webp'}
                        alt={photo ? getServiceName(service, language) : ''}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                    />
                </div>
            )}
            {service.promo_price ? (
                <span className="absolute right-5 top-5 z-[1] rounded-full bg-gold-500 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[0.2em] text-white">Promo</span>
            ) : null}
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold-700">{categoryLabel}</p>
            <h4 className={`mt-3 font-serif text-xl leading-snug text-stone-800 ${showPhoto ? '' : 'pr-14'}`}>{getServiceName(service, language)}</h4>
            {description && <p className="mt-3 text-sm leading-relaxed text-stone-700 line-clamp-3">{description}</p>}

            <div className="mt-auto pt-6">
                <div className="flex items-end justify-between border-t border-champagne-200/80 pt-4">
                    <span className="text-xs text-stone-700/80">{minutes > 0 ? formatDurationLabel(minutes) : ''}</span>
                    <span className="text-right">
                        {service.promo_price ? (
                            <>
                                <span className="mr-2 text-sm text-stone-700/80 line-through">€{service.price.toLocaleString()}</span>
                                <span className="font-serif text-2xl text-gold-700">€{service.promo_price.toLocaleString()}</span>
                            </>
                        ) : (
                            <span className="font-serif text-2xl text-stone-800">€{service.price.toLocaleString()}</span>
                        )}
                    </span>
                </div>
                <Link
                    href={`/reservar?servicio=${encodeURIComponent(service.id)}`}
                    className="mt-5 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.25em] text-stone-800 transition-colors group-hover:text-gold-700 after:absolute after:inset-0 after:rounded-3xl after:content-['']"
                >
                    {t('site.book_this')}
                    <span className="transition-transform group-hover:translate-x-1" aria-hidden>→</span>
                </Link>
            </div>
        </article>
    );
}
