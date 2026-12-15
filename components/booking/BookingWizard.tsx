"use client";

import React, { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ServiceSelection, Service } from './ServiceSelection';
import { Calendar } from './Calendar';
import { ContactForm } from './ContactForm';
import { createWhatsAppLink } from '@/utils/whatsapp';
import { useConfig, Booking } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { minutesFromMidnight, toSpainDateString, isWeekend } from '@/utils/date-helpers';
import {
    chainServices,
    getServicePrice,
    getTotalDuration,
    isSlotFree,
    minutesToTime,
    pickProfessional
} from '@/utils/booking-helpers';

type Step = 'service' | 'date' | 'contact' | 'done';

export function BookingWizard() {
    const { t, language } = useLanguage();
    const {
        businessPhone, addBookings, fetchBookingsForDate, team, professionalBlocks, timeBlocks, isLoaded, services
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

        // 1. Releer de la base los turnos de ese día: otra clienta pudo reservar mientras tanto.
        const freshDayBookings = await fetchBookingsForDate(dateStr);
        if (!freshDayBookings) {
            alert(t('booking_multi.verify_error'));
            return;
        }

        // 2. Verificar de nuevo que TODO el rango siga libre y elegir un profesional libre.
        //    Si no hay lugar, no se guarda nada.
        const ctx = { bookings: freshDayBookings, services, team, professionalBlocks, timeBlocks };
        const professional = isSlotFree(dateStr, startTime, totalDuration, ctx)
            ? pickProfessional(dateStr, startTime, totalDuration, ctx)
            : null;

        if (!professional) {
            alert(t('booking_multi.slot_taken'));
            setData(prev => ({ ...prev, time: null }));
            setStep('date');
            return;
        }

        // 3. Un turno por servicio, encadenados y con el mismo profesional; se guardan todos juntos.
        const createdAt = new Date().toISOString();
        const newBookings: Booking[] = chainServices(data.services, startTime).map(({ service, time }) => ({
            id: crypto.randomUUID(),
            clientName: name,
            clientPhone: phone,
            serviceId: service.id,
            serviceName: service.name,
            date: `${dateStr}T${time}:00+01:00`,
            time,
            createdAt,
            status: 'pending',
            professionalId: professional.id,
            price: getServicePrice(service),
            paymentMethod
        }));

        const saved = await addBookings(newBookings);
        if (!saved) return;

        // 4. WhatsApp al negocio
        const link = createWhatsAppLink(businessPhone, {
            service: data.services.map(s => s.name).join(' + '),
            date: data.date,
            time: startTime,
            endTime: data.services.length > 1
                ? minutesToTime(minutesFromMidnight(startTime) + totalDuration)
                : undefined,
            clientName: name,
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
