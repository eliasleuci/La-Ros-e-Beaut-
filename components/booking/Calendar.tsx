import React, { useCallback, useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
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

interface CalendarProps {
    onSelect: (date: Date, time: string) => void;
    onBack: () => void;
    /** Duración total en minutos de lo que se quiere reservar. */
    currentServiceDuration?: number;
    /** Turnos que no cuentan como ocupados (los de la propia cita, al modificarla). */
    excludeBookingIds?: string[];
    /** Texto del paso ("Paso 2 de 3"); si no se pasa, no se muestra. */
    stepLabel?: string;
}

export function Calendar({ onSelect, onBack, currentServiceDuration = 30, excludeBookingIds = [], stepLabel }: CalendarProps) {
    const { t } = useLanguage();
    const { blockedDates, timeBlocks, bookings, services, team, professionalBlocks, bookingsLoaded, bookingsLoadError } = useConfig();
    const [currentDate, setCurrentDate] = useState(new Date());
    const [selectedDate, setSelectedDate] = useState<Date | null>(null);
    const [selectedTime, setSelectedTime] = useState<string | null>(null);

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

    const handlePrevMonth = () => {
        setCurrentDate(new Date(year, month - 1, 1));
        setSelectedDate(null);
        setSelectedTime(null);
    };

    const handleNextMonth = () => {
        setCurrentDate(new Date(year, month + 1, 1));
        setSelectedDate(null);
        setSelectedTime(null);
    };

    const handleDateClick = (day: number) => {
        const date = new Date(year, month, day);
        const dateStr = toSpainDateString(date);

        if (isPastDate(date) || isWeekend(date) || isSpanishHoliday(date) || blockedDates.includes(dateStr)) return;
        if (fullDays.has(day)) return;

        setSelectedDate(date);
        setSelectedTime(null);
    };

    const freeSlotsForSelected = selectedDate ? getFreeSlots(selectedDate) : [];
    // Si los turnos se actualizaron y el horario elegido ya no está libre, no se puede confirmar.
    const selectedTimeStillFree = !!selectedTime && freeSlotsForSelected.includes(selectedTime);

    const handleConfirm = () => {
        if (selectedDate && selectedTime && selectedTimeStillFree) {
            onSelect(selectedDate, selectedTime);
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between mb-8">
                <button onClick={onBack} className="text-sm text-stone-500 hover:text-stone-800 flex items-center gap-2 transition-colors">
                    <span className="text-xl">←</span> {t('common.back')}
                </button>
                {stepLabel && (
                    <span className="text-xs font-bold tracking-widest text-[#C5A02E] uppercase">{stepLabel}</span>
                )}
            </div>

            <div className="text-center mb-8">
                <h2 className="text-3xl font-bold text-stone-800 font-serif">{t('calendar.title')}</h2>
                <p className="text-stone-500 mt-2 font-light">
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
                            <div className="w-10 h-10 rounded-full border-2 border-stone-100 border-t-[#C5A02E] animate-spin" />
                            <p className="text-stone-400 text-xs font-bold uppercase tracking-widest">{t('booking_multi.loading_availability')}</p>
                        </div>
                    )}
                </div>
            ) : (
            <>
            {/* Calendar Navigation */}
            <div className="flex items-center justify-between px-4 mb-6">
                <button onClick={handlePrevMonth} className="p-2 hover:bg-stone-100 rounded-full text-stone-500 hover:text-[#C5A02E] transition-all">←</button>
                <h3 className="font-serif font-bold text-xl text-stone-800 tracking-wide">
                    {t(`months.${month}`)} {year}
                </h3>
                <button onClick={handleNextMonth} className="p-2 hover:bg-stone-100 rounded-full text-stone-500 hover:text-[#C5A02E] transition-all">→</button>
            </div>

            {/* Calendar Grid */}
            <div className="grid grid-cols-7 gap-1 text-center mb-8">
                {[0, 1, 2, 3, 4, 5, 6].map(d => (
                    <div key={d} className="text-[10px] font-bold text-stone-400 py-3 uppercase tracking-widest">
                        {t(`days.${d}`)}
                    </div>
                ))}
                {Array.from({ length: firstDay }).map((_, i) => (
                    <div key={`empty-${i}`} className="p-2" />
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

                    return (
                        <button
                            key={day}
                            onClick={() => handleDateClick(day)}
                            disabled={isDisabled}
                            title={isFull ? t('booking_multi.day_full') : undefined}
                            className={`
                            h-10 w-10 mx-auto flex items-center justify-center text-sm font-medium rounded-full transition-all duration-300 relative
                            ${isSelected ? 'bg-[#C5A02E] text-white shadow-md scale-105' : ''}
                            ${!isSelected && !isDisabled ? 'hover:bg-[#C5A02E]/10 text-stone-600 hover:text-[#C5A02E]' : ''}
                            ${isDisabled && !isWknd ? 'text-stone-300 cursor-not-allowed opacity-50' : ''}
                            ${isWknd ? 'bg-rose-50/50 text-rose-300 cursor-not-allowed' : ''}
                            ${isToday && !isSelected && !isDisabled ? 'border border-[#C5A02E]/40 text-[#C5A02E]' : ''}
                        `}
                        >
                            {day}
                            {(isWknd || isHoliday) && (
                                <span className="absolute -bottom-1 text-[8px] font-bold text-rose-200 uppercase tracking-tighter">
                                    {t('calendar.closed')}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Time Slots */}
            {selectedDate && (
                <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 bg-white/50 p-6 rounded-2xl border border-stone-100">
                    <h4 className="font-serif font-bold text-stone-800 mb-4 text-center">
                        {t('calendar.slots_for')
                            .replace('{day}', selectedDate.getDate().toString())
                            .replace('{month}', t(`months.${selectedDate.getMonth()}`))}
                    </h4>
                    {freeSlotsForSelected.length === 0 && (
                        <p className="text-center text-sm text-stone-400">{t('booking_multi.day_full')}</p>
                    )}
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                        {freeSlotsForSelected.map(time => (
                            <button
                                key={time}
                                onClick={() => setSelectedTime(time)}
                                className={`
                            py-3 px-2 rounded-lg text-sm font-medium border transition-all duration-300
                                ${selectedTime === time
                                        ? 'bg-[#C5A02E] text-white border-[#C5A02E] shadow-md'
                                        : 'border-stone-200 text-stone-600 hover:border-[#C5A02E]/60 hover:bg-[#C5A02E]/5 hover:text-[#C5A02E]'}
                        `}
                            >
                                {time}
                            </button>
                        ))}
                    </div>
                </div>
            )}

            </>
            )}

            <div className="pt-4">
                <Button
                    fullWidth
                    disabled={!selectedDate || !selectedTimeStillFree}
                    onClick={handleConfirm}
                >
                    {t('common.confirm')}
                </Button>
            </div>
        </div>
    );
}
