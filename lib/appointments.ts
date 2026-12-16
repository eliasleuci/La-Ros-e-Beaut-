/**
 * Acceso a datos de turnos y citas.
 *
 * Reglas que cumple toda operación que crea o mueve turnos:
 * 1. Justo antes de guardar se vuelven a leer de la base los turnos del día y los bloqueos
 *    (horas, día libre, día cerrado) y se verifica de nuevo el horario: otra clienta pudo
 *    tomarlo, o la dueña pudo bloquearlo, mientras la página estaba abierta.
 * 2. Si no hay lugar o no hay profesional libre, no se guarda nada.
 * 3. Todo se guarda en UNA sola operación (insert / upsert / update), así una cita
 *    nunca queda a medio guardar o a medio mover.
 * 4. Después de guardar se relee el día: si otra persona guardó un turno que se superpone en el
 *    mismo instante, esta operación cede el lugar (borra lo que acaba de crear o devuelve la cita
 *    a como estaba). Así dos guardados simultáneos nunca quedan los dos: como mucho ceden ambos.
 *
 * Las funciones reciben el cliente de Supabase como parámetro para poder probarlas.
 */
import type { Booking, ProfessionalBlock, TeamMember, TimeBlock } from '@/context/ConfigContext';
import type { Service } from '@/components/booking/ServiceSelection';
import {
    canClientChange,
    chainDurations,
    findAppointmentGroup,
    getBookingDuration,
    getServicePrice,
    isActiveBooking,
    isSlotFree,
    minutesUntilSpain,
    pickProfessional,
} from '@/utils/booking-helpers';
import { parseDuration } from '@/utils/date-helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Subconjunto del cliente de Supabase que se usa acá. */
export type DbClient = { from: (table: string) => any };
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * Qué soporta la tabla `bookings`.
 * `extended` = se corrió el SQL de reservas v2 (columnas duration_minutes, group_id,
 * modified_by_client y estado "cancelled"). Sin él la app funciona como antes.
 */
export interface BookingCaps {
    extended: boolean;
}

export const LEGACY_CAPS: BookingCaps = { extended: false };

/** Datos de configuración que hacen falta para calcular disponibilidad. */
export interface ScheduleConfig {
    services: Service[];
    team: TeamMember[];
    professionalBlocks: ProfessionalBlock[];
    timeBlocks: TimeBlock[];
}

export type SaveFailure =
    | 'verify_error'   // no se pudo leer la base para verificar
    | 'slot_taken'     // el horario ya no está libre
    | 'save_error'     // la base rechazó el guardado
    | 'too_late'       // faltan menos de 24 h
    | 'changed'        // la cita cambió mientras la clienta la miraba (la dueña la editó, ya se canceló...)
    | 'not_supported'; // falta el SQL de reservas v2

/** Bloqueos de un día, que la dueña puede cambiar en cualquier momento desde el panel. */
export interface DayRules {
    timeBlocks: TimeBlock[];
    professionalBlocks: ProfessionalBlock[];
    closed: boolean;
}

export type SaveResult =
    | { ok: true; bookings: Booking[] }
    | { ok: false; reason: SaveFailure; freshDay?: Booking[]; freshRules?: DayRules; message?: string };

// ─── Conversión fila ↔ Booking ──────────────────────────────────────────

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
export function mapBookingRow(b: any): Booking {
    return {
        ...b,
        clientName: b.client_name,
        clientPhone: b.client_phone,
        serviceId: b.service_id,
        serviceName: b.service_name,
        paymentMethod: b.payment_method,
        cashAmount: b.cash_amount,
        cardAmount: b.card_amount,
        professionalId: b.professional_id,
        createdAt: b.created_at,
        durationMinutes: b.duration_minutes ?? null,
        groupId: b.group_id ?? null,
        modifiedByClient: !!b.modified_by_client,
    };
}

