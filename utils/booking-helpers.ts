/**
 * Reglas de reserva compartidas por el flujo público de reservas.
 *
 * Todo lo que decide si un horario está libre o a qué profesional se asigna
 * vive acá, para que el calendario, la verificación al guardar y la
 * modificación de turnos usen exactamente la misma lógica.
 */
import { minutesFromMidnight, parseDuration } from './date-helpers';
import type { Service } from '@/components/booking/ServiceSelection';
import type { Booking, ProfessionalBlock, TeamMember, TimeBlock } from '@/context/ConfigContext';

/** Duración que ocupa un bloqueo manual de horario (los bloqueos se crean por franjas de 30 min). */
const TIME_BLOCK_MINUTES = 30;

/** Duración por defecto cuando no se encuentra el servicio de un turno (igual que checkAvailability). */
const DEFAULT_BOOKING_MINUTES = 30;

/** Un turno ocupa lugar salvo que esté marcado como ausente o cancelado. */
export function isActiveBooking(booking: Pick<Booking, 'status'>): boolean {
    const status = booking.status as string;
    return status !== 'absent' && status !== 'cancelled';
}

/** Duración en minutos de un turno existente, buscando su servicio por id o, si no, por nombre. */
export function getBookingDuration(booking: Pick<Booking, 'serviceId' | 'serviceName'>, services: Service[]): number {
    const service = services.find(s => s.id === booking.serviceId)
        || services.find(s => s.name.toLowerCase() === booking.serviceName?.toLowerCase());
    return service ? parseDuration(service.duration) : DEFAULT_BOOKING_MINUTES;
}

/** Suma de duraciones de una lista de servicios. */
export function getTotalDuration(services: Service[]): number {
    return services.reduce((sum, s) => sum + parseDuration(s.duration), 0);
}

/** Precio que paga la clienta por un servicio (promo si existe). */
export function getServicePrice(service: Service): number {
    return service.promo_price || service.price;
}

