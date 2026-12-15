"use client";

import React from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { btnGold, btnLight, btnOutline, goldText } from '@/components/site/styles';

export function HeroSection() {
    const { t } = useLanguage();
    const { businessPhone } = useConfig();
    const whatsappUrl = `https://wa.me/${businessPhone.replace(/\D/g, '')}`;

    return (
        <section id="inicio" className="relative -mt-[72px] overflow-hidden scroll-mt-24">
            <img src="/branding/marble-bg.png" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
            <div className="absolute inset-0 bg-gradient-to-b from-white/40 via-cream-50/30 to-cream-50" aria-hidden />
            <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-cream-50 to-transparent" aria-hidden />

            <div className="relative mx-auto flex min-h-[92svh] max-w-5xl flex-col items-center justify-center px-6 pt-[120px] pb-20 text-center md:min-h-[88vh]">
                <p className="flex items-center gap-4 text-[11px] font-bold uppercase tracking-[0.35em] text-gold-600 animate-in fade-in duration-700">
                    <span className="h-px w-10 bg-gold-500/70" aria-hidden />
                    {t('common.cordoba')} · {t('common.argentina')}
                    <span className="h-px w-10 bg-gold-500/70" aria-hidden />
                </p>

                <h1 className="mt-8 animate-in fade-in slide-in-from-bottom-4 duration-1000">
                    <span className={`block font-serif text-[12vw] leading-none tracking-[0.1em] sm:text-7xl lg:text-[6.5rem] drop-shadow-sm ${goldText}`}>
                        BEAUTY ROOM
                    </span>
                    <span className="mt-5 flex items-center justify-center gap-4 text-sm font-bold uppercase tracking-[0.6em] text-stone-500 md:text-base">
                        <span className="h-px w-12 bg-gradient-to-r from-transparent via-gold-500 to-transparent" aria-hidden />
                        by Shay
                        <span className="h-px w-12 bg-gradient-to-r from-transparent via-gold-500 to-transparent" aria-hidden />
                    </span>
                </h1>

                <p className="mt-8 font-serif text-2xl italic text-stone-700 md:text-3xl animate-in fade-in duration-1000">
                    {t('common.estetica_bienestar')}
                </p>

                <div className="mt-12 flex w-full flex-col gap-3 sm:w-auto sm:flex-row sm:flex-wrap sm:justify-center animate-in fade-in slide-in-from-bottom-2 duration-1000">
                    <Link href="/reservar" className={`${btnGold} w-full sm:w-auto !py-4`}>{t('site.book_cta')}</Link>
                    <a href="#tratamientos" className={`${btnLight} w-full sm:w-auto !py-4`}>{t('site.discover')}</a>
                    <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={`${btnOutline} w-full sm:w-auto !py-4 bg-white/40`}>
                        <MessageCircle className="h-4 w-4" strokeWidth={1.5} />
                        WhatsApp
                    </a>
                </div>
            </div>
        </section>
    );
}