/* eslint-disable-next-line @typescript-eslint/no-explicit-any */
export function mapProfessionalBlockRow(b: any): ProfessionalBlock {
    return { id: b.id, date: b.date, professionalId: b.professional_id };
}

/** Fila para insertar/actualizar. Las columnas nuevas solo se envían si existen en la base. */
export function toBookingRow(booking: Booking, caps: BookingCaps) {
    const row: Record<string, unknown> = {
        id: booking.id,
        client_name: booking.clientName,
        client_phone: booking.clientPhone,
        service_id: booking.serviceId,
        service_name: booking.serviceName,
        price: booking.price,
        payment_method: booking.paymentMethod,
        cash_amount: booking.cashAmount || (booking.paymentMethod === 'cash' ? booking.price : 0),
        card_amount: booking.cardAmount || (booking.paymentMethod === 'card' ? booking.price : 0),
        date: booking.date,
        time: booking.time,
        status: booking.status,
        professional_id: booking.professionalId || null,
    };
    if (caps.extended) {
        row.duration_minutes = booking.durationMinutes && booking.durationMinutes > 0 ? booking.durationMinutes : null;
        row.group_id = booking.groupId || null;
        row.modified_by_client = !!booking.modifiedByClient;
    }
    return row;
}

/** Fecha guardada en el turno, con el mismo formato que usa la app desde siempre. */
function bookingDateValue(dateStr: string, time: string): string {
    return `${dateStr}T${time}:00+01:00`;
}

// ─── Lecturas ───────────────────────────────────────────────────────────

/** ¿Se corrió el SQL de reservas v2? (si las columnas nuevas no existen, la consulta da error) */
export async function detectBookingCaps(client: DbClient): Promise<BookingCaps> {
    try {
        const { error } = await client.from('bookings').select('id,duration_minutes,group_id,modified_by_client').limit(1);
        return { extended: !error };
    } catch {
        return LEGACY_CAPS;
    }
}

/** Turnos de un día (YYYY-MM-DD) leídos de la base. null si no se pudo leer. */
export async function fetchDayBookings(client: DbClient, dateStr: string): Promise<Booking[] | null> {
    try {
        const { data, error } = await client.from('bookings').select('*').eq('date', dateStr);
        if (error || !data) return null;
        return data.map(mapBookingRow);
    } catch {
        return null;
    }
}

/** Bloqueos vigentes de un día (YYYY-MM-DD) leídos de la base. null si no se pudieron leer. */
export async function fetchDayRules(client: DbClient, dateStr: string): Promise<DayRules | null> {
    try {
        const [time, pros, closed] = await Promise.all([
            client.from('time_blocks').select('*').eq('date', dateStr),
            client.from('professional_blocks').select('*').eq('date', dateStr),
            client.from('app_config').select('*').eq('key', 'blocked_dates'),
        ]);
        if (time.error || pros.error || closed.error || !time.data || !pros.data || !closed.data) return null;
        const closedDates: unknown = closed.data[0]?.value ? JSON.parse(closed.data[0].value) : [];
        return {
            timeBlocks: time.data,
            professionalBlocks: pros.data.map(mapProfessionalBlockRow),
            closed: Array.isArray(closedDates) && closedDates.includes(dateStr),
        };
    } catch {
        return null;
    }
}

export type AppointmentLookup =
    | { status: 'found'; root: Booking; group: Booking[] }
    | { status: 'not_found' }
    | { status: 'error' };

/** Busca la cita a la que pertenece el turno `id` (el del link). */
export async function fetchAppointment(client: DbClient, id: string): Promise<AppointmentLookup> {
    try {
        const { data: rootRows, error } = await client.from('bookings').select('*').eq('id', id);
        if (error) return { status: 'error' };
        if (!rootRows || rootRows.length === 0) return { status: 'not_found' };
        const root = mapBookingRow(rootRows[0]);

        const query = root.groupId
            ? client.from('bookings').select('*').eq('group_id', root.groupId)
            : client.from('bookings').select('*').eq('client_phone', root.clientPhone).eq('date', root.date.slice(0, 10));
        const { data: rows, error: groupError } = await query;
        if (groupError || !rows) return { status: 'error' };

        const group = findAppointmentGroup(root, rows.map(mapBookingRow));
        return { status: 'found', root, group };
    } catch {
        return { status: 'error' };
    }
}

