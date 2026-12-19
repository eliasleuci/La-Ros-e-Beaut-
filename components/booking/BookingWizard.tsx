"use client";

import React, { useState } from 'react';
import { Check, MessageCircle } from 'lucide-react';
import { ServiceSelection, Service } from './ServiceSelection';
import { Calendar } from './Calendar';
import { ContactForm } from './ContactForm';
import { createWhatsAppLink } from '@/utils/whatsapp';
import { shareableOrigin } from '@/utils/site';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { minutesFromMidnight, toSpainDateString, isWeekend } from '@/utils/date-helpers';
import { formatDurationLabel, getServicePrice, getTotalDuration, minutesToTime } from '@/utils/booking-helpers';
import { getServiceName } from '@/utils/service-catalog';
import { createAppointment } from '@/lib/appointments';
import { supabase } from '@/lib/supabase';
import { btnOutline, card } from '@/components/site/styles';

type Step = 'service' | 'date' | 'contact' | 'done';

const STEPS: { key: Exclude<Step, 'done'>; label: string }[] = [
    { key: 'service', label: 'site.step_services' },
    { key: 'date', label: 'site.step_datetime' },
    { key: 'contact', label: 'site.step_details' },
];

interface BookingWizardProps {
    /** Servicios que llegan ya marcados (al tocar "Reservar" en un tratamiento del inicio). */
    initialServiceIds?: string[];
}

