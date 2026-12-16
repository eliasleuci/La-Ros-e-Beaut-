import { useConfig, Booking } from '@/context/ConfigContext';
import { describeScheduleConflict, findOverlappingBookings, isSlotFree } from '@/utils/booking-helpers';

interface SlotToCheck {
    dateStr: string;
    time: string;
    durationMinutes: number;
    excludeIds?: string[];
}

/**
 * Relee de la base los turnos del día justo antes de guardar y dice con cuáles choca el horario.
 * Si no se pudo releer, usa los que ya están en pantalla.
 */
export function useFreshConflict() {
    const { bookings, services, team, professionalBlocks, refreshDay } = useConfig();

    return async ({ dateStr, time, durationMinutes, excludeIds = [] }: SlotToCheck): Promise<{ overlapping: Booking[]; message: string } | null> => {
        const day = (await refreshDay(dateStr)) ?? bookings;
        const ctx = { bookings: day, services, team, professionalBlocks, timeBlocks: [] };
        if (isSlotFree(dateStr, time, durationMinutes, ctx, excludeIds)) return null;
        const overlapping = findOverlappingBookings(dateStr, time, durationMinutes, day, services, excludeIds);
        return { overlapping, message: describeScheduleConflict(overlapping) };
    };
}