// ─── Verificación común ─────────────────────────────────────────────────

/**
 * Relee el día de la base (turnos y bloqueos), verifica que [start, start + duración) esté libre
 * (sin contar `excludeIds`) y elige profesional (prefiriendo `preferredProId` si está libre).
 * Devuelve también la configuración con los bloqueos recién leídos.
 */
async function verifySlot(
    client: DbClient,
    config: ScheduleConfig,
    dateStr: string,
    startTime: string,
    durationMinutes: number,
    excludeIds: string[],
    preferredProId?: string
): Promise<{ ok: true; professionalId: string; config: ScheduleConfig } | Extract<SaveResult, { ok: false }>> {
    const [freshDay, freshRules] = await Promise.all([fetchDayBookings(client, dateStr), fetchDayRules(client, dateStr)]);
    if (!freshDay || !freshRules) return { ok: false, reason: 'verify_error' };

    const freshConfig: ScheduleConfig = { ...config, timeBlocks: freshRules.timeBlocks, professionalBlocks: freshRules.professionalBlocks };
    const ctx = { ...freshConfig, bookings: freshDay };
    if (freshRules.closed || !isSlotFree(dateStr, startTime, durationMinutes, ctx, excludeIds)) {
        return { ok: false, reason: 'slot_taken', freshDay, freshRules };
    }

    // Si la profesional actual sigue libre en el nuevo horario, se mantiene.
    if (preferredProId) {
        const stillFree = !freshDay.some(b =>
            b.professionalId === preferredProId &&
            isActiveBooking(b) &&
            !excludeIds.includes(b.id) &&
            overlaps(b, startTime, durationMinutes, config.services)
        ) && !freshConfig.professionalBlocks.some(pb => pb.professionalId === preferredProId && pb.date === dateStr)
            && config.team.some(t => t.id === preferredProId);
        if (stillFree) return { ok: true, professionalId: preferredProId, config: freshConfig };
    }

    const pro = pickProfessional(dateStr, startTime, durationMinutes, ctx, excludeIds);
    if (!pro) return { ok: false, reason: 'slot_taken', freshDay, freshRules };
    return { ok: true, professionalId: pro.id, config: freshConfig };
}

function overlaps(b: Booking, startTime: string, durationMinutes: number, services: Service[]): boolean {
    const [sh, sm] = startTime.split(':').map(Number);
    const start = sh * 60 + sm;
    const [bh, bm] = b.time.split(':').map(Number);
    const bStart = bh * 60 + bm;
    const bEnd = bStart + getBookingDuration(b, services);
    return bStart < start + durationMinutes && bEnd > start;
}

/**
 * Relectura posterior al guardado (regla 4). Devuelve los turnos del día si apareció un turno
 * que se superpone con lo recién guardado; null si todo está bien o si no se pudo releer
 * (en ese caso se mantiene lo guardado: ya había pasado la verificación previa).
 *
 * Por qué alcanza: si dos guardados chocan, el que relee último siempre ve al otro, así que
 * nunca pueden quedar los dos.
 */
async function conflictAfterSave(
    client: DbClient,
    config: ScheduleConfig,
    dateStr: string,
    startTime: string,
    durationMinutes: number,
    ownIds: string[],
    professionalId: string
): Promise<Booking[] | null> {
    const fresh = await fetchDayBookings(client, dateStr);
    if (!fresh) return null;
    const free = isSlotFree(dateStr, startTime, durationMinutes, { ...config, bookings: fresh }, ownIds);
    const proBusy = fresh.some(b =>
        b.professionalId === professionalId &&
        isActiveBooking(b) &&
        !ownIds.includes(b.id) &&
        overlaps(b, startTime, durationMinutes, config.services)
    );
    return free && !proBusy ? null : fresh;
}