export function minutesToTime(totalMinutes: number): string {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}`;
}

/** "45 min", "2 h", "1 h 30 min" */
export function formatDurationLabel(totalMinutes: number): string {
    const h = Math.floor(totalMinutes / 60);
    const m = totalMinutes % 60;
    if (h === 0) return `${m} min`;
    if (m === 0) return `${h} h`;
    return `${h} h ${m} min`;
}

/** ¿Algún bloqueo manual de horario cae dentro de [inicio, inicio + duración)? */
export function isRangeTimeBlocked(dateStr: string, startTime: string, durationMinutes: number, timeBlocks: TimeBlock[]): boolean {
    const start = minutesFromMidnight(startTime);
    const end = start + durationMinutes;
    return timeBlocks.some(block => {
        if (block.date !== dateStr) return false;
        const blockStart = minutesFromMidnight(block.time);
        const blockEnd = blockStart + TIME_BLOCK_MINUTES;
        return blockStart < end && blockEnd > start;
    });
}

export interface AvailabilityContext {
    bookings: Booking[];
    services: Service[];
    team: TeamMember[];
    professionalBlocks: ProfessionalBlock[];
    timeBlocks: TimeBlock[];
}

const CLOSING_MINUTES = 20 * 60;
const SAMPLE_STEP_MINUTES = 15;

/**
 * ¿Se puede reservar [time, time + duración) ese día?
 *
 * Mismas reglas que `checkAvailability` (capacidad = profesionales que trabajan ese día,
 * cierre a las 20:00 evaluado igual que hoy), pero la ocupación se revisa además en el
 * inicio exacto de cada turno existente dentro del rango. Con citas encadenadas un turno
 * puede empezar a las 10:25 y el muestreo cada 15 min no lo vería. Nunca es más
 * permisiva que `checkAvailability`.
 *
 * También respeta los bloqueos manuales de horario en todo el rango.
 * `excludeIds`: turnos que no cuentan como ocupados (los propios, al modificar una cita).
 */
export function isSlotFree(
    dateStr: string,
    time: string,
    durationMinutes: number,
    ctx: AvailabilityContext,
    excludeIds: string[] = []
): boolean {
    if (durationMinutes <= 0) return false;
    if (isRangeTimeBlocked(dateStr, time, durationMinutes, ctx.timeBlocks)) return false;

    const blockedPros = new Set(
        ctx.professionalBlocks.filter(b => b.date === dateStr).map(b => b.professionalId)
    );
    const capacity = ctx.team.filter(m => !blockedPros.has(m.id)).length;
    if (capacity === 0) return false;

    const reqStart = minutesFromMidnight(time);
    const reqEnd = reqStart + durationMinutes;

    const dayBookings = ctx.bookings
        .filter(b => b.date.startsWith(dateStr) && isActiveBooking(b) && !excludeIds.includes(b.id))
        .map(b => {
            const start = minutesFromMidnight(b.time);
            return { start, end: start + getBookingDuration(b, ctx.services) };
        });

    // Puntos de control: el muestreo de siempre + el inicio de cada turno dentro del rango.
    const samplePoints: number[] = [];
    for (let t = reqStart; t < reqEnd; t += SAMPLE_STEP_MINUTES) samplePoints.push(t);
    if (samplePoints.some(t => t >= CLOSING_MINUTES)) return false;

    const checkPoints = new Set(samplePoints);
    dayBookings.forEach(b => {
        if (b.start > reqStart && b.start < reqEnd) checkPoints.add(b.start);
    });

    for (const t of checkPoints) {
        const occupied = dayBookings.filter(b => t >= b.start && t < b.end).length;
        if (occupied >= capacity) return false;
    }
    return true;
}

/**
 * Elige un profesional que trabaje ese día y esté libre durante todo el rango.
 * Devuelve null si no hay nadie libre: en ese caso NO se debe guardar el turno.
 */
export function pickProfessional(
    dateStr: string,
    startTime: string,
    durationMinutes: number,
    ctx: AvailabilityContext,
    excludeIds: string[] = []
): TeamMember | null {
    const reqStart = minutesFromMidnight(startTime);
    const reqEnd = reqStart + durationMinutes;

    const working = ctx.team.filter(pro =>
        !ctx.professionalBlocks.some(block => block.professionalId === pro.id && block.date === dateStr)
    );

    const busyIds = new Set(
        ctx.bookings
            .filter(b => b.date.startsWith(dateStr) && isActiveBooking(b) && !excludeIds.includes(b.id))
            .filter(b => {
                const bStart = minutesFromMidnight(b.time);
                const bEnd = bStart + getBookingDuration(b, ctx.services);
                return reqStart < bEnd && reqEnd > bStart;
            })
            .map(b => b.professionalId)
            .filter((id): id is string => !!id)
    );

    const free = working.filter(pro => !busyIds.has(pro.id));
    if (free.length === 0) return null;
    return free[Math.floor(Math.random() * free.length)];
}

/** Fecha (YYYY-MM-DD) y minutos desde medianoche, ahora mismo en hora de España. */
export function getSpainNowParts(now: Date = new Date()): { dateStr: string; minutes: number } {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(now);
    const get = (type: string) => parts.find(p => p.type === type)?.value || '00';
    return {
        dateStr: `${get('year')}-${get('month')}-${get('day')}`,
        minutes: parseInt(get('hour'), 10) * 60 + parseInt(get('minute'), 10)
    };
}

/** Agrupa turnos por fecha (YYYY-MM-DD) para no recorrer toda la lista en cada día del calendario. */
export function groupBookingsByDate(bookings: Booking[]): Map<string, Booking[]> {
    const map = new Map<string, Booking[]>();
    bookings.forEach(b => {
        const key = b.date.slice(0, 10);
        const list = map.get(key);
        if (list) list.push(b); else map.set(key, [b]);
    });
    return map;
}

/** Horarios de inicio encadenados: cada servicio empieza cuando termina el anterior. */
export function chainServices(services: Service[], startTime: string): Array<{ service: Service; time: string }> {
    let cursor = minutesFromMidnight(startTime);
    return services.map(service => {
        const time = minutesToTime(cursor);
        cursor += parseDuration(service.duration);
        return { service, time };
    });
}
