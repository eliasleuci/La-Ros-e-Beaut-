"use client";

import React from 'react';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { SectionHeading } from '@/components/site/SectionHeading';

export function GallerySection() {
    const { galleryImages } = useConfig();
    const { t } = useLanguage();

    if (galleryImages.length === 0) return null;

    return (
        <section id="galeria" className="scroll-mt-20 py-20 md:py-28">
            <div className="mx-auto max-w-6xl px-6">
                <SectionHeading
                    eyebrow={t('site.gallery_eyebrow')}
                    title={t('site.gallery_title')}
                    accent={t('site.gallery_title_accent')}
                />

                <div className="mt-12 grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-5">
                    {galleryImages.map((img, idx) => (
                        <div
                            key={idx}
                            className={`group overflow-hidden rounded-3xl bg-cream-100 ${idx === 0 && galleryImages.length % 2 === 1 ? 'col-span-2 aspect-[4/3] md:col-span-1 md:aspect-[4/5]' : 'aspect-[4/5]'}`}
                        >
                            <img
                                src={img}
                                alt={`${t('site.gallery_eyebrow')} ${idx + 1}`}
                                className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                                loading="lazy"
                            />
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}
