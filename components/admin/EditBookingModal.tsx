import React, { useState, useEffect } from 'react';
import { useConfig, Booking } from '@/context/ConfigContext';
import { Button } from '@/components/ui/Button';
import { DEFAULT_BOOKING_MINUTES, getSlotsForDate, minutesFromMidnight, parseDuration } from '@/utils/date-helpers';
import {
    describeScheduleConflict,
    findBookingService,
    findOverlappingBookings,
    isActiveBooking,
    isSlotFree,
    formatDurationLabel,
} from '@/utils/booking-helpers';

import { useFreshConflict } from './useFreshConflict';

interface EditBookingModalProps {
    booking: Booking;
    onClose: () => void;
    onSaveAndAddAnother?: (booking: Booking) => void;
}

export function EditBookingModal({ booking: initialBooking, onClose, onSaveAndAddAnother }: EditBookingModalProps) {
    const { team, updateBooking, services, activeServices, bookings, professionalBlocks, bookingCaps } = useConfig();
    const [editingBooking, setEditingBooking] = useState<Booking>(initialBooking);
    const [isSaving, setIsSaving] = useState(false);
    const findFreshConflict = useFreshConflict();

    // ── Duración y superposición ──
    const durationValue = editingBooking.durationMinutes && editingBooking.durationMinutes > 0 ? editingBooking.durationMinutes : null;
    const linkedService = findBookingService(editingBooking, services);
    // Un servicio borrado solo se puede elegir si el turno ya lo tenía.
    const serviceOptions = services.filter(s => s.id === initialBooking.serviceId || activeServices.includes(s));
    const serviceMinutes = linkedService ? parseDuration(linkedService.duration) : 0;
    const effectiveDuration = (bookingCaps.extended && durationValue) || (serviceMinutes > 0 ? serviceMinutes : DEFAULT_BOOKING_MINUTES);
    const dateStr = editingBooking.date.slice(0, 10);

    // Solo se avisa si cambió algo que afecta la agenda (día, hora, duración, servicio o reactivar el turno).
    const initialDuration = (bookingCaps.extended && initialBooking.durationMinutes) || null;
    const scheduleChanged =
        dateStr !== initialBooking.date.slice(0, 10) ||
        editingBooking.time !== initialBooking.time ||
        (bookingCaps.extended && (durationValue || null) !== initialDuration) ||
        editingBooking.serviceId !== initialBooking.serviceId ||
        editingBooking.serviceName !== initialBooking.serviceName ||
        (isActiveBooking(editingBooking) && !isActiveBooking(initialBooking));

    const conflictWarning = (() => {
        if (!isActiveBooking(editingBooking)) return null;
        const ctx = { bookings, services, team, professionalBlocks, timeBlocks: [] };
        if (isSlotFree(dateStr, editingBooking.time, effectiveDuration, ctx, [editingBooking.id])) return null;
        const overlapping = findOverlappingBookings(dateStr, editingBooking.time, effectiveDuration, bookings, services, [editingBooking.id]);
        return describeScheduleConflict(overlapping);
    })();

    // Otros turnos de la misma cita (reserva web de varios servicios).
    const siblings = editingBooking.groupId
        ? bookings.filter(b => b.groupId === editingBooking.groupId && b.id !== editingBooking.id && isActiveBooking(b))
        : [];

    const timeOptions = (() => {
        const slots = getSlotsForDate(new Date(editingBooking.date), 15);
        if (editingBooking.time && !slots.includes(editingBooking.time)) {
            return [...slots, editingBooking.time].sort((a, b) => minutesFromMidnight(a) - minutesFromMidnight(b));
        }
        return slots;
    })();

    /** Valida duración y, si hay superposición con los turnos recién leídos, pide confirmación (se permite sobreturno). */
    const confirmBeforeSave = async (): Promise<boolean> => {
        if (bookingCaps.extended && editingBooking.durationMinutes != null && !(editingBooking.durationMinutes > 0 && editingBooking.durationMinutes <= 720)) {
            alert('La duración debe estar entre 1 y 720 minutos (o dejarla vacía para usar la del servicio).');
            return false;
        }
        if (scheduleChanged && isActiveBooking(editingBooking)) {
            const conflict = await findFreshConflict({
                dateStr, time: editingBooking.time, durationMinutes: effectiveDuration, excludeIds: [editingBooking.id]
            });
            if (conflict) return window.confirm(`${conflict.message}\n\n¿Guardar igual?`);
        }
        return true;
    };

    /** Guarda y cierra. Si el turno cambió mientras estaba abierto, también se cierra: hay que reabrirlo ya actualizado. */
    const save = async (): Promise<boolean> => {
        setIsSaving(true);
        try {
            if (!(await confirmBeforeSave())) return false;
            const result = await updateBooking(editingBooking, initialBooking);
            if (result !== 'error') onClose();
            return result === 'ok';
        } finally {
            setIsSaving(false);
        }
    };

    // Update local state if prop changes (though usually this component is mounted conditionally)
    useEffect(() => {
        setEditingBooking(initialBooking);
    }, [initialBooking]);

    const handleSaveAndAddAnother = async () => {
        if (await save()) onSaveAndAddAnother?.(editingBooking);
    };

    return (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
            <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 shadow-xl">
                <div className="flex justify-between items-center mb-6">
                    <h3 className="font-serif font-bold text-2xl text-stone-800">Editar Reserva</h3>
                    <button onClick={onClose} className="text-stone-400 hover:text-stone-600">✕</button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Nombre del Cliente</label>
                            <input
                                type="text"
                                value={editingBooking.clientName}
                                onChange={e => setEditingBooking({ ...editingBooking, clientName: e.target.value })}
                                className="w-full px-4 py-3 rounded-xl border border-stone-200"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">WhatsApp/Teléfono</label>
                            <div className="flex gap-2">
                                <select
                                    value={editingBooking.clientPhone && editingBooking.clientPhone.includes('+') ? editingBooking.clientPhone.split(' ')[0] : '+34'}
                                    onChange={e => {
                                        const currentNumber = editingBooking.clientPhone ? editingBooking.clientPhone.split(' ').slice(1).join(' ') : '';
                                        setEditingBooking({
                                            ...editingBooking,
                                            clientPhone: `${e.target.value} ${currentNumber}`
                                        });
                                    }}
                                    className="px-2 py-3 rounded-xl border border-stone-200 bg-white text-xs font-medium w-[90px]"
                                >
                                    <option value="+34">ES +34</option>
                                    <option value="">OTRO</option>
                                    <option value="+33">FR +33</option>
                                    <option value="+44">GB +44</option>
                                    <option value="+49">DE +49</option>
                                    <option value="+39">IT +39</option>
                                    <option value="+1">US +1</option>
                                    <option value="+54">AR +54</option>
                                </select>
                                <input
                                    type="text"
                                    value={editingBooking.clientPhone ? (editingBooking.clientPhone.includes('+') ? editingBooking.clientPhone.split(' ').slice(1).join(' ') : editingBooking.clientPhone) : ''}
                                    onChange={e => {
                                        const currentCode = editingBooking.clientPhone && editingBooking.clientPhone.includes('+') ? editingBooking.clientPhone.split(' ')[0] : '+34';
                                        setEditingBooking({
                                            ...editingBooking,
                                            clientPhone: `${currentCode} ${e.target.value}`
                                        });
                                    }}
                                    className="flex-1 px-4 py-3 rounded-xl border border-stone-200"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Servicio</label>
                            <select
                                value={editingBooking.serviceId || 'custom'}
                                onChange={e => {
                                    const val = e.target.value;
                                    if (val === 'custom') {
                                        setEditingBooking({ ...editingBooking, serviceId: '', serviceName: '', durationMinutes: null });
                                    } else {
                                        const s = services.find(serv => serv.id === val);
                                        if (s) {
                                            setEditingBooking({ 
                                                ...editingBooking, 
                                                serviceId: s.id, 
                                                serviceName: s.name, 
                                                price: editingBooking.price || s.promo_price || s.price,
                                                durationMinutes: null
                                            });
                                        }
                                    }
                                }}
                                className="w-full px-4 py-3 rounded-xl border border-stone-200 bg-white mb-2"
                            >
                                <option value="custom">-- Servicio Personalizado / Otro --</option>
                                {serviceOptions.map(s => (
                                    <option key={s.id} value={s.id}>{s.name} (€{s.promo_price || s.price})</option>
                                ))}
                            </select>

                            {(!editingBooking.serviceId || editingBooking.serviceId === '') && (
                                <input
                                    type="text"
                                    value={editingBooking.serviceName}
                                    onChange={e => setEditingBooking({ ...editingBooking, serviceName: e.target.value })}
                                    className="w-full px-4 py-3 rounded-xl border border-stone-200 animate-in fade-in slide-in-from-top-1"
                                    placeholder="Nombre del servicio personalizado"
                                />
                            )}
                            <p className="text-xs text-stone-400 mt-1">Selecciona un servicio para vincular duración y precio oficial</p>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Precio (€)</label>
                            <input
                                type="number"
                                value={editingBooking.price}
                                onChange={e => setEditingBooking({ ...editingBooking, price: parseFloat(e.target.value) || 0 })}
                                className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                placeholder="0"
                                min="0"
                                step="0.01"
                            />
                        </div>
                        {bookingCaps.extended && (
                            <div>
                                <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Duración (minutos)</label>
                                <input
                                    type="number"
                                    value={editingBooking.durationMinutes ?? ''}
                                    onChange={e => {
                                        const v = e.target.value;
                                        setEditingBooking({ ...editingBooking, durationMinutes: v === '' ? null : Math.round(Number(v)) });
                                    }}
                                    className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                    placeholder={serviceMinutes > 0 ? `${serviceMinutes} (la del servicio)` : `${DEFAULT_BOOKING_MINUTES} (si la dejas vacía)`}
                                    min="1"
                                    max="720"
                                    step="5"
                                />
                                {!durationValue && serviceMinutes <= 0 && (
                                    <p className="text-xs text-amber-600 mt-1">Sin duración: la agenda lo cuenta como {formatDurationLabel(DEFAULT_BOOKING_MINUTES)}. Si dura más o menos, indícala para que la web no ofrezca ese horario a otra clienta.</p>
                                )}
                            </div>
                        )}
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Profesional</label>
                            <select
                                value={editingBooking.professionalId || ''}
                                onChange={e => setEditingBooking({ ...editingBooking, professionalId: e.target.value })}
                                className="w-full px-4 py-3 rounded-xl border border-stone-200"
                            >
                                <option value="">Sin Asignar</option>
                                {team.map(t => (
                                    <option key={t.id} value={t.id}>{t.name}</option>
                                ))}
                            </select>
                        </div>
                    </div>
                    <div className="space-y-4">
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Fecha</label>
                            <div className="flex gap-2">
                                <button
                                    onClick={() => {
                                        const date = new Date(editingBooking.date);
                                        date.setDate(date.getDate() - 1);
                                        const newDateStr = date.toISOString().split('T')[0];
                                        setEditingBooking({ ...editingBooking, date: newDateStr + 'T' + editingBooking.time + ':00+01:00' });
                                    }}
                                    className="px-3 py-3 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-500"
                                >
                                    ◀
                                </button>
                                <input
                                    type="date"
                                    value={editingBooking.date.split('T')[0]}
                                    onChange={e => setEditingBooking({ ...editingBooking, date: e.target.value + 'T' + editingBooking.time + ':00+01:00' })}
                                    className="flex-1 px-4 py-3 rounded-xl border border-stone-200"
                                />
                                <button
                                    onClick={() => {
                                        const date = new Date(editingBooking.date);
                                        date.setDate(date.getDate() + 1);
                                        const newDateStr = date.toISOString().split('T')[0];
                                        setEditingBooking({ ...editingBooking, date: newDateStr + 'T' + editingBooking.time + ':00+01:00' });
                                    }}
                                    className="px-3 py-3 rounded-xl border border-stone-200 hover:bg-stone-50 text-stone-500"
                                >
                                    ▶
                                </button>
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Hora</label>
                            <select
                                value={editingBooking.time}
                                onChange={e => {
                                    const paddedTime = e.target.value.padStart(5, '0');
                                    setEditingBooking({
                                        ...editingBooking,
                                        time: paddedTime,
                                        date: editingBooking.date.split('T')[0] + 'T' + paddedTime + ':00+01:00'
                                    });
                                }}
                                className="w-full px-4 py-3 rounded-xl border border-stone-200"
                            >
                                {timeOptions.map(t => (
                                    <option key={t} value={t}>{t}</option>
                                ))}
                            </select>
                            {conflictWarning && (
                                <p className="text-xs font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3 mt-2">⚠️ {conflictWarning}</p>
                            )}
                            {siblings.length > 0 && (
                                <p className="text-xs text-stone-500 mt-2">
                                    Esta cita tiene {siblings.length + 1} servicios ({siblings.map(b => `${b.time} ${b.serviceName.trim()}`).join(', ')}). Cambiar este turno no mueve los demás.
                                </p>
                            )}
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Método de Pago</label>
                            <div className="flex gap-4">
                                <button
                                    onClick={() => setEditingBooking({ ...editingBooking, paymentMethod: 'cash' })}
                                    className={`flex-1 py-3 rounded-xl border transition-all font-bold text-xs ${editingBooking.paymentMethod === 'cash' ? 'bg-[#C5A02E] text-white border-[#C5A02E]' : 'bg-white text-stone-400 border-stone-200'}`}
                                >
                                    EFECTIVO
                                </button>
                                <button
                                    onClick={() => setEditingBooking({ ...editingBooking, paymentMethod: 'card' })}
                                    className={`flex-1 py-3 rounded-xl border transition-all font-bold text-xs ${editingBooking.paymentMethod === 'card' ? 'bg-[#C5A02E] text-white border-[#C5A02E]' : 'bg-white text-stone-400 border-stone-200'}`}
                                >
                                    TARJETA
                                </button>
                                <button
                                    onClick={() => setEditingBooking({ ...editingBooking, paymentMethod: 'mixed', cashAmount: editingBooking.price / 2, cardAmount: editingBooking.price / 2 })}
                                    className={`flex-1 py-3 rounded-xl border transition-all font-bold text-xs ${editingBooking.paymentMethod === 'mixed' ? 'bg-[#C5A02E] text-white border-[#C5A02E]' : 'bg-white text-stone-400 border-stone-200'}`}
                                >
                                    MIXTO
                                </button>
                            </div>

                            {/* Split Payment Inputs */}
                            {editingBooking.paymentMethod === 'mixed' && (
                                <div className="mt-4 p-4 bg-stone-50 rounded-xl border border-stone-200 animate-in slide-in-from-top-2">
                                    <p className="text-xs font-bold text-stone-400 uppercase mb-3 text-center">Desglose de Pago</p>
                                    <div className="flex gap-4">
                                        <div className="flex-1">
                                            <label className="block text-[10px] font-bold text-stone-400 mb-1 uppercase">Efectivo (€)</label>
                                            <input
                                                type="number"
                                                value={editingBooking.cashAmount || ''}
                                                onChange={e => {
                                                    const val = e.target.value;
                                                    const cash = val === '' ? 0 : parseFloat(val);
                                                    const card = Math.max(0, editingBooking.price - cash);
                                                    setEditingBooking({
                                                        ...editingBooking,
                                                        cashAmount: cash,
                                                        cardAmount: card
                                                    });
                                                }}
                                                placeholder="0"
                                                className="w-full px-3 py-2 rounded-lg border border-stone-200 text-stone-700 bg-white"
                                            />
                                        </div>
                                        <div className="flex-1">
                                            <label className="block text-[10px] font-bold text-stone-400 mb-1 uppercase">Tarjeta (€)</label>
                                            <input
                                                type="number"
                                                value={editingBooking.cardAmount || 0}
                                                disabled
                                                className="w-full px-3 py-2 rounded-lg border border-stone-200 text-stone-400 bg-stone-100 cursor-not-allowed"
                                            />
                                        </div>
                                    </div>
                                    <p className="text-[10px] text-stone-400 mt-2 text-center italic">
                                        El monto en tarjeta se calcula automáticamente.
                                    </p>
                                </div>
                            )}
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Estado</label>
                            <select
                                value={editingBooking.status}
                                onChange={e => setEditingBooking({ ...editingBooking, status: e.target.value as any })}
                                className="w-full px-4 py-3 rounded-xl border border-stone-200"
                            >
                                <option value="pending">PENDIENTE</option>
                                <option value="confirmed">CONFIRMADO</option>
                                <option value="attended">ATENDIDO</option>
                                <option value="absent">AUSENTE</option>
                                {(bookingCaps.extended || initialBooking.status === 'cancelled') && (
                                    <option value="cancelled">CANCELADO</option>
                                )}
                            </select>
                        </div>
                    </div>
                </div>

                <div className="mt-8 flex flex-col gap-4">
                    <div className="flex gap-4">
                        <Button
                            variant="outline"
                            fullWidth
                            onClick={onClose}
                        >
                            CANCELAR
                        </Button>
                        <Button
                            variant="gold"
                            fullWidth
                            onClick={save}
                            disabled={isSaving}
                        >
                            {isSaving ? 'GUARDANDO...' : 'GUARDAR CAMBIOS'}
                        </Button>
                    </div>
                    {onSaveAndAddAnother && (
                        <Button
                            variant="primary"
                            fullWidth
                            onClick={handleSaveAndAddAnother}
                            disabled={isSaving}
                            className="bg-black text-white hover:bg-stone-800"
                        >
                            {isSaving ? 'GUARDANDO...' : 'GUARDAR Y AGENDAR OTRO'}
                        </Button>
                    )}
                </div>
            </div>
        </div>
    );
}
