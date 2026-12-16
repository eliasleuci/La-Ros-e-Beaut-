"use client";

import React from 'react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { SectionHeading } from '@/components/site/SectionHeading';

export function TeamSection() {
    const { team } = useConfig();
    const { t } = useLanguage();

    const visibleTeam = team.filter(m => m.showOnHome !== false);

    if (visibleTeam.length === 0) return null;

    return (
        <section id="equipo" className="scroll-mt-20 border-y border-gold-400/20 bg-gold-400/[0.07] py-20 md:py-28">
            <div className="mx-auto max-w-6xl px-6">
                <SectionHeading
                    center
                    eyebrow={t('site.team_eyebrow')}
                    title={t('site.team_title')}
                    accent={t('site.team_title_accent')}
                />

                <div className="mt-12 flex flex-wrap justify-center gap-6">
                    {visibleTeam.map((member) => (
                        <article
                            key={member.id}
                            className="w-full max-w-xs rounded-3xl border border-stone-200/70 bg-white p-8 text-center transition-all duration-500 hover:shadow-[0_24px_50px_-28px_rgba(120,90,40,0.45)]"
                        >
                            <div className="mx-auto mb-6 h-32 w-32 overflow-hidden rounded-full border border-gold-400/40 p-1">
                                {member.image ? (
                                    <img src={member.image} alt={member.name} className="h-full w-full rounded-full object-cover" />
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center rounded-full bg-[radial-gradient(circle_at_30%_30%,#FAF9F6,#F3F1ED)]">
                                        <span className="font-serif text-5xl italic text-gold-500">{member.name.trim().charAt(0).toUpperCase()}</span>
                                    </div>
                                )}
                            </div>
                            <h3 className="font-serif text-2xl text-stone-800">{member.name}</h3>
                            {member.role && (
                                <p className="mt-2 text-[11px] font-bold uppercase tracking-[0.25em] text-gold-600">{member.role}</p>
                            )}
                            {member.bio && (
                                <p className="mt-4 text-sm font-light leading-relaxed text-stone-500">{member.bio}</p>
                            )}
                        </article>
                    ))}
                </div>
            </div>
        </section>
    );
}
