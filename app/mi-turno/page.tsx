"use client";

/**
 * "Mi reserva": página personal a la que llega la clienta desde el link del WhatsApp de su reserva.
 * Muestra solo esa cita y le permite, hasta 24 h antes, cambiar día y hora, añadir servicios o cancelar.
 *
 * Todas las escrituras pasan por lib/appointments.ts, que antes de guardar vuelve a leer la base,
 * verifica que la cita siga igual y que el nuevo horario siga libre, y guarda todo en una sola operación.
 */
import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { LanguageSwitcher } from '@/components/ui/LanguageSwitcher';
import { Calendar } from '@/components/booking/Calendar';
import { ServiceSelection, Service } from '@/components/booking/ServiceSelection';
import { useConfig, Booking } from '@/context/ConfigContext';
import { useLanguage } from '@/context/LanguageContext';
import { supabase } from '@/lib/supabase';
import { AppointmentLookup, cancelAppointment, changeAppointment, fetchAppointment, SaveResult } from '@/lib/appointments';
import {
    canClientChange,
    chainDurations,
    findBookingService,
    formatDurationLabel,
    getAppointmentDuration,
    getBookingDuration,
    getServicePrice,
    getTotalDuration,
    isSlotFree,
    minutesToTime,
    minutesUntilSpain,
} from '@/utils/booking-helpers';
import { minutesFromMidnight, parseDuration, toSpainDateString } from '@/utils/date-helpers';
import { AppointmentSummary, createChangeWhatsAppLink, createContactWhatsAppLink } from '@/utils/whatsapp';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type LoadState =
    | { status: 'loading' }
    | { status: 'not_found' }
    | { status: 'error' }
    | { status: 'found'; group: Booking[]; checkedAt: Date };

type View =
    | { name: 'summary' }
    | { name: 'move' }
    | { name: 'add' }
    | { name: 'add_no_fit'; add: Service[] }
    | { name: 'add_move'; add: Service[] }
    | { name: 'confirm'; dateStr: string; time: string; add: Service[] }
    | { name: 'confirm_cancel' }
    | { name: 'done'; kind: 'changed' | 'cancelled'; link: string };

function toLoadState(res: AppointmentLookup): LoadState {
    return res.status === 'found'
        ? { status: 'found', group: res.group, checkedAt: new Date() }
        : { status: res.status };
}

/** Qué puede hacer la clienta con la cita. */
type Mode = 'manage' | 'too_late' | 'unavailable' | 'salon_changed' | 'past' | 'cancelled';

/** Una línea de la cita para mostrar (turno existente o planeado). */
interface Line {
    key: string;
    name: string;
    time: string;
    minutes: number;
    price: number;
}

export default function MiTurnoPage() {
    return (
        <Suspense fallback={<PageShell><Spinner label="" /></PageShell>}>
            <MiTurno />
        </Suspense>
    );
}