export function BookingWizard({ initialServiceIds = [] }: BookingWizardProps) {
    const { t, language } = useLanguage();
    const {
        businessPhone, team, professionalBlocks, timeBlocks, isLoaded, services, activeServices,
        bookingCaps, mergeBookings, replaceDayBookings, replaceDayRules, showNotification
    } = useConfig();

    const [mounted, setMounted] = React.useState(false);
    const [step, setStep] = useState<Step>('service');

    React.useEffect(() => {
        setMounted(true);
    }, []);
    const [data, setData] = useState({
        services: [] as Service[],
        date: null as Date | null,
        time: null as string | null,
    });

    // Lo que la clienta va marcando antes de confirmar cada paso (solo para el resumen "Tu cita").
    // null = todavía no tocó nada: valen los servicios que llegaron por el enlace.
    const [draftServices, setDraftServices] = useState<Service[] | null>(null);
    const [draftDate, setDraftDate] = useState<Date | null>(null);
    const [draftTime, setDraftTime] = useState<string | null>(null);

    const linkedServices = initialServiceIds
        .map(id => activeServices.find(s => s.id === id))
        .filter((s): s is Service => !!s);
    const pickedServices = draftServices ?? linkedServices;

    const totalDuration = getTotalDuration(data.services);

    const goToDate = () => {
        setDraftDate(null);
        setDraftTime(null);
        setStep('date');
    };

    const handleServicesContinue = (selected: Service[]) => {
        setDraftServices(selected);
        setData(prev => ({ ...prev, services: selected }));
        goToDate();
    };

    const handleDateSelect = (date: Date, time: string) => {
        setData(prev => ({ ...prev, date, time }));
        setStep('contact');
    };

    const handleContactSubmit = async (name: string, phone: string, paymentMethod: 'cash' | 'card') => {
        if (data.services.length === 0 || !data.date || !data.time) return;

        // Doble chequeo: domingo cerrado
        if (isWeekend(data.date)) {
            alert(t('common.weekend_alert'));
            setStep('date');
            return;
        }

        const dateStr = toSpainDateString(data.date);
        const startTime = data.time;

        // Releer los turnos del día, verificar de nuevo el horario completo, elegir profesional libre
        // y guardar todos los turnos de la cita en una sola operación (ver lib/appointments.ts).
        const result = await createAppointment(
            supabase,
            bookingCaps,
            { services, team, professionalBlocks, timeBlocks },
            { services: data.services, dateStr, startTime, clientName: name, clientPhone: phone, paymentMethod }
        );

        if (!result.ok) {
            if (result.freshDay) replaceDayBookings(dateStr, result.freshDay);
            if (result.freshRules) replaceDayRules(dateStr, result.freshRules);
            if (result.reason === 'slot_taken') {
                alert(t('booking_multi.slot_taken'));
                setData(prev => ({ ...prev, time: null }));
                setStep('date');
            } else if (result.reason === 'verify_error') {
                alert(t('booking_multi.verify_error'));
            } else {
                console.error('❌ Error al guardar la reserva:', result.message);
                showNotification('Error al conectar con la base de datos' + (result.message ? ': ' + result.message : ''), 'error');
            }
            return;
        }

        mergeBookings(result.bookings);
        showNotification('¡Turno guardado con éxito!', 'success');

        // 4. WhatsApp al negocio
        const link = createWhatsAppLink(businessPhone, {
            service: data.services.map(s => s.name).join(' + '),
            date: data.date,
            time: startTime,
            endTime: data.services.length > 1
                ? minutesToTime(minutesFromMidnight(startTime) + totalDuration)
                : undefined,
            clientName: name,
            manageUrl: bookingCaps.extended
                ? `${shareableOrigin()}/mi-turno?id=${result.bookings[0].id}`
                : undefined,
        }, language);

        setStep('done');
        const opened = window.open(link, '_blank');
        if (!opened) window.location.href = link;
    };

    const resetWizard = () => {
        setData({ services: [], date: null, time: null });
        setDraftServices([]);
        setDraftDate(null);
        setDraftTime(null);
        setStep('service');
    };

    if (!mounted || !isLoaded) {
        return (
            <div className={`${card} mx-auto w-full p-12 text-center`}>
                <div className="flex flex-col items-center gap-4">
                    <div className="h-12 w-12 animate-spin rounded-full border-2 border-stone-100 border-t-gold-500"></div>
                    <p className="text-xs font-bold uppercase tracking-widest text-stone-400">{t('common.loading') || 'Cargando Servicios...'}</p>
                </div>
            </div>
        );
    }

    // Resumen "Tu cita": en cada paso muestra lo que se está eligiendo en ese momento.
    const summaryServices = step === 'service' ? pickedServices : data.services;
    const summaryDate = step === 'service' ? null : step === 'date' ? draftDate : data.date;
    const summaryTime = step === 'service' ? null : step === 'date' ? draftTime : data.time;
    const summaryDuration = getTotalDuration(summaryServices);
    const summaryTotal = summaryServices.reduce((sum, s) => sum + getServicePrice(s), 0);
    const whatsappUrl = `https://wa.me/${businessPhone.replace(/\D/g, '')}`;

    const stepIndex = STEPS.findIndex(s => s.key === step);
    const canGoTo = (key: Step) => {
        if (step === 'done') return false;
        if (key === 'service') return step === 'date' || step === 'contact';
        if (key === 'date') return step === 'contact';
        return false;
    };

    return (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
            <div className={`${card} min-w-0`}>
                {/* Pasos */}
                {step !== 'done' && (
                    <ol className="flex border-b border-stone-200/80">
                        {STEPS.map((s, i) => {
                            const isDone = i < stepIndex;
                            const isCurrent = s.key === step;
                            const clickable = canGoTo(s.key);
                            return (
                                <li key={s.key} className="flex-1">
                                    <button
                                        type="button"
                                        disabled={!clickable}
                                        onClick={() => (s.key === 'date' ? goToDate() : setStep(s.key))}
                                        aria-current={isCurrent ? 'step' : undefined}
                                        className={`flex w-full flex-col items-center gap-2 px-2 py-4 text-center sm:flex-row sm:justify-center sm:gap-3 sm:py-4 ${clickable ? 'cursor-pointer hover:bg-cream-50' : 'cursor-default'} ${isCurrent ? 'shadow-[inset_0_-2px_0_#C5A02E]' : ''}`}
                                    >
                                        <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold transition-colors ${isDone
                                            ? 'border-gold-500 bg-gold-500 text-white'
                                            : isCurrent ? 'border-stone-800 bg-stone-800 text-cream-50' : 'border-stone-300 text-stone-400'}`}>
                                            {isDone ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
                                        </span>
                                        <span className={`text-[10px] font-bold uppercase tracking-[0.18em] sm:text-[11px] ${isCurrent ? 'text-stone-800' : 'text-stone-400'}`}>
                                            {t(s.label)}
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ol>
                )}

                <div key={step} className="p-6 md:p-8 animate-in fade-in duration-300">
                    {step === 'service' && (
                        <ServiceSelection
                            onContinue={handleServicesContinue}
                            initialSelected={pickedServices}
                            onSelectionChange={setDraftServices}
                        />
                    )}

                    {step === 'date' && (
                        <Calendar
                            onSelect={handleDateSelect}
                            onBack={() => setStep('service')}
                            currentServiceDuration={totalDuration}
                            stepLabel={`${t('common.step')} 2 ${t('common.of')} 3`}
                            onSelectionChange={(date, time) => { setDraftDate(date); setDraftTime(time); }}
                        />
                    )}

                    {step === 'contact' && (
                        <ContactForm
                            onSubmit={handleContactSubmit}
                            onBack={goToDate}
                        />
                    )}

                    {step === 'done' && (
                        <div className="space-y-6 py-8 text-center">
                            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-gold-500/10 text-gold-600">
                                <Check className="h-7 w-7" strokeWidth={2.5} />
                            </div>
                            <div>
                                <h2 className="font-serif text-3xl text-stone-800">{t('booking_multi.done_title')}</h2>
                                <p className="mx-auto mt-3 max-w-sm text-sm text-stone-500">{t('booking_multi.done_text')}</p>
                            </div>
                            <button type="button" className={btnOutline} onClick={resetWizard}>
                                {t('booking_multi.new_booking')}
                            </button>
                        </div>
                    )}
                </div>
            </div>

            {/* Tu cita + WhatsApp (al costado en pantallas grandes, debajo en el celular) */}
            <aside className="space-y-5 lg:sticky lg:top-24">
                <div className={`${card} p-6`}>
                    <h2 className="font-serif text-2xl text-stone-800">{t('site.your_booking')}</h2>
                    <dl className="mt-5 space-y-4 text-sm">
                        <div>
                            <dt className="text-[10px] font-bold uppercase tracking-[0.25em] text-stone-400">{t('site.label_services')}</dt>
                            <dd className="mt-1.5">
                                {summaryServices.length === 0 ? (
                                    <span className="text-stone-400">{t('site.to_choose')}</span>
                                ) : (
                                    <ul className="space-y-1.5">
                                        {summaryServices.map(s => (
                                            <li key={s.id} className="flex justify-between gap-3 text-stone-700">
                                                <span>{getServiceName(s, language)}</span>
                                                <span className="shrink-0 text-stone-500">€{getServicePrice(s).toLocaleString()}</span>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </dd>
                        </div>
                        <SummaryRow label={t('site.label_duration')} value={summaryDuration > 0 ? formatDurationLabel(summaryDuration) : ''} empty={t('site.to_choose')} />
                        <SummaryRow
                            label={t('site.label_date')}
                            value={summaryDate ? `${summaryDate.getDate()} ${t(`months.${summaryDate.getMonth()}`)} ${summaryDate.getFullYear()}` : ''}
                            empty={t('site.to_choose')}
                        />
                        <SummaryRow
                            label={t('site.label_time')}
                            value={summaryTime ? `${summaryTime} – ${minutesToTime(minutesFromMidnight(summaryTime) + summaryDuration)}` : ''}
                            empty={t('site.to_choose')}
                        />
                    </dl>
                    <div className="mt-5 flex items-end justify-between border-t border-stone-200 pt-4">
                        <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-stone-500">{t('site.label_total')}</span>
                        <span className="font-serif text-3xl text-stone-800">€{summaryTotal.toLocaleString()}</span>
                    </div>
                </div>

                <div className="rounded-3xl bg-stone-800 p-6 text-cream-50">
                    <p className="font-serif text-xl">{t('site.prefer_write')}</p>
                    <p className="mt-2 text-sm text-stone-300">{t('site.faqs_more_text')}</p>
                    <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-5 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.22em] text-gold-400 transition-colors hover:text-gold-300"
                    >
                        <MessageCircle className="h-4 w-4" strokeWidth={1.5} />
                        {t('site.write_whatsapp')}
                    </a>
                </div>
            </aside>
        </div>
    );
}

function SummaryRow({ label, value, empty }: { label: string; value: string; empty: string }) {
    return (
        <div className="flex items-baseline justify-between gap-4">
            <dt className="text-[10px] font-bold uppercase tracking-[0.25em] text-stone-400">{label}</dt>
            <dd className={value ? 'text-right text-stone-700' : 'text-right text-stone-400'}>{value || empty}</dd>
        </div>
    );
}
