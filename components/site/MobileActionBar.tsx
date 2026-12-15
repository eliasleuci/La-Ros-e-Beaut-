"use client";

import React from 'react';
import Link from 'next/link';
import { Instagram, MessageCircle } from 'lucide-react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';

/** Barra fija de abajo en el celular: WhatsApp · Instagram · Reservar mi cita. */
export function MobileActionBar() {
    const { businessPhone, instagramLink } = useConfig();
    const { t } = useLanguage();
    const whatsappUrl = `https://wa.me/${businessPhone.replace(/\D/g, '')}`;
    const item = 'flex flex-col items-center justify-center gap-1 py-3 text-[10px] font-bold uppercase tracking-[0.18em] text-stone-700 active:bg-cream-100';

    return (
        <nav
            className={`md:hidden fixed inset-x-0 bottom-0 z-40 grid ${instagramLink ? 'grid-cols-[1fr_1fr_1.7fr]' : 'grid-cols-[1fr_1.7fr]'} border-t border-stone-200 bg-cream-50/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]`}
            aria-label={t('site.book_cta')}
        >
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={item}>
                <MessageCircle className="h-5 w-5" strokeWidth={1.5} />
                WhatsApp
            </a>
            {instagramLink && (
                <a href={instagramLink} target="_blank" rel="noopener noreferrer" className={`${item} border-l border-stone-200`}>
                    <Instagram className="h-5 w-5" strokeWidth={1.5} />
                    Instagram
                </a>
            )}
            <Link href="/reservar" className="flex items-center justify-center bg-stone-800 px-3 text-[11px] font-bold uppercase tracking-[0.2em] text-cream-50 active:bg-black">
                {t('site.book_cta')}
            </Link>
        </nav>
    );
}