function MiTurno() {
    const searchParams = useSearchParams();
    const rawId = (searchParams.get('id') || '').trim();
    const id = UUID_RE.test(rawId) ? rawId : null;

    const { t, language } = useLanguage();
    const {
        services, team, professionalBlocks, timeBlocks, bookings, businessPhone,
        bookingCaps, bookingsLoaded, bookingsLoadError, mergeBookings, replaceDayBookings,
    } = useConfig();

    const [load, setLoad] = useState<LoadState>({ status: 'loading' });
    const [view, setView] = useState<View>({ name: 'summary' });
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!id) return;
        let active = true;
        fetchAppointment(supabase, id).then(res => {
            if (active) setLoad(toLoadState(res));
        });
        return () => { active = false; };
    }, [id]);

    const reload = () => {
        if (!id) return;
        setLoad({ status: 'loading' });
        setView({ name: 'summary' });
        fetchAppointment(supabase, id).then(res => setLoad(toLoadState(res)));
    };

    // ── Estados sin cita ──
    if (!id) return <PageShell><Message text={t('manage.invalid_link')} /></PageShell>;
    // Hasta que termine la carga general no se sabe si la base ya tiene las columnas nuevas.
    if (load.status === 'loading' || (!bookingsLoaded && !bookingsLoadError)) {
        return <PageShell><Spinner label={t('manage.loading')} /></PageShell>;
    }
    if (load.status === 'error') {
        return (
            <PageShell>
                <Message text={t('manage.load_error')} />
                <Button fullWidth variant="goldOutline" onClick={reload}>{t('manage.retry')}</Button>
            </PageShell>
        );
    }
    if (load.status === 'not_found') {
        return (
            <PageShell>
                <Message text={t('manage.not_found')} />
                <WhatsAppButton href={createContactWhatsAppLink(businessPhone, { clientName: '' }, language)} label={t('manage.contact_whatsapp')} />
            </PageShell>
        );
    }

    // ── La cita ──
    const group = load.group;
    const first = group[0];
    const dateStr = first.date.slice(0, 10);
    const groupIds = group.map(b => b.id);
    const currentDuration = getAppointmentDuration(group, services);
    const config = { services, team, professionalBlocks, timeBlocks };

    const displayName = (serviceId: string | undefined, serviceName: string) => {
        if (language === 'en') {
            const s = findBookingService({ serviceId: serviceId || '', serviceName }, services);
            if (s?.name_en) return s.name_en;
        }
        return serviceName.trim();
    };

    const currentLines: Line[] = group.map(b => ({
        key: b.id,
        name: displayName(b.serviceId, b.serviceName),
        time: b.time,
        minutes: getBookingDuration(b, services),
        price: Number(b.price) || 0,
    }));

    /** Cómo quedaría la cita: los turnos actuales seguidos desde `time`, y los añadidos al final. */
    const plannedLines = (time: string, add: Service[]): Line[] => {
        const durations = [...currentLines.map(l => l.minutes), ...add.map(s => parseDuration(s.duration))];
        const times = chainDurations(durations, time);
        return [
            ...currentLines.map((l, i) => ({ ...l, time: times[i] })),
            ...add.map((s, j) => ({
                key: `new-${s.id}`,
                name: displayName(s.id, s.name),
                time: times[currentLines.length + j],
                minutes: parseDuration(s.duration),
                price: getServicePrice(s),
            })),
        ];
    };

    const endOf = (lines: Line[]) => {
        const last = lines[lines.length - 1];
        return minutesToTime(minutesFromMidnight(last.time) + last.minutes);
    };

    /** Resumen para el WhatsApp al negocio (con los nombres en español, como los ve la dueña). */
    const summaryOf = (rows: Booking[]): AppointmentSummary => {
        const sorted = [...rows].sort((a, b) => minutesFromMidnight(a.time) - minutesFromMidnight(b.time));
        const last = sorted[sorted.length - 1];
        return {
            services: sorted.map(b => b.serviceName.trim()).join(' + '),
            dateStr: sorted[0].date.slice(0, 10),
            startTime: sorted[0].time,
            endTime: minutesToTime(minutesFromMidnight(last.time) + getBookingDuration(last, services)),
        };
    };

    // ── Qué puede hacer la clienta ──
    const mode: Mode = (() => {
        if (group.every(b => b.status === 'cancelled')) return 'cancelled';
        if (group.some(b => b.status === 'attended' || b.status === 'absent')) return 'past';
        if (minutesUntilSpain(dateStr, first.time, load.checkedAt) <= 0) return 'past';
        const allActive = group.every(b => b.status === 'pending' || b.status === 'confirmed');
        const sameDay = group.every(b => b.date.slice(0, 10) === dateStr);
        if (!allActive || !sameDay) return 'salon_changed';
        if (!bookingCaps.extended) return 'unavailable';
        if (!canClientChange(dateStr, first.time, load.checkedAt)) return 'too_late';
        return 'manage';
    })();

    // ── Guardar ──
    const handleFailure = (result: Extract<SaveResult, { ok: false }>, target: { dateStr: string; add: Service[]; sameTime: boolean }) => {
        if (result.freshDay) replaceDayBookings(target.dateStr, result.freshDay);
        switch (result.reason) {
            case 'slot_taken':
                setError(t('booking_multi.slot_taken'));
                if (target.add.length > 0) setView(target.sameTime ? { name: 'add_no_fit', add: target.add } : { name: 'add_move', add: target.add });
                else setView({ name: 'move' });
                return;
            case 'changed':
                setError(t('manage.error_changed'));
                reload();
                return;
            case 'too_late':
                setError(t('manage.error_too_late'));
                reload();
                return;
            case 'verify_error':
                setError(t('booking_multi.verify_error'));
                return;
            case 'not_supported':
                setError(t('manage.unavailable'));
                setView({ name: 'summary' });
                return;
            default:
                console.error('❌ Error al guardar el cambio:', result.message);
                setError(t('manage.error_save'));
        }
    };

    const finish = (kind: 'changed' | 'cancelled', rows: Booking[], link: string) => {
        mergeBookings(rows);
        const sorted = [...rows].sort((a, b) => minutesFromMidnight(a.time) - minutesFromMidnight(b.time));
        setLoad({ status: 'found', group: sorted, checkedAt: new Date() });
        setView({ name: 'done', kind, link });
        window.open(link, '_blank');
    };

    const runChange = async (target: { dateStr: string; time: string; add: Service[] }) => {
        if (saving) return;
        setSaving(true);
        setError(null);
        const before = summaryOf(group);
        const sameTime = target.dateStr === dateStr && target.time === first.time;
        const result = await changeAppointment(supabase, bookingCaps, config, {
            group,
            newDateStr: target.dateStr,
            newStartTime: target.time,
            addServices: target.add,
        });
        setSaving(false);
        if (!result.ok) {
            handleFailure(result, { dateStr: target.dateStr, add: target.add, sameTime });
            return;
        }
        const link = createChangeWhatsAppLink(businessPhone, {
            kind: 'changed', clientName: first.clientName, before, after: summaryOf(result.bookings),
        }, language);
        finish('changed', result.bookings, link);
    };

    const runCancel = async () => {
        if (saving) return;
        setSaving(true);
        setError(null);
        const before = summaryOf(group);
        const result = await cancelAppointment(supabase, bookingCaps, group);
        setSaving(false);
        if (!result.ok) {
            handleFailure(result, { dateStr, add: [], sameTime: true });
            return;
        }
        const link = createChangeWhatsAppLink(businessPhone, { kind: 'cancelled', clientName: first.clientName, before }, language);
        finish('cancelled', result.bookings, link);
    };

    // ── Navegación ──
    const handleAddContinue = (add: Service[]) => {
        setError(null);
        const total = currentDuration + getTotalDuration(add);
        const ctx = { ...config, bookings };
        // Primero se intenta a continuación, desde la misma hora de inicio (se vuelve a verificar al guardar).
        if (isSlotFree(dateStr, first.time, total, ctx, groupIds)) {
            setView({ name: 'confirm', dateStr, time: first.time, add });
        } else {
            setView({ name: 'add_no_fit', add });
        }
    };

    const handleCalendarSelect = (add: Service[]) => (date: Date, time: string) => {
        const newDateStr = toSpainDateString(date);
        if (add.length === 0 && newDateStr === dateStr && time === first.time) {
            setError(t('manage.same_time'));
            return;
        }
        setError(null);
        setView({ name: 'confirm', dateStr: newDateStr, time, add });
    };

    const backToSummary = () => {
        setError(null);
        setView({ name: 'summary' });
    };

    const contactLink = createContactWhatsAppLink(businessPhone, { clientName: first.clientName, summary: summaryOf(group) }, language);
    const errorBox = error && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">{error}</div>
    );

    // ── Vistas ──
    if (view.name === 'move' || view.name === 'add_move') {
        const add = view.name === 'add_move' ? view.add : [];
        return (
            <PageShell>
                {errorBox}
                <Calendar
                    key={view.name}
                    onSelect={handleCalendarSelect(add)}
                    onBack={view.name === 'add_move' ? () => setView({ name: 'add_no_fit', add }) : backToSummary}
                    currentServiceDuration={currentDuration + getTotalDuration(add)}
                    excludeBookingIds={groupIds}
                />
            </PageShell>
        );
    }

    if (view.name === 'add') {
        return (
            <PageShell>
                {errorBox}
                <button onClick={backToSummary} className="mb-6 text-sm text-stone-500 hover:text-stone-800 flex items-center gap-2">
                    <span className="text-xl">←</span> {t('manage.back')}
                </button>
                <ServiceSelection
                    onContinue={handleAddContinue}
                    hiddenIds={group.map(b => b.serviceId).filter((x): x is string => !!x)}
                    title={t('manage.add_title')}
                    subtitle={t('manage.add_subtitle')}
                />
            </PageShell>
        );
    }

    if (view.name === 'add_no_fit') {
        const lines = plannedLines(first.time, view.add);
        return (
            <PageShell>
                {errorBox}
                <Message text={t('manage.add_no_fit')} />
                <AppointmentBlock
                    lines={lines.slice(currentLines.length).map(l => ({ ...l, time: '' }))}
                    dateLabel={null}
                    range={null}
                    t={t}
                />
                <div className="space-y-3 mt-6">
                    <Button fullWidth variant="gold" onClick={() => { setError(null); setView({ name: 'add_move', add: view.add }); }}>
                        {t('manage.choose_other_time')}
                    </Button>
                    <Button fullWidth variant="goldOutline" onClick={backToSummary}>{t('manage.back')}</Button>
                </div>
            </PageShell>
        );
    }

    if (view.name === 'confirm') {
        const after = plannedLines(view.time, view.add);
        return (
            <PageShell>
                {errorBox}
                <h2 className="text-2xl font-serif text-stone-800 text-center mb-6">{t('manage.confirm_title')}</h2>
                <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400 mb-2">{t('manage.before')}</p>
                <AppointmentBlock
                    lines={currentLines}
                    dateLabel={formatLongDate(dateStr, language)}
                    range={`${first.time} – ${endOf(currentLines)}`}
                    t={t}
                    muted
                />
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#C5A02E] mt-6 mb-2">{t('manage.after')}</p>
                <AppointmentBlock
                    lines={after}
                    dateLabel={formatLongDate(view.dateStr, language)}
                    range={`${view.time} – ${endOf(after)}`}
                    t={t}
                />
                <div className="space-y-3 mt-8">
                    <Button fullWidth variant="gold" disabled={saving} onClick={() => runChange(view)}>
                        {saving ? t('manage.saving') : t('manage.confirm_change')}
                    </Button>
                    <Button fullWidth variant="goldOutline" disabled={saving} onClick={backToSummary}>{t('manage.back')}</Button>
                </div>
            </PageShell>
        );
    }

    if (view.name === 'confirm_cancel') {
        return (
            <PageShell>
                {errorBox}
                <h2 className="text-2xl font-serif text-stone-800 text-center">{t('manage.confirm_cancel_title')}</h2>
                <p className="text-sm text-stone-500 text-center mt-2 mb-6">{t('manage.confirm_cancel_text')}</p>
                <AppointmentBlock
                    lines={currentLines}
                    dateLabel={formatLongDate(dateStr, language)}
                    range={`${first.time} – ${endOf(currentLines)}`}
                    t={t}
                />
                <div className="space-y-3 mt-8">
                    <Button fullWidth variant="primary" disabled={saving} onClick={runCancel} className="bg-rose-700 border-rose-700 hover:bg-rose-800">
                        {saving ? t('manage.saving') : t('manage.confirm_cancel_yes')}
                    </Button>
                    <Button fullWidth variant="goldOutline" disabled={saving} onClick={backToSummary}>{t('manage.keep')}</Button>
                </div>
            </PageShell>
        );
    }

    if (view.name === 'done') {
        return (
            <PageShell>
                <div className="text-center space-y-6 py-4">
                    <div className="mx-auto w-14 h-14 rounded-full bg-[#C5A02E]/10 text-[#C5A02E] flex items-center justify-center text-2xl">✓</div>
                    <div>
                        <h2 className="text-2xl font-serif text-stone-800">
                            {view.kind === 'cancelled' ? t('manage.done_cancelled_title') : t('manage.done_changed_title')}
                        </h2>
                        <p className="text-stone-500 mt-2 text-sm">{t('manage.done_text')}</p>
                    </div>
                    <WhatsAppButton href={view.link} label={t('manage.notify_whatsapp')} />
                    <Button fullWidth variant="goldOutline" onClick={backToSummary}>{t('manage.view_booking')}</Button>
                </div>
            </PageShell>
        );
    }

    // Resumen
    const statusLabel = mode === 'cancelled'
        ? t('manage.status_cancelled')
        : group.every(b => b.status === 'confirmed') ? t('manage.status_confirmed') : t('manage.status_pending');
    const modeMessage: Record<Exclude<Mode, 'manage'>, string> = {
        cancelled: t('manage.cancelled_text'),
        past: t('manage.past_text'),
        salon_changed: t('manage.salon_changed'),
        unavailable: t('manage.unavailable'),
        too_late: t('manage.too_late'),
    };

    return (
        <PageShell>
            {errorBox}
            <div className="text-center mb-6">
                <h2 className="text-3xl font-serif text-stone-800">{t('manage.title')}</h2>
                <p className="text-stone-500 mt-1">{first.clientName}</p>
                <span className={`inline-block mt-3 text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full border ${mode === 'cancelled' ? 'border-stone-200 text-stone-400' : 'border-[#C5A02E]/40 text-[#C5A02E]'}`}>
                    {statusLabel}
                </span>
            </div>

            <AppointmentBlock
                lines={currentLines}
                dateLabel={formatLongDate(dateStr, language)}
                range={mode === 'salon_changed' ? null : `${first.time} – ${endOf(currentLines)}`}
                t={t}
                muted={mode === 'cancelled' || mode === 'past'}
            />

            {mode === 'manage' ? (
                <div className="space-y-3 mt-8">
                    <Button fullWidth variant="gold" onClick={() => { setError(null); setView({ name: 'move' }); }}>
                        {t('manage.change_datetime')}
                    </Button>
                    <Button fullWidth variant="goldOutline" onClick={() => { setError(null); setView({ name: 'add' }); }}>
                        {t('manage.add_services')}
                    </Button>
                    <button
                        onClick={() => { setError(null); setView({ name: 'confirm_cancel' }); }}
                        className="w-full py-3 text-xs font-bold uppercase tracking-widest text-rose-700 hover:text-rose-900"
                    >
                        {t('manage.cancel')}
                    </button>
                    <p className="text-center text-xs text-stone-400">{t('manage.deadline_note')}</p>
                </div>
            ) : (
                <div className="mt-8 space-y-4">
                    <Message text={modeMessage[mode]} />
                    {mode === 'cancelled' || mode === 'past' ? (
                        <Link
                            href="/"
                            className="block w-full text-center px-6 py-3 rounded-xl bg-[#C5A02E] text-white hover:bg-[#A68626] shadow-md text-[10px] uppercase tracking-widest font-bold transition-all"
                        >
                            {t('manage.book_new')}
                        </Link>
                    ) : (
                        <WhatsAppButton href={contactLink} label={t('manage.contact_whatsapp')} />
                    )}
                </div>
            )}
        </PageShell>
    );
}

