import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
    getDaysInMonth,
    getFirstDayOfMonth,
    isSameDay,
    isPastDate,
    isWeekend,
    isSpanishHoliday,
    toSpainDateString,
    getSpainNow,
    getSlotsForDate,
    minutesFromMidnight
} from '@/utils/date-helpers';
import { formatDurationLabel, getSpainNowParts, groupBookingsByDate, isSlotFree } from '@/utils/booking-helpers';
import { useConfig } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { btnDark } from '@/components/site/styles';

interface CalendarProps {
    onSelect: (date: Date, time: string) => void;
    onBack: () => void;
    /** Duración total en minutos de lo que se quiere reservar. */
    currentServiceDuration?: number;
    /** Turnos que no cuentan como ocupados (los de la propia cita, al modificarla). */
    excludeBookingIds?: string[];
    /** Texto del paso ("Paso 2 de 3"); si no se pasa, no se muestra. */
    stepLabel?: string;
    /** Avisa el día y la hora marcados, antes de confirmar (para el resumen "Tu cita"). */
    onSelectionChange?: (date: Date | null, time: string | null) => void;
}

export function Calendar({ onSelect, onBack, currentServiceDuration = 30, excludeBookingIds = [], stepLabel, onSelectionChange }: CalendarProps) {
    const { t } = useLanguage();
    const { blockedDates, timeBlocks, bookings, services, team, professionalBlocks, bookingsLoaded, bookingsLoadError } = useConfig();
    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [selectedTime, setSelectedTime] = useState<string | null>(null);
    const slotsRef = useRef<HTMLDivElement>(null);

    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const daysInMonth = getDaysInMonth(year, month);
    const firstDay = getFirstDayOfMonth(year, month);

    const bookingsByDate = useMemo(() => groupBookingsByDate(bookings), [bookings]);
    const excludeKey = excludeBookingIds.join(',');
    const exclude = useMemo(() => (excludeKey ? excludeKey.split(',') : []), [excludeKey]);

    /** Horarios libres de un día para la duración pedida (vacío si el día está cerrado o completo). */
    const getFreeSlots = useCallback((date: Date): string[] => {
        const dateStr = toSpainDateString(date);
        if (isPastDate(date) || isWeekend(date) || isSpanishHoliday(date) || blockedDates.includes(dateStr)) return [];
        const now = getSpainNowParts();
        const ctx = {
            bookings: bookingsByDate.get(dateStr) || [],
            services, team, professionalBlocks, timeBlocks
        };
        return getSlotsForDate(date).filter(time => {
            if (dateStr === now.dateStr && minutesFromMidnight(time) <= now.minutes) return false;
            return isSlotFree(dateStr, time, currentServiceDuration, ctx, exclude);
        });
    }, [bookingsByDate, services, team, professionalBlocks, timeBlocks, blockedDates, currentServiceDuration, exclude]);

    /** Días del mes visible sin ningún horario libre para la duración pedida. */
    const fullDays = useMemo(() => {
        const y = currentDate.getFullYear();
        const m = currentDate.getMonth();
        const set = new Set<number>();
        for (let day = 1; day <= getDaysInMonth(y, m); day++) {
            if (getFreeSlots(new Date(y, m, day)).length === 0) set.add(day);
        }
        return set;
    }, [getFreeSlots, currentDate]);

    const select = (date: Date | null, time: string | null) => {
        setSelectedDate(date);
        setSelectedTime(time);
        onSelectionChange?.(date, time);
    };

    const handlePrevMonth = () => {
        setCurrentDate(new Date(year, month - 1, 1));
        select(null, null);
    };

    const handleNextMonth = () => {
        setCurrentDate(new Date(year, month + 1, 1));
        select(null, null);
    };

    const handleDateClick = (day: number) => {
        const date = new Date(year, month, day);
        const dateStr = toSpainDateString(date);

        if (isPastDate(date) || isWeekend(date) || isSpanishHoliday(date) || blockedDates.includes(dateStr)) return;
        if (fullDays.has(day)) return;

        select(date, null);
        // En pantallas angostas las horas quedan debajo del mes: acercarlas a la vista.
        requestAnimationFrame(() => slotsRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    };

    const freeSlotsForSelected = selectedDate ? getFreeSlots(selectedDate) : [];
    // Si los turnos se actualizaron y el horario elegido ya no está libre, no se puede confirmar.
    const selectedTimeStillFree = !!selectedTime && freeSlotsForSelected.includes(selectedTime);

    const handleConfirm = () => {
        if (selectedDate && selectedTime && selectedTimeStillFree) {
            onSelect(selectedDate, selectedTime);
        }
    };

    const slotsTitle = selectedDate
        ? t('calendar.slots_for')
            .replace('{day}', selectedDate.getDate().toString())
            .replace('{month}', t(`months.${selectedDate.getMonth()}`))
        : '';

    return (
        <div className="@container space-y-6">
            <div className="flex items-center justify-between">
                <button type="button" onClick={onBack} className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-stone-500 transition-colors hover:text-stone-800">
                    <span className="text-base leading-none" aria-hidden>←</span> {t('common.back')}
                </button>
                {stepLabel && (
                    <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold-600">{stepLabel}</span>
                )}
            </div>

            <div>
                <h2 className="font-serif text-2xl text-stone-800 md:text-3xl">{t('calendar.title')}</h2>
                <p className="mt-1.5 text-sm text-stone-500">
                    {t('booking_multi.total_duration')}: <span className="font-semibold text-stone-700">{formatDurationLabel(currentServiceDuration)}</span>
                </p>
            </div>

            {/* Hasta tener todos los turnos no se muestra disponibilidad (se vería todo libre). */}
            {!bookingsLoaded ? (
                <div className="py-16 text-center">
                    {bookingsLoadError ? (
                        <p className="text-sm text-stone-500">{t('booking_multi.load_error')}</p>
                    ) : (
                        <div className="flex flex-col items-center gap-4">
                            <div className="h-10 w-10 animate-spin rounded-full border-2 border-stone-100 border-t-gold-500" />
                            <p className="text-xs font-bold uppercase tracking-widest text-stone-400">{t('booking_multi.loading_availability')}</p>
                        </div>
                    )}
                </div>
            ) : (
            <div className="grid items-start gap-6 @min-[40rem]:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] @min-[40rem]:gap-8">
                {/* Mes */}
                <div className="rounded-2xl border border-stone-200/80 p-3 sm:p-4">
                    <div className="mb-2 flex items-center justify-between">
                        <button type="button" onClick={handlePrevMonth} className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 transition-all hover:bg-cream-100 hover:text-gold-600">←</button>
                        <h3 className="font-serif text-lg text-stone-800">
                            {t(`months.${month}`)} {year}
                        </h3>
                        <button type="button" onClick={handleNextMonth} className="flex h-9 w-9 items-center justify-center rounded-full text-stone-500 transition-all hover:bg-cream-100 hover:text-gold-600">→</button>
                    </div>

                    <div className="grid grid-cols-7 gap-y-1 text-center">
                        {[0, 1, 2, 3, 4, 5, 6].map(d => (
                            <div key={d} className="py-2 text-[10px] font-bold uppercase tracking-widest text-stone-400">
                                {t(`days.${d}`)}
                            </div>
                        ))}
                        {Array.from({ length: firstDay }).map((_, i) => (
                            <div key={`empty-${i}`} />
                        ))}
                        {Array.from({ length: daysInMonth }).map((_, i) => {
                            const day = i + 1;
                            const date = new Date(year, month, day);
                            const dateStr = toSpainDateString(date);
                            const isSelected = selectedDate && isSameDay(date, selectedDate);
                            const isPast = isPastDate(date);
                            const isWknd = isWeekend(date);
                            const isHoliday = isSpanishHoliday(date);
                            const isBlocked = blockedDates.includes(dateStr);
                            const isToday = isSameDay(date, getSpainNow());
                            const isFull = !isPast && !isWknd && !isHoliday && !isBlocked && fullDays.has(day);
                            const isDisabled = isPast || isWknd || isHoliday || isBlocked || isFull;
                            const isClosed = !isPast && (isWknd || isHoliday);

                            return (
                                <button
                                    key={day}
                                    type="button"
                                    onClick={() => handleDateClick(day)}
                                    disabled={isDisabled}
                                    title={isFull ? t('booking_multi.day_full') : isClosed ? t('calendar.closed') : undefined}
                                    className={`relative mx-auto flex aspect-square w-full max-w-10 items-center justify-center rounded-full text-sm transition-all duration-200
                                        ${isSelected ? 'bg-stone-800 font-semibold text-cream-50 shadow-md' : ''}
                                        ${!isSelected && !isDisabled ? 'font-medium text-stone-700 hover:bg-gold-500/10 hover:text-gold-600' : ''}
                                        ${isDisabled ? 'cursor-not-allowed text-stone-300' : ''}
                                        ${isFull ? 'line-through decoration-stone-300' : ''}
                                        ${isToday && !isSelected && !isDisabled ? 'ring-1 ring-gold-500/50 text-gold-600' : ''}
                                    `}
                                >
                                    {day}
                                    {isClosed && (
                                        <span className="absolute -bottom-0.5 text-[7px] font-bold uppercase tracking-tighter text-stone-300">
                                            {t('calendar.closed')}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                    </div>
                </div>

                {/* Horas libres del día elegido */}
                <div ref={slotsRef} className="scroll-mt-24">
                    {!selectedDate ? (
                        <div className="flex min-h-[7rem] items-center justify-center rounded-2xl border border-dashed border-stone-300 p-6 text-center">
                            <p className="text-sm text-stone-500">{t('site.pick_day')}</p>
                        </div>
                    ) : (
                        <div className="animate-in fade-in duration-300">
                            <h4 className="font-serif text-lg text-stone-800">{slotsTitle}</h4>
                            {freeSlotsForSelected.length === 0 ? (
                                <p className="mt-3 text-sm text-stone-500">{t('booking_multi.day_full')}</p>
                            ) : (
                                <div className="mt-4 grid grid-cols-3 gap-2 @md:grid-cols-4 @min-[40rem]:grid-cols-3">
                                    {freeSlotsForSelected.map(time => (
                                        <button
                                            key={time}
                                            type="button"
                                            onClick={() => select(selectedDate, time)}
                                            aria-pressed={selectedTime === time}
                                            className={`rounded-xl border px-2 py-3 text-sm font-medium transition-all duration-200
                                                ${selectedTime === time
                                                    ? 'border-stone-800 bg-stone-800 text-cream-50 shadow-md'
                                                    : 'border-stone-200 text-stone-700 hover:border-gold-500/60 hover:bg-gold-500/5 hover:text-gold-600'}
                                            `}
                                        >
                                            {time}
                                        </button>
                                    ))}
                                </div>
                            )}
                            <p className="mt-4 text-xs leading-relaxed text-stone-400">{t('site.only_free_slots')}</p>
                        </div>
                    )}
                </div>
            </div>
            )}

            <button
                type="button"
                className={`${btnDark} w-full`}
                disabled={!selectedDate || !selectedTimeStillFree}
                onClick={handleConfirm}
            >
                {t('common.confirm')}
            </button>
        </div>
    );
}
