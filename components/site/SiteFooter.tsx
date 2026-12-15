"use client";

import React from 'react';
import Link from 'next/link';
import { Instagram, MessageCircle, MapPin } from 'lucide-react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { useNavItems } from './SiteHeader';
import { goldText } from './styles';

/** "@usuario" a partir del link de Instagram, si se puede. */
function instagramHandle(link: string): string | null {
    const match = link.match(/instagram\.com\/([A-Za-z0-9._]+)/i);
    return match ? `@${match[1]}` : null;
}

export function SiteFooter() {
    const { t } = useLanguage();
    const { businessPhone, instagramLink } = useConfig();
    const navItems = useNavItems();
    const whatsappUrl = `https://wa.me/${businessPhone.replace(/\D/g, '')}`;
    const handle = instagramLink ? instagramHandle(instagramLink) : null;

    return (
        <footer id="contacto" className="scroll-mt-24 bg-stone-800 text-stone-300 pb-24 md:pb-0">
            <div className="mx-auto max-w-6xl px-6 py-16 md:py-20 grid gap-12 md:grid-cols-[1.3fr_1fr_1fr]">
                <div>
                    <p className={`font-serif text-3xl tracking-[0.18em] ${goldText}`}>BEAUTY ROOM</p>
                    <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.55em] text-stone-400">by Shay</p>
                    <p className="mt-6 font-serif italic text-xl text-stone-200">{t('common.estetica_bienestar')}</p>
                    <p className="mt-4 flex items-center gap-2 text-sm text-stone-400">
                        <MapPin className="h-4 w-4 text-gold-400" strokeWidth={1.5} />
                        {t('common.cordoba')} · {t('common.argentina')}
                    </p>
                </div>

                <div>
                    <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold-400">{t('site.contact_eyebrow')}</p>
                    <ul className="mt-5 space-y-4 text-sm">
                        <li>
                            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 hover:text-white transition-colors">
                                <MessageCircle className="h-4 w-4 text-gold-400" strokeWidth={1.5} />
                                {t('site.write_us')} · WhatsApp
                            </a>
                        </li>
                        {instagramLink && (
                            <li>
                                <a href={instagramLink} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 hover:text-white transition-colors">
                                    <Instagram className="h-4 w-4 text-gold-400" strokeWidth={1.5} />
                                    {handle || t('site.follow_us')}
                                </a>
                            </li>
                        )}
                    </ul>
                    <Link href="/reservar" className="mt-8 inline-flex rounded-full border border-gold-500/60 px-6 py-3 text-[11px] font-bold uppercase tracking-[0.22em] text-gold-400 hover:bg-gold-500 hover:text-stone-900 transition-colors">
                        {t('site.book_cta')}
                    </Link>
                </div>

                <nav aria-label={t('site.menu')}>
                    <p className="text-[11px] font-bold uppercase tracking-[0.3em] text-gold-400">{t('site.menu')}</p>
                    <ul className="mt-5 grid grid-cols-2 gap-y-3 gap-x-6 text-sm">
                        {navItems.map(item => (
                            <li key={item.href}><a href={item.href} className="hover:text-white transition-colors">{item.label}</a></li>
                        ))}
                    </ul>
                </nav>
            </div>

            <div className="border-t border-white/10">
                <div className="mx-auto max-w-6xl px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] uppercase tracking-[0.2em] text-stone-500">
                    <span>Beauty Room by Shay © {new Date().getFullYear()}</span>
                    <span className="flex items-center gap-4 normal-case tracking-normal">
                        <a href="/staff" className="hover:text-stone-300 underline underline-offset-4 decoration-white/20">{t('common.staff_access')}</a>
                        <span className="text-stone-600">•</span>
                        <a href="/admin" className="hover:text-stone-300 underline underline-offset-4 decoration-white/20">{t('common.admin_panel')}</a>
                    </span>
                </div>
            </div>
        </footer>
    );
}