// ─── Piezas de UI ───────────────────────────────────────────────────────

function PageShell({ children }: { children: React.ReactNode }) {
    return (
        <div className="min-h-screen bg-[#F7F5F2] py-10 px-4">
            <div className="max-w-md mx-auto">
                <div className="flex items-center justify-between mb-8">
                    <Link href="/" className="font-serif font-bold tracking-widest text-lg">
                        <span className="bg-gradient-to-r from-[#BF953F] via-[#D4AF37] to-[#8A6E2F] bg-clip-text text-transparent">BEAUTY ROOM</span>
                    </Link>
                    <LanguageSwitcher />
                </div>
                <Card className="animate-in fade-in duration-300">{children}</Card>
            </div>
        </div>
    );
}

function Spinner({ label }: { label: string }) {
    return (
        <div className="py-16 flex flex-col items-center gap-4">
            <div className="w-10 h-10 rounded-full border-2 border-stone-100 border-t-[#C5A02E] animate-spin" />
            {label && <p className="text-stone-400 text-xs font-bold uppercase tracking-widest">{label}</p>}
        </div>
    );
}

function Message({ text }: { text: string }) {
    return <p className="text-center text-stone-600 text-sm leading-relaxed mb-6">{text}</p>;
}

function WhatsAppButton({ href, label }: { href: string; label: string }) {
    return (
        <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full text-center px-6 py-3 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] text-white text-[10px] uppercase tracking-widest font-bold shadow-md transition-all"
        >
            {label}
        </a>
    );
}

