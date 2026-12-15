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

/** Servicio de la lista que corresponde a un turno (por id o, si no, por nombre). */
export function findBookingService(booking: Pick<Booking, 'serviceId' | 'serviceName'>, services: Service[]): Service | undefined {
    return services.find(s => s.id === booking.serviceId)
        || services.find(s => s.name.toLowerCase() === booking.serviceName?.toLowerCase());
}

/**
 * Duración en minutos de un turno existente:
 * 1. la duración guardada en el propio turno (si la tiene),
 * 2. si no, la de su servicio,
 * 3. si no, 30 min.
 */
export function getBookingDuration(
    booking: Pick<Booking, 'serviceId' | 'serviceName'> & { durationMinutes?: number | null },
    services: Service[]
): number {
    if (booking.durationMinutes && booking.durationMinutes > 0) return booking.durationMinutes;
    const service = findBookingService(booking, services);
    const minutes = service ? parseDuration(service.duration) : 0;
    return minutes > 0 ? minutes : DEFAULT_BOOKING_MINUTES;
}

/** true si el turno no tiene duración propia ni un servicio reconocible (cuenta como 30 min). */
export function hasUnknownDuration(
    booking: Pick<Booking, 'serviceId' | 'serviceName'> & { durationMinutes?: number | null },
    services: Service[]
): boolean {
    if (booking.durationMinutes && booking.durationMinutes > 0) return false;
    const service = findBookingService(booking, services);
    return !service || parseDuration(service.duration) <= 0;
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

/**
 * Turnos activos que se superponen con [time, time + duración) ese día.
 * Se usa en el admin para explicar el aviso de sobreturno.
 */
export function findOverlappingBookings(
    dateStr: string,
    time: string,
    durationMinutes: number,
    bookings: Booking[],
    services: Service[],
    excludeIds: string[] = []
): Booking[] {
    const start = minutesFromMidnight(time);
    const end = start + durationMinutes;
    return bookings
        .filter(b => b.date.startsWith(dateStr) && isActiveBooking(b) && !excludeIds.includes(b.id))
        .filter(b => {
            const bStart = minutesFromMidnight(b.time);
            const bEnd = bStart + getBookingDuration(b, services);
            return bStart < end && bEnd > start;
        })
        .sort((a, b) => minutesFromMidnight(a.time) - minutesFromMidnight(b.time));
}

// ─── Hora de España (con horario de verano) ─────────────────────────────

/** Diferencia en minutos entre la hora de España y UTC en un instante dado (+60 invierno, +120 verano). */
/** Texto (admin) del aviso de sobreturno, con los turnos con los que choca. */
export function describeScheduleConflict(overlapping: Booking[]): string {
    if (overlapping.length === 0) {
        return 'Este horario termina después del cierre (20:00) o no hay profesionales disponibles ese día. ¿Agendar igual?';
    }
    const list = overlapping.slice(0, 3).map(b => `${b.time} ${b.serviceName.trim()} (${b.clientName.trim()})`).join(', ');
    const more = overlapping.length > 3 ? ` y ${overlapping.length - 3} más` : '';
    return `Se superpone con: ${list}${more}. ¿Agendar como sobreturno?`;
}

function spainOffsetMinutes(utcMs: number): number {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Madrid',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(utcMs));
    const get = (type: string) => parseInt(parts.find(p => p.type === type)?.value || '0', 10);
    const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
    return Math.round((asUtc - utcMs) / 60000);
}

/** Instante (ms UTC) que corresponde a una fecha y hora de reloj en España. */
export function spainWallTimeToUtcMs(dateStr: string, time: string): number {
    const [y, m, d] = dateStr.slice(0, 10).split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    const naive = Date.UTC(y, m - 1, d, h, mi);
    let utc = naive - spainOffsetMinutes(naive) * 60000;
    utc = naive - spainOffsetMinutes(utc) * 60000; // segunda pasada: corrige el día del cambio de hora
    return utc;
}

/** Minutos que faltan (negativo si ya pasó) para una fecha y hora de España. */
export function minutesUntilSpain(dateStr: string, time: string, now: Date = new Date()): number {
    return (spainWallTimeToUtcMs(dateStr, time) - now.getTime()) / 60000;
}

/** Anticipación mínima para que la clienta modifique o cancele su cita desde el link. */
export const CLIENT_CHANGE_MIN_HOURS = 24;

export function canClientChange(dateStr: string, time: string, now: Date = new Date()): boolean {
    return minutesUntilSpain(dateStr, time, now) >= CLIENT_CHANGE_MIN_HOURS * 60;
}

// ─── Citas (grupo de turnos de una misma reserva) ───────────────────────

/**
 * Turnos que forman la misma cita que `root`, dentro de `candidates`.
 * - Si el turno tiene group_id: los del mismo group_id.
 * - Si no (turnos anteriores): mismo teléfono + misma fecha + mismo created_at, que solo
 *   coincide en filas insertadas juntas. Nunca puede incluir turnos de otra persona.
 * Devuelve la cita ordenada por hora.
 */
export function findAppointmentGroup(root: Booking, candidates: Booking[]): Booking[] {
    const sameGroup = root.groupId
        ? candidates.filter(b => b.groupId === root.groupId)
        : candidates.filter(b =>
            !b.groupId &&
            b.clientPhone === root.clientPhone &&
            b.date.slice(0, 10) === root.date.slice(0, 10) &&
            !!b.createdAt && b.createdAt === root.createdAt
        );
    const list = sameGroup.some(b => b.id === root.id) ? sameGroup : [root, ...sameGroup];
    return [...list].sort((a, b) =>
        a.date.slice(0, 10).localeCompare(b.date.slice(0, 10)) || minutesFromMidnight(a.time) - minutesFromMidnight(b.time));
}

/** Duración total de una cita (suma de la duración de cada turno). */
export function getAppointmentDuration(group: Booking[], services: Service[]): number {
    return group.reduce((sum, b) => sum + getBookingDuration(b, services), 0);
}

/** Horarios de inicio encadenados a partir de una lista de duraciones. */
export function chainDurations(durations: number[], startTime: string): string[] {
    let cursor = minutesFromMidnight(startTime);
    return durations.map(d => {
        const time = minutesToTime(cursor);
        cursor += d;
        return time;
    });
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