/**
 * Vuelve a leer la cita y confirma que sigue igual a la que vio la clienta
 * (mismos turnos, mismo día y horario, ninguno cancelado/atendido).
 */
async function reloadUnchangedGroup(client: DbClient, seen: Booking[]): Promise<Booking[] | SaveFailure> {
    const lookup = await fetchAppointment(client, seen[0].id);
    if (lookup.status === 'error') return 'verify_error';
    if (lookup.status === 'not_found') return 'changed';
    const fresh = lookup.group;
    // Que la dueña confirme el turno mientras tanto no cuenta como cambio; que lo mueva, sí.
    const key = (list: Booking[]) => list.map(b => `${b.id}|${b.date.slice(0, 10)}|${b.time}`).sort().join(',');
    if (key(fresh) !== key(seen)) return 'changed';
    if (!fresh.every(b => b.status === 'pending' || b.status === 'confirmed')) return 'changed';
    return fresh;
}

// ─── Escrituras ─────────────────────────────────────────────────────────

export interface NewAppointmentInput {
    services: Service[];
    dateStr: string;
    startTime: string;
    clientName: string;
    clientPhone: string;
    paymentMethod: 'cash' | 'card';
    now?: Date;
}

/** Reserva nueva desde la web: un turno por servicio, encadenados, guardados juntos. */
export async function createAppointment(
    client: DbClient,
    caps: BookingCaps,
    config: ScheduleConfig,
    input: NewAppointmentInput,
    newId: () => string = () => crypto.randomUUID()
): Promise<SaveResult> {
    if (input.services.length === 0) return { ok: false, reason: 'save_error' };
    const durations = input.services.map(s => parseDuration(s.duration));
    const total = durations.reduce((a, b) => a + b, 0);

    // Un horario que ya pasó (página abierta desde hace rato) nunca se guarda.
    if (minutesUntilSpain(input.dateStr, input.startTime, input.now) <= 0) return { ok: false, reason: 'slot_taken' };

    const check = await verifySlot(client, config, input.dateStr, input.startTime, total, []);
    if (!check.ok) return check;

    const times = chainDurations(durations, input.startTime);
    const ids = input.services.map(() => newId());
    const groupId = ids[0];
    const createdAt = new Date().toISOString();

    const bookings: Booking[] = input.services.map((service, i) => ({
        id: ids[i],
        clientName: input.clientName,
        clientPhone: input.clientPhone,
        serviceId: service.id,
        serviceName: service.name,
        date: bookingDateValue(input.dateStr, times[i]),
        time: times[i],
        createdAt,
        status: 'pending',
        professionalId: check.professionalId,
        price: getServicePrice(service),
        paymentMethod: input.paymentMethod,
        durationMinutes: caps.extended ? durations[i] : null,
        groupId: caps.extended ? groupId : null,
        modifiedByClient: false,
    }));

    try {
        const { error } = await client.from('bookings').insert(bookings.map(b => toBookingRow(b, caps)));
        if (error) return { ok: false, reason: 'save_error', message: error.message };
    } catch (err) {
        return { ok: false, reason: 'save_error', message: String(err) };
    }

    const conflict = await conflictAfterSave(client, check.config, input.dateStr, input.startTime, total, ids, check.professionalId);
    if (conflict) {
        // Otra persona guardó en el mismo instante: se cede el lugar borrando lo recién creado.
        try {
            const { error } = await client.from('bookings').delete().in('id', ids);
            // Si no se pudo borrar, la reserva SÍ quedó guardada: no se le dice a la clienta que no.
            if (error) return { ok: true, bookings };
        } catch {
            return { ok: true, bookings };
        }
        return { ok: false, reason: 'slot_taken', freshDay: conflict.filter(b => !ids.includes(b.id)) };
    }
    return { ok: true, bookings };
}

