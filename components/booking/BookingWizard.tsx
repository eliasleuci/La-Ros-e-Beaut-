"use client";

import React, { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ServiceSelection, Service } from './ServiceSelection';
import { Calendar } from './Calendar';
import { ContactForm } from './ContactForm';
import { createWhatsAppLink } from '@/utils/whatsapp';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { minutesFromMidnight, toSpainDateString, isWeekend } from '@/utils/date-helpers';
import { getTotalDuration, minutesToTime } from '@/utils/booking-helpers';
import { createAppointment } from '@/lib/appointments';
import { supabase } from '@/lib/supabase';

type Step = 'service' | 'date' | 'contact' | 'done';

export function BookingWizard() {
    const { t, language } = useLanguage();
    const {
        businessPhone, team, professionalBlocks, timeBlocks, isLoaded, services,
        bookingCaps, mergeBookings, replaceDayBookings, showNotification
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

    const totalDuration = getTotalDuration(data.services);

    const handleServicesContinue = (selected: Service[]) => {
        setData(prev => ({ ...prev, services: selected }));
        setStep('date');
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
                ? `${window.location.origin}/mi-turno?id=${result.bookings[0].id}`
                : undefined,
        }, language);

        setStep('done');
        const opened = window.open(link, '_blank');
        if (!opened) window.location.href = link;
    };

    const resetWizard = () => {
        setData({ services: [], date: null, time: null });
        setStep('service');
    };

    if (!mounted || !isLoaded) {
        return (
            <div className="w-full max-w-md mx-auto p-12 text-center">
                <div className="animate-pulse flex flex-col items-center gap-4">
                    <div className="w-12 h-12 rounded-full border-2 border-stone-100 border-t-[#C5A02E] animate-spin"></div>
                    <p className="text-stone-400 text-xs font-bold uppercase tracking-widest">{t('common.loading') || 'Cargando Servicios...'}</p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full max-w-md mx-auto animate-in fade-in duration-300">
            <Card key={step} className="overflow-hidden">
                {step === 'service' && (
                    <ServiceSelection onContinue={handleServicesContinue} initialSelected={data.services} />
                )}

                {step === 'date' && (
                    <Calendar
                        onSelect={handleDateSelect}
                        onBack={() => setStep('service')}
                        currentServiceDuration={totalDuration}
                        stepLabel={`${t('common.step')} 2 ${t('common.of')} 3`}
                    />
                )}

                {step === 'contact' && (
                    <ContactForm
                        onSubmit={handleContactSubmit}
                        onBack={() => setStep('date')}
                    />
                )}

                {step === 'done' && (
                    <div className="text-center space-y-6 py-6">
                        <div className="mx-auto w-14 h-14 rounded-full bg-[#C5A02E]/10 text-[#C5A02E] flex items-center justify-center text-2xl">✓</div>
                        <div>
                            <h2 className="text-2xl font-serif text-stone-800">{t('booking_multi.done_title')}</h2>
                            <p className="text-stone-500 mt-2 text-sm">{t('booking_multi.done_text')}</p>
                        </div>
                        <Button fullWidth variant="goldOutline" onClick={resetWizard}>
                            {t('booking_multi.new_booking')}
                        </Button>
                    </div>
                )}
            </Card>

            {/* Progress Indicators (Minimalist) */}
            {step !== 'done' && (
                <div className="flex justify-center gap-2 mt-8">
                    <div className={`h-0.5 transition-all duration-300 ${step === 'service' ? 'w-8 bg-stone-800' : 'w-4 bg-stone-200'}`} />
                    <div className={`h-0.5 transition-all duration-300 ${step === 'date' ? 'w-8 bg-stone-800' : 'w-4 bg-stone-200'}`} />
                    <div className={`h-0.5 transition-all duration-300 ${step === 'contact' ? 'w-8 bg-stone-800' : 'w-4 bg-stone-200'}`} />
                </div>
            )}
        </div>
    );
}
