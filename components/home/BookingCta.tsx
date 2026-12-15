"use client";

import React from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { btnDark, btnOutline } from '@/components/site/styles';

export function BookingCta() {
    const { t } = useLanguage();
    const { businessPhone } = useConfig();
    const whatsappUrl = `https://wa.me/${businessPhone.replace(/\D/g, '')}`;

    return (
        <section className="px-4 pb-20 md:px-6 md:pb-28">
            <div className="relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] border border-stone-200/70">
                <img src="/branding/marble-bg.png" alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
                <div className="absolute inset-0 bg-white/40" aria-hidden />
                <div className="relative px-6 py-16 text-center md:py-24">
                    <h2 className="font-serif text-4xl text-stone-800 md:text-6xl">
                        {t('site.cta_title')} <em className="font-normal text-gold-500">{t('site.cta_title_accent')}</em>
                    </h2>
                    <p className="mx-auto mt-5 max-w-md text-stone-600">{t('site.cta_text')}</p>
                    <div className="mt-10 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center">
                        <Link href="/reservar" className={`${btnDark} !py-4`}>{t('site.book_cta')}</Link>
                        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={`${btnOutline} !py-4 bg-white/60`}>
                            <MessageCircle className="h-4 w-4" strokeWidth={1.5} />
                            WhatsApp
                        </a>
                    </div>
                </div>
            </div>
        </section>
    );
}