export interface ChangeInput {
    /** La cita tal como la vio la clienta (turnos activos, ordenados por hora). */
    group: Booking[];
    /** Nuevo día y hora de inicio; si no se indican, se mantiene el actual. */
    newDateStr?: string;
    newStartTime?: string;
    /** Servicios a agregar al final de la cita. */
    addServices?: Service[];
    now?: Date;
}

/**
 * Cambio hecho por la clienta desde su link: mover la cita, agregar servicios, o ambos.
 * Los turnos existentes se mueven encadenados en el mismo orden y los nuevos van al final.
 */
export async function changeAppointment(
    client: DbClient,
    caps: BookingCaps,
    config: ScheduleConfig,
    input: ChangeInput,
    newId: () => string = () => crypto.randomUUID()
): Promise<SaveResult> {
    if (!caps.extended) return { ok: false, reason: 'not_supported' };
    if (input.group.length === 0) return { ok: false, reason: 'changed' };

    const first = input.group[0];
    if (!canClientChange(first.date.slice(0, 10), first.time, input.now)) return { ok: false, reason: 'too_late' };

    const fresh = await reloadUnchangedGroup(client, input.group);
    if (typeof fresh === 'string') return { ok: false, reason: fresh };

    const freshFirst = fresh[0];
    const dateStr = input.newDateStr || freshFirst.date.slice(0, 10);
    const startTime = input.newStartTime || freshFirst.time;
    const addServices = input.addServices || [];
    if (minutesUntilSpain(dateStr, startTime, input.now) <= 0) return { ok: false, reason: 'slot_taken' };

    const existingDurations = fresh.map(b => getBookingDuration(b, config.services));
    const addedDurations = addServices.map(s => parseDuration(s.duration));
    const durations = [...existingDurations, ...addedDurations];
    const total = durations.reduce((a, b) => a + b, 0);
    const excludeIds = fresh.map(b => b.id);

    const check = await verifySlot(client, config, dateStr, startTime, total, excludeIds, freshFirst.professionalId);
    if (!check.ok) return check;

    const times = chainDurations(durations, startTime);
    const groupId = freshFirst.groupId || freshFirst.id;

    const moved: Booking[] = fresh.map((b, i) => ({
        ...b,
        date: bookingDateValue(dateStr, times[i]),
        time: times[i],
        professionalId: check.professionalId,
        durationMinutes: existingDurations[i],
        groupId,
        modifiedByClient: true,
    }));
    const added: Booking[] = addServices.map((service, j) => ({
        id: newId(),
        clientName: freshFirst.clientName,
        clientPhone: freshFirst.clientPhone,
        serviceId: service.id,
        serviceName: service.name,
        date: bookingDateValue(dateStr, times[fresh.length + j]),
        time: times[fresh.length + j],
        createdAt: freshFirst.createdAt,
        status: 'pending',
        professionalId: check.professionalId,
        price: getServicePrice(service),
        paymentMethod: freshFirst.paymentMethod === 'card' ? 'card' : 'cash',
        durationMinutes: addedDurations[j],
        groupId,
        modifiedByClient: true,
    }));

    const all = [...moved, ...added];
    try {
        const { error } = await client.from('bookings').upsert(all.map(b => toBookingRow(b, caps)), { onConflict: 'id' });
        if (error) return { ok: false, reason: 'save_error', message: error.message };
    } catch (err) {
        return { ok: false, reason: 'save_error', message: String(err) };
    }

    const allIds = all.map(b => b.id);
    const conflict = await conflictAfterSave(client, check.config, dateStr, startTime, total, allIds, check.professionalId);
    if (conflict) {
        // Otra persona guardó en el mismo instante: la cita vuelve a como estaba, en una sola operación
        // (los servicios recién añadidos quedan cancelados y después se borran).
        const revert = [
            ...fresh,
            ...added.map(b => ({ ...b, status: 'cancelled' as const, modifiedByClient: false })),
        ];
        try {
            const { error } = await client.from('bookings').upsert(revert.map(b => toBookingRow(b, caps)), { onConflict: 'id' });
            // Si no se pudo volver atrás, el cambio SÍ quedó guardado: no se le dice a la clienta que no.
            if (error) return { ok: true, bookings: all };
        } catch {
            return { ok: true, bookings: all };
        }
        if (added.length > 0) {
            try {
                await client.from('bookings').delete().in('id', added.map(b => b.id));
            } catch {
                // quedan como cancelados: no ocupan lugar
            }
        }
        const freshDay = await fetchDayBookings(client, dateStr);
        return { ok: false, reason: 'slot_taken', freshDay: freshDay || undefined };
    }
    return { ok: true, bookings: all };
}

