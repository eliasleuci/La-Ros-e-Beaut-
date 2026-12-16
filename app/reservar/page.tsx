"use client";

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { BookingWizard } from '@/components/booking/BookingWizard';
import { MarbleBackground } from '@/components/site/MarbleBackground';
import { SectionHeading } from '@/components/site/SectionHeading';
import { SiteFooter } from '@/components/site/SiteFooter';
import { SiteHeader } from '@/components/site/SiteHeader';
import { useLanguage } from '@/context/LanguageContext';

/** Lee ?servicio=<id> (al tocar "Reservar" en un tratamiento del inicio). */
function WizardFromLink() {
    const params = useSearchParams();
    const ids = params.getAll('servicio').filter(Boolean);
    return <BookingWizard key={ids.join(',')} initialServiceIds={ids} />;
}

export default function ReservarPage() {
    const { t } = useLanguage();

    return (
        <div className="relative isolate min-h-screen">
            <MarbleBackground />
            <SiteHeader />
            <main className="mx-auto max-w-6xl px-4 pb-20 pt-10 sm:px-6 md:pb-28 md:pt-16">
                <div className="px-2 sm:px-0">
                    <SectionHeading
                        as="h1"
                        eyebrow={t('site.booking_eyebrow')}
                        title={t('site.booking_title')}
                        accent={t('site.booking_title_accent')}
                        subtitle={t('site.booking_subtitle')}
                    />
                </div>
                <div className="mt-10 md:mt-14">
                    <Suspense fallback={<BookingWizard />}>
                        <WizardFromLink />
                    </Suspense>
                </div>
            </main>
            <SiteFooter />
        </div>
    );
}
