"use client";

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Menu, X } from 'lucide-react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { btnDark, goldText } from './styles';

export function BrandLogo({ className = '' }: { className?: string }) {
    return (
        <Link href="/" className={`flex flex-col items-start leading-none ${className}`} aria-label="Beauty Room by Shay">
            <span className={`font-serif text-lg md:text-xl tracking-[0.2em] ${goldText}`}>BEAUTY ROOM</span>
            <span className="mt-1 text-[9px] font-bold uppercase tracking-[0.55em] text-stone-500">by Shay</span>
        </Link>
    );
}

export function LanguageToggle({ className = '' }: { className?: string }) {
    const { language, setLanguage } = useLanguage();
    const item = (lang: 'es' | 'en') => (
        <button
            onClick={() => setLanguage(lang)}
            aria-pressed={language === lang}
            className={`px-1 text-xs font-bold tracking-widest transition-colors ${language === lang ? 'text-stone-800' : 'text-stone-400 hover:text-stone-600'}`}
        >
            {lang.toUpperCase()}
        </button>
    );
    return (
        <div className={`flex items-center ${className}`}>
            {item('es')}
            <span className="text-stone-300 text-xs" aria-hidden>·</span>
            {item('en')}
        </div>
    );
}

/** Enlaces del menú: solo las secciones que tienen contenido real. */
export function useNavItems() {
    const { t } = useLanguage();
    const { team, galleryImages, faqs } = useConfig();
    return [
        { href: '/#inicio', label: t('site.nav_home') },
        { href: '/#tratamientos', label: t('site.nav_treatments') },
        ...(team.some(m => m.showOnHome !== false) ? [{ href: '/#equipo', label: t('site.nav_team') }] : []),
        ...(galleryImages.length > 0 ? [{ href: '/#galeria', label: t('site.nav_gallery') }] : []),
        { href: '/#opiniones', label: t('site.nav_reviews') },
        ...(faqs.length > 0 ? [{ href: '/#preguntas', label: t('site.nav_faqs') }] : []),
        { href: '/#contacto', label: t('site.nav_contact') },
    ];
}

export function SiteHeader() {
    const { t } = useLanguage();
    const navItems = useNavItems();
    const [open, setOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 8);
        const frame = requestAnimationFrame(onScroll);
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => {
            cancelAnimationFrame(frame);
            window.removeEventListener('scroll', onScroll);
        };
    }, []);

    return (
        <header className={`sticky top-0 z-40 transition-all duration-300 ${scrolled || open ? 'bg-cream-50/95 backdrop-blur-md border-b border-stone-200/70 shadow-[0_8px_30px_-20px_rgba(0,0,0,0.25)]' : 'bg-cream-50/70 backdrop-blur-sm border-b border-transparent'}`}>
            <div className="mx-auto flex h-[72px] max-w-6xl items-center justify-between gap-6 px-5 md:px-6">
                <BrandLogo />

                <nav className="hidden lg:flex items-center gap-7" aria-label="Principal">
                    {navItems.map(item => (
                        <a key={item.href} href={item.href} className="text-[13px] text-stone-600 hover:text-stone-900 transition-colors relative after:absolute after:-bottom-1.5 after:left-0 after:h-px after:w-0 after:bg-gold-500 after:transition-all hover:after:w-full">
                            {item.label}
                        </a>
                    ))}
                </nav>

                <div className="flex items-center gap-4">
                    <LanguageToggle />
                    <Link href="/reservar" className={`max-md:hidden ${btnDark} !px-6 !py-3`}>
                        {t('site.book_cta')}
                    </Link>
                    <button
                        className="lg:hidden -mr-1 p-1.5 text-stone-700"
                        onClick={() => setOpen(o => !o)}
                        aria-expanded={open}
                        aria-label={open ? t('site.close') : t('site.menu')}
                    >
                        {open ? <X className="h-6 w-6" strokeWidth={1.5} /> : <Menu className="h-6 w-6" strokeWidth={1.5} />}
                    </button>
                </div>
            </div>

            {open && (
                <nav className="lg:hidden border-t border-stone-200/70 bg-cream-50 animate-in fade-in slide-in-from-top-2 duration-200" aria-label="Menú">
                    <div className="mx-auto max-w-6xl px-5 py-4 flex flex-col">
                        {navItems.map(item => (
                            <a
                                key={item.href}
                                href={item.href}
                                onClick={() => setOpen(false)}
                                className="py-3.5 font-serif text-2xl text-stone-800 border-b border-stone-200/60 last:border-0"
                            >
                                {item.label}
                            </a>
                        ))}
                        <Link href="/reservar" onClick={() => setOpen(false)} className={`mt-5 ${btnDark} w-full`}>
                            {t('site.book_cta')}
                        </Link>
                    </div>
                </nav>
            )}
        </header>
    );
}