function AppointmentBlock({ lines, dateLabel, range, t, muted = false }: {
    lines: Line[];
    dateLabel: string | null;
    range: string | null;
    t: (key: string) => string;
    muted?: boolean;
}) {
    const total = lines.reduce((sum, l) => sum + l.price, 0);
    const minutes = lines.reduce((sum, l) => sum + l.minutes, 0);
    return (
        <div className={`rounded-xl border p-4 space-y-3 ${muted ? 'border-stone-100 bg-stone-50 text-stone-400' : 'border-[#C5A02E]/30 bg-[#C5A02E]/5 text-stone-700'}`}>
            {dateLabel && (
                <div className="flex justify-between text-sm">
                    <span className="text-stone-400">{t('manage.date')}</span>
                    <span className="font-semibold text-right">{dateLabel}</span>
                </div>
            )}
            {range && (
                <div className="flex justify-between text-sm">
                    <span className="text-stone-400">{t('manage.time')}</span>
                    <span className="font-semibold">{range} · {formatDurationLabel(minutes)}</span>
                </div>
            )}
            <div className="border-t border-stone-200/70 pt-3 space-y-2">
                {lines.map(l => (
                    <div key={l.key} className="flex justify-between gap-3 text-sm">
                        <span>{l.time && <span className="text-stone-400 mr-2">{l.time}</span>}{l.name}</span>
                        <span className="whitespace-nowrap">€{l.price.toLocaleString()}</span>
                    </div>
                ))}
            </div>
            <div className="border-t border-stone-200/70 pt-3 flex justify-between text-sm font-bold">
                <span>{t('manage.total')}</span>
                <span className={muted ? '' : 'text-[#C5A02E]'}>€{total.toLocaleString()}</span>
            </div>
        </div>
    );
}

/** "Martes, 15 de diciembre" a partir de YYYY-MM-DD (sin depender de la zona horaria del teléfono). */
function formatLongDate(dateStr: string, language: 'es' | 'en'): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const label = new Intl.DateTimeFormat(language === 'en' ? 'en-GB' : 'es-ES', {
        weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC',
    }).format(new Date(Date.UTC(y, m - 1, d)));
    return label.charAt(0).toUpperCase() + label.slice(1);
}