/** Cancelación hecha por la clienta desde su link: todos los turnos de la cita a la vez. */
export async function cancelAppointment(
    client: DbClient,
    caps: BookingCaps,
    group: Booking[],
    now?: Date
): Promise<SaveResult> {
    if (!caps.extended) return { ok: false, reason: 'not_supported' };
    if (group.length === 0) return { ok: false, reason: 'changed' };
    const first = group[0];
    if (!canClientChange(first.date.slice(0, 10), first.time, now)) return { ok: false, reason: 'too_late' };

    const fresh = await reloadUnchangedGroup(client, group);
    if (typeof fresh === 'string') return { ok: false, reason: fresh };

    const ids = fresh.map(b => b.id);
    try {
        const { error } = await client.from('bookings')
            .update({ status: 'cancelled', modified_by_client: true })
            .in('id', ids);
        if (error) return { ok: false, reason: 'save_error', message: error.message };
    } catch (err) {
        return { ok: false, reason: 'save_error', message: String(err) };
    }
    return { ok: true, bookings: fresh.map(b => ({ ...b, status: 'cancelled', modifiedByClient: true })) };
}

// ─── Cambios desde el panel ─────────────────────────────────────────────

export type GuardedUpdate =
    | { status: 'ok' }
    | { status: 'changed'; current: Booking | null } // null = el turno ya no existe
    | { status: 'error'; message: string };

/**
 * Actualiza un turno desde el panel solo si sigue como la dueña lo está viendo (mismo día, hora
 * y estado). El panel puede llevar horas abierto: sin esta condición, corregir un precio
 * devolvería a su horario viejo un turno que la clienta ya movió o canceló desde su link.
 * La condición va en la misma operación que el guardado, así no queda ningún hueco entre medio.
 */
export async function updateBookingIfUnchanged(
    client: DbClient,
    seen: Booking,
    changes: Record<string, unknown>
): Promise<GuardedUpdate> {
    try {
        const query = client.from('bookings')
            .update(changes)
            .eq('id', seen.id)
            .eq('date', seen.date.slice(0, 10))
            .eq('time', seen.time);
        const { data, error } = await (seen.status ? query.eq('status', seen.status) : query.is('status', null)).select('id');
        if (error) return { status: 'error', message: error.message };
        if (data && data.length > 0) return { status: 'ok' };

        const { data: rows, error: readError } = await client.from('bookings').select('*').eq('id', seen.id);
        if (readError || !rows) return { status: 'error', message: readError?.message || 'sin respuesta' };
        return { status: 'changed', current: rows.length > 0 ? mapBookingRow(rows[0]) : null };
    } catch (err) {
        return { status: 'error', message: String(err) };
    }
}

/** La dueña marca como vistos los cambios hechos por la clienta. */
export async function markChangesSeen(client: DbClient, ids: string[]): Promise<boolean> {
    if (ids.length === 0) return true;
    try {
        const { error } = await client.from('bookings').update({ modified_by_client: false }).in('id', ids);
        return !error;
    } catch {
        return false;
    }
}
