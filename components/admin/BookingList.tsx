"use client";

import React, { useState } from 'react';
import { useConfig, Booking } from '@/context/ConfigContext';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { formatDate, getSlotsForDate, parseDuration } from '@/utils/date-helpers';
import { describeScheduleConflict, findBookingService, findOverlappingBookings, formatDurationLabel, getBookingDuration, hasUnknownDuration, isActiveBooking, isSlotFree } from '@/utils/booking-helpers';
import { ClinicalHistoryModal } from '../staff/ClinicalHistoryModal';
import { EditBookingModal } from './EditBookingModal';
import { useFreshConflict } from './useFreshConflict';

export function BookingList() {
    const { bookings, deleteBooking, updateBookingStatus, team, services, addBooking, updateBooking, professionalBlocks, expenses, bookingCaps, markChangeSeen } = useConfig();
    const [filterStatus, setFilterStatus] = useState<string>('all');
    const [isSummaryOpen, setIsSummaryOpen] = useState(false);
    const [selectedSummaryDate, setSelectedSummaryDate] = useState(new Date().toISOString().split('T')[0]);
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
    const [viewingHistory, setViewingHistory] = useState<Booking | null>(null);
    const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
    const [showHistorical, setShowHistorical] = useState(false);

    // Manual Booking State
    const [isCreating, setIsCreating] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [newBooking, setNewBooking] = useState({
        clientName: '',
        countryCode: '+34',
        clientPhone: '',
        serviceId: '', // Added serviceId for better linking
        serviceName: '',
        price: '' as any,
        professionalId: '',
        date: new Date().toISOString().split('T')[0],
        time: '10:00',
        paymentMethod: 'cash' as 'cash' | 'card',
        durationMinutes: '' as number | ''
    });

    // Overbooking Logic
    const [isOverbooking, setIsOverbooking] = useState(false);
    const [availabilityWarning, setAvailabilityWarning] = useState<string | null>(null);

    /** Duración del turno que se está creando: la escrita, o la del servicio elegido, o 30 min. */
    const getNewBookingDuration = (): number => {
        if (bookingCaps.extended && Number(newBooking.durationMinutes) > 0) return Number(newBooking.durationMinutes);
        const selectedService = findBookingService({ serviceId: newBooking.serviceId, serviceName: newBooking.serviceName }, services);
        const minutes = selectedService ? parseDuration(selectedService.duration) : 0;
        return minutes > 0 ? minutes : 30;
    };

    // Check availability and autocomplete client data
    React.useEffect(() => {
        if (isCreating && newBooking.time) {
            const duration = getNewBookingDuration();
            const ctx = { bookings, services, team, professionalBlocks, timeBlocks: [] };
            const isAvailable = isSlotFree(newBooking.date, newBooking.time, duration, ctx);

            if (!isAvailable) {
                const overlapping = findOverlappingBookings(newBooking.date, newBooking.time, duration, bookings, services);
                setAvailabilityWarning(describeScheduleConflict(overlapping));
                setIsOverbooking(true);
            } else {
                setAvailabilityWarning(null);
                setIsOverbooking(false);
            }
        } else {
            setAvailabilityWarning(null);
            setIsOverbooking(false);
        }

        // Client Autocomplete Logic
        if (newBooking.clientPhone.length >= 8) {
            const normalizedNewPhone = newBooking.clientPhone.replace(/[\s\-\+]/g, '');
            // Find the most recent booking with this phone number
            const existingBooking = [...bookings]
                .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
                .find(b => b.clientPhone && b.clientPhone.replace(/[\s\-\+]/g, '').includes(normalizedNewPhone));

            if (existingBooking && !newBooking.clientName) {
                setNewBooking(prev => ({
                    ...prev,
                    clientName: existingBooking.clientName
                }));
            }
        }
    }, [newBooking.date, newBooking.time, newBooking.professionalId, newBooking.clientPhone, newBooking.serviceId, newBooking.serviceName, newBooking.durationMinutes, isCreating, bookings]);

    /** Validación del campo duración (obligatorio si el servicio no está en la lista). */
    const validateNewBookingDuration = (): boolean => {
        if (!bookingCaps.extended) return true;
        const value = Number(newBooking.durationMinutes);
        if (!newBooking.serviceId && !(value > 0)) {
            alert('Indica la duración en minutos: el servicio no está en la lista y la agenda necesita saber cuánto dura.');
            return false;
        }
        if (newBooking.durationMinutes !== '' && !(value > 0 && value <= 720)) {
            alert('La duración debe estar entre 1 y 720 minutos.');
            return false;
        }
        return true;
    };

    const findFreshConflict = useFreshConflict();

    /**
     * Relee el día justo antes de guardar. Si el turno nuevo choca con alguno que todavía no aparecía
     * en el aviso (por ejemplo, una reserva web recién hecha), pide confirmación.
     */
    const confirmNewBooking = async (): Promise<boolean> => {
        const durationMinutes = getNewBookingDuration();
        const shown = new Set(findOverlappingBookings(newBooking.date, newBooking.time, durationMinutes, bookings, services).map(b => b.id));
        const conflict = await findFreshConflict({ dateStr: newBooking.date, time: newBooking.time, durationMinutes });
        if (!conflict || conflict.overlapping.every(b => shown.has(b.id))) return true;
        return window.confirm(`${conflict.message}\n\n¿Guardar igual?`);
    };

    /** Cambia el estado. Reactivar un turno cancelado o ausente vuelve a ocupar su horario: se revisa que siga libre. */
    const handleStatusChange = async (booking: Booking, status: Booking['status']) => {
        if (!isActiveBooking(booking) && isActiveBooking({ status })) {
            const conflict = await findFreshConflict({
                dateStr: booking.date.slice(0, 10), time: booking.time,
                durationMinutes: getBookingDuration(booking, services), excludeIds: [booking.id]
            });
            if (conflict && conflict.overlapping.length > 0 && !window.confirm(`${conflict.message}\n\n¿Cambiar el estado igual?`)) return;
        }
        await updateBookingStatus(booking.id, status);
    };

    // Cambios hechos por clientas desde su link que la dueña todavía no vio (agrupados por cita).
    const pendingClientChanges = React.useMemo(() => {
        if (!bookingCaps.extended) return [];
        const groups = new Map<string, Booking[]>();
        bookings.filter(b => b.modifiedByClient).forEach(b => {
            const key = b.groupId || b.id;
            groups.set(key, [...(groups.get(key) || []), b]);
        });
        return Array.from(groups.values())
            .map(list => [...list].sort((a, b) => a.time.localeCompare(b.time)))
            .sort((a, b) => (a[0].date + a[0].time).localeCompare(b[0].date + b[0].time));
    }, [bookings, bookingCaps.extended]);

    const getProfessionalName = (id?: string) => {
        if (!id) return 'Sin Asignar';
        const member = team.find(m => m.id === id);
        return member ? member.name : 'Desconocido';
    };

    const statusColors = {
        pending: 'bg-yellow-50 text-yellow-600 border-yellow-100',
        confirmed: 'bg-emerald-50 text-emerald-600 border-emerald-100',
        attended: 'bg-blue-50 text-blue-600 border-blue-100',
        absent: 'bg-red-50 text-red-600 border-red-100',
        cancelled: 'bg-stone-100 text-stone-500 border-stone-200',
    };

    const statusLabels = {
        pending: 'PENDIENTE',
        confirmed: 'CONFIRMADO',
        attended: 'ATENDIDO',
        absent: 'AUSENTE',
        cancelled: 'CANCELADO',
    };

    const filteredBookings = bookings.filter(b => {
        // Filter by date (ensure we compare YYYY-MM-DD parts)
        const bookingDate = b.date.split('T')[0];
        const isSelectedDate = bookingDate === selectedDate;

        // If showHistorical is ON and a specific status is filtered (not 'all'), we show cross-dates
        // BUT if it's 'all', we ALWAYS stick to selected date to avoid chaos
        if (!showHistorical || filterStatus === 'all') {
            if (!isSelectedDate) return false;
        }

        // Filter by status
        if (filterStatus === 'all') return true;
        return b.status === filterStatus;
    }).sort((a, b) => {
        const timeA = a.time.padStart(5, '0');
        const timeB = b.time.padStart(5, '0');
        return timeA.localeCompare(timeB);
    });

    const getWhatsAppLink = (booking: Booking) => {
        if (!booking.clientPhone) return '';

        let phone = booking.clientPhone.replace(/\D/g, '');
        // Si el formato original NO tenía un '+', asumimos que es un número local de España
        // y le agregamos el 34 al principio.
        if (!booking.clientPhone.includes('+')) {
            phone = '34' + phone;
        }

        // Usar formato simple DD/MM
        const dateParts = booking.date.split('T')[0].split('-');
        const date = `${dateParts[2]}/${dateParts[1]}`;
        const time = booking.time;

        const message = `Hola ${booking.clientName}! 👋 Te recordamos tu turno para *${booking.serviceName}* el día *${date}* a las *${time} hs*.

En cuanto al pago, por favor ten en cuenta:
💶 Puedes pagar en efectivo o por transferencia bancaria (te daré el IBAN el día de la cita).

Te esperamos en 📍Shay Beauty Clinic. Av Nabeul 14`;

        return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    };

    const handlePrint = () => {
        const printContent = document.getElementById('daily-summary-content');
        if (!printContent) return;

        const originalContent = document.body.innerHTML;
        const summaryHtml = printContent.innerHTML;

        document.body.innerHTML = `
            <div style="padding: 40px; font-family: sans-serif; color: #1c1917;">
                <div style="text-align: center; margin-bottom: 30px;">
                    <h1 style="font-family: serif; margin: 0;">Arqueo de Caja - ${formatDate(new Date(selectedSummaryDate + 'T12:00:00'))}</h1>
                    <p style="color: #78716c; margin: 5px 0;">Resumen detallado de ingresos</p>
                </div>
                <hr style="border: none; border-top: 1px solid #e7e5e4; margin-bottom: 30px;">
                ${summaryHtml}
                <div style="margin-top: 50px; border-top: 1px solid #e7e5e4; padding-top: 20px; font-size: 11px; color: #a8a29e; text-align: center; letter-spacing: 1px; text-transform: uppercase;">
                    Beauty Room by Shay - Sistema de Gestión
                </div>
            </div>
            <style>
                .print-section { margin-bottom: 25px; border: 1px solid #e7e5e4; padding: 20px; border-radius: 12px; }
                .print-title { font-weight: bold; font-size: 14px; text-transform: uppercase; color: #78716c; margin-bottom: 15px; border-bottom: 1px solid #f5f5f4; padding-bottom: 8px; }
                .print-item { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #f5f5f4; font-size: 13px; }
                .print-total { font-size: 20px; font-weight: bold; margin-top: 10px; text-align: right; }
            </style>
        `;

        window.print();
        document.body.innerHTML = originalContent;
        window.location.reload();
    };

    const targetDateBookings = bookings.filter(b => b.date.startsWith(selectedSummaryDate) && (b.status === 'confirmed' || b.status === 'attended'));

    // Debug logging with table for better visibility
    console.log('📊 ===== ARQUEO DE CAJA DEBUG =====');
    console.log('Fecha seleccionada:', selectedSummaryDate);
    console.log('Total de reservas en sistema:', bookings.length);

    if (bookings.length > 0) {
        console.table(bookings.map(b => ({
            Cliente: b.clientName,
            Fecha: b.date,
            'Fecha (primeros 10)': b.date.substring(0, 10),
            Estado: b.status,
            Precio: b.price,
            Pago: b.paymentMethod
        })));
    }

    console.log('Reservas filtradas (confirmed/attended del día):', targetDateBookings.length);
    if (targetDateBookings.length > 0) {
        console.table(targetDateBookings.map(b => ({
            Cliente: b.clientName,
            Precio: b.price,
            Pago: b.paymentMethod
        })));
    }

    const cashTotal = targetDateBookings
        .reduce((sum, b) => {
            if (b.paymentMethod === 'cash') return sum + (b.price || 0);
            if (b.paymentMethod === 'mixed' && b.cashAmount) return sum + b.cashAmount;
            return sum;
        }, 0);

    const cardTotal = targetDateBookings
        .reduce((sum, b) => {
            if (b.paymentMethod === 'card') return sum + (b.price || 0);
            if (b.paymentMethod === 'mixed' && b.cardAmount) return sum + b.cardAmount;
            return sum;
        }, 0);

    const cashBookings = targetDateBookings.filter(b => b.paymentMethod === 'cash' || (b.paymentMethod === 'mixed' && (b.cashAmount || 0) > 0));
    const cardBookings = targetDateBookings.filter(b => b.paymentMethod === 'card' || (b.paymentMethod === 'mixed' && (b.cardAmount || 0) > 0));

    // Expenses Calculation for Net Balance
    const targetDateExpenses = expenses.filter(e => e.date === selectedSummaryDate);

    const cashExpenses = targetDateExpenses.filter(e => e.paymentMethod === 'cash');
    const cashExpensesTotal = cashExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

    const cardExpenses = targetDateExpenses.filter(e => e.paymentMethod === 'card' || e.paymentMethod === 'transfer');
    const cardExpensesTotal = cardExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);

    return (
        <div className="space-y-6 relative">
            <div className="absolute -top-10 right-0">
                <button
                    onClick={() => setIsSummaryOpen(!isSummaryOpen)}
                    className="text-[#3b82f6] hover:underline text-[10px] font-bold uppercase flex items-center gap-1"
                >
                    <span className="text-[8px]">{isSummaryOpen ? '▼' : '▶'}</span> Realizar Arqueo de Caja
                </button>
            </div>

            <Card>
                <div className="flex flex-col xl:flex-row justify-between items-start xl:items-center gap-6 mb-10">
                    <h2 className="text-2xl font-serif font-bold text-stone-800">
                        Agenda de Turnos
                    </h2>

                    <div className="flex flex-row xl:flex-wrap gap-2 items-center w-full xl:w-auto overflow-x-auto pb-2 xl:pb-0 scrollbar-hide">
                        <label className="text-xs font-bold text-stone-400 uppercase hidden md:inline mr-2 whitespace-nowrap">Filtrar por:</label>
                        {[
                            { id: 'all', label: 'Todos' },
                            { id: 'pending', label: 'Pendientes' },
                            { id: 'confirmed', label: 'Confirmados' },
                            { id: 'attended', label: 'Atendidos' },
                            { id: 'absent', label: 'Ausentes' },
                            ...(bookingCaps.extended ? [{ id: 'cancelled', label: 'Cancelados' }] : [])
                        ].map(status => (
                            <button
                                key={status.id}
                                onClick={() => {
                                    setFilterStatus(status.id);
                                    if (status.id === 'all') setShowHistorical(false);
                                }}
                                className={`px-4 py-2 rounded-xl text-xs font-bold transition-all border whitespace-nowrap ${filterStatus === status.id
                                    ? 'bg-stone-800 text-white border-stone-800 shadow-md'
                                    : 'bg-white text-stone-500 border-stone-200 hover:border-gold-300'
                                    }`}
                            >
                                {status.label}
                            </button>
                        ))}

                        {filterStatus !== 'all' && (
                            <button
                                onClick={() => setShowHistorical(!showHistorical)}
                                className={`ml-2 px-4 py-2 rounded-xl text-xs font-bold transition-all border flex items-center gap-2 ${showHistorical
                                    ? 'bg-amber-100 text-amber-700 border-amber-200 shadow-sm'
                                    : 'bg-stone-50 text-stone-400 border-stone-100 hover:bg-stone-100 font-normal'
                                    }`}
                            >
                                {showHistorical ? '📅 MOSTRANDO HISTÓRICO' : '🔍 VER HISTÓRICO'}
                            </button>
                        )}
                    </div>

                    <div className="flex items-center justify-between w-full xl:w-auto gap-2 border-t xl:border-t-0 border-stone-100 pt-4 xl:pt-0">
                        <label className="text-xs font-bold text-stone-400 uppercase hidden md:inline">Fecha:</label>
                        <div className="flex items-center gap-1">
                            <button
                                onClick={() => {
                                    const date = new Date(selectedDate);
                                    date.setDate(date.getDate() - 1);
                                    setSelectedDate(date.toISOString().split('T')[0]);
                                }}
                                className="p-2 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg transition-colors"
                            >
                                ◀
                            </button>
                            <input
                                type="date"
                                value={selectedDate}
                                onChange={(e) => setSelectedDate(e.target.value)}
                                className="bg-stone-50 border border-stone-200 text-stone-600 text-sm rounded-xl px-4 py-2 outline-none focus:border-gold-300"
                            />
                            <button
                                onClick={() => {
                                    const date = new Date(selectedDate);
                                    date.setDate(date.getDate() + 1);
                                    setSelectedDate(date.toISOString().split('T')[0]);
                                }}
                                className="p-2 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg transition-colors"
                            >
                                ▶
                            </button>
                        </div>
                    </div>
                </div>

                {/* Manual Booking Form */}
                <div className="mb-8">
                    <Button
                        variant="gold"
                        fullWidth
                        onClick={() => setIsCreating(!isCreating)}
                        className="mb-4"
                    >
                        {isCreating ? 'CANCELAR' : '+ NUEVA RESERVA MANUAL'}
                    </Button>

                    {isCreating && (
                        <div className="bg-stone-50 p-6 rounded-2xl border border-gold-100 animate-in slide-in-from-top-4">
                            <h3 className="font-serif font-bold text-stone-800 mb-6 text-xl">Nueva Reserva</h3>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Nombre del Cliente</label>
                                        <input
                                            type="text"
                                            value={newBooking.clientName}
                                            onChange={e => setNewBooking({ ...newBooking, clientName: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                            placeholder="Ej: Maria Garcia"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">WhatsApp/Teléfono</label>
                                        <div className="flex gap-2">
                                            <select
                                                value={newBooking.countryCode}
                                                onChange={e => setNewBooking({ ...newBooking, countryCode: e.target.value })}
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
                                                value={newBooking.clientPhone}
                                                onChange={e => setNewBooking({ ...newBooking, clientPhone: e.target.value })}
                                                className="flex-1 px-4 py-3 rounded-xl border border-stone-200"
                                                placeholder="Número"
                                            />
                                        </div>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Servicio</label>
                                        <select
                                            value={(newBooking as any).serviceId || 'custom'}
                                            onChange={e => {
                                                const val = e.target.value;
                                                if (val === 'custom') {
                                                    setNewBooking({ ...newBooking, serviceId: '', serviceName: '', price: '', durationMinutes: '' });
                                                } else {
                                                    const s = services.find(serv => serv.id === val);
                                                    if (s) {
                                                        const minutes = parseDuration(s.duration);
                                                        setNewBooking({ 
                                                            ...newBooking, 
                                                            serviceId: s.id, 
                                                            serviceName: s.name, 
                                                            price: s.promo_price || s.price,
                                                            durationMinutes: minutes > 0 ? minutes : ''
                                                        });
                                                    }
                                                }
                                            }}
                                            className="w-full px-4 py-3 rounded-xl border border-stone-200 bg-white mb-2"
                                        >
                                            <option value="custom">-- Servicio Personalizado / Otro --</option>
                                            {services.map(s => (
                                                <option key={s.id} value={s.id}>{s.name} (€{s.promo_price || s.price})</option>
                                            ))}
                                        </select>
                                        
                                        {(!(newBooking as any).serviceId || (newBooking as any).serviceId === '') && (
                                            <input
                                                type="text"
                                                value={newBooking.serviceName}
                                                onChange={e => setNewBooking({ ...newBooking, serviceName: e.target.value })}
                                                className="w-full px-4 py-3 rounded-xl border border-stone-200 animate-in fade-in slide-in-from-top-1"
                                                placeholder="Nombre del servicio personalizado"
                                            />
                                        )}
                                        <p className="text-xs text-stone-400 mt-1">Selecciona un servicio o escribe uno personalizado</p>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Precio (€)</label>
                                        <input
                                            type="number"
                                            value={newBooking.price}
                                            onChange={e => setNewBooking({ ...newBooking, price: parseFloat(e.target.value) || 0 })}
                                            className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                            placeholder="0"
                                            min="0"
                                            step="0.01"
                                        />
                                    </div>
                                    {bookingCaps.extended && (
                                        <div>
                                            <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">
                                                Duración (minutos){!newBooking.serviceId && ' *'}
                                            </label>
                                            <input
                                                type="number"
                                                value={newBooking.durationMinutes}
                                                onChange={e => setNewBooking({ ...newBooking, durationMinutes: e.target.value === '' ? '' : Math.max(0, parseInt(e.target.value, 10) || 0) })}
                                                className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                                placeholder="Ej: 90"
                                                min="5"
                                                max="720"
                                                step="5"
                                            />
                                            <p className="text-xs text-stone-400 mt-1">La web no ofrecerá este rango horario a otras clientas.</p>
                                        </div>
                                    )}
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Profesional</label>
                                        <select
                                            value={newBooking.professionalId}
                                            onChange={e => setNewBooking({ ...newBooking, professionalId: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                        >
                                            <option value="">Cualquiera</option>
                                            {team.map(t => (
                                                <option key={t.id} value={t.id}>{t.name}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <div className="space-y-4">
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Fecha</label>
                                        <input
                                            type="date"
                                            value={newBooking.date}
                                            onChange={e => setNewBooking({ ...newBooking, date: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                        />
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Hora</label>
                                        <select
                                            value={newBooking.time}
                                            onChange={e => setNewBooking({ ...newBooking, time: e.target.value })}
                                            className="w-full px-4 py-3 rounded-xl border border-stone-200"
                                        >
                                            {getSlotsForDate(new Date(newBooking.date + 'T12:00:00'), 15).map(t => (
                                                <option key={t} value={t}>{t}</option>
                                            ))}
                                        </select>
                                    </div>
                                    <div>
                                        <label className="block text-xs font-bold text-stone-400 mb-2 uppercase">Método de Pago</label>
                                        <div className="flex gap-4">
                                            <button
                                                onClick={() => setNewBooking({ ...newBooking, paymentMethod: 'cash' })}
                                                className={`flex-1 py-3 rounded-xl border transition-all font-bold text-xs ${newBooking.paymentMethod === 'cash' ? 'bg-[#C5A02E] text-white border-[#C5A02E]' : 'bg-white text-stone-400 border-stone-200'}`}
                                            >
                                                EFECTIVO
                                            </button>
                                            <button
                                                onClick={() => setNewBooking({ ...newBooking, paymentMethod: 'card' })}
                                                className={`flex-1 py-3 rounded-xl border transition-all font-bold text-xs ${newBooking.paymentMethod === 'card' ? 'bg-[#C5A02E] text-white border-[#C5A02E]' : 'bg-white text-stone-400 border-stone-200'}`}
                                            >
                                                TARJETA
                                            </button>
                                        </div>
                                    </div>

                                    <div className="pt-2 flex flex-col gap-2">
                                        {availabilityWarning && (
                                            <div className="bg-amber-50 border border-amber-200 p-4 rounded-xl mb-2 animate-in pulse duration-500">
                                                <p className="text-amber-700 text-xs font-bold flex items-center gap-2">
                                                    <span className="text-lg">⚠️</span> {availabilityWarning}
                                                </p>
                                            </div>
                                        )}
                                        <Button
                                            disabled={isSaving}
                                            variant={isOverbooking ? 'outline' : 'gold'}
                                            className={isOverbooking ? 'border-amber-200 text-amber-700 hover:bg-amber-50' : ''}
                                            onClick={async () => {
                                                if (!newBooking.clientName || !newBooking.serviceName) {
                                                    alert('Por favor complete Nombre y Servicio');
                                                    return;
                                                }
                                                if (!validateNewBookingDuration()) return;

                                                setIsSaving(true);
                                                if (!(await confirmNewBooking())) {
                                                    setIsSaving(false);
                                                    return;
                                                }
                                                const paddedTime = newBooking.time.padStart(5, '0');
                                                const bookingToAdd: any = {
                                                    id: crypto.randomUUID(),
                                                    clientName: newBooking.clientName,
                                                    clientPhone: newBooking.clientPhone ? `${newBooking.countryCode} ${newBooking.clientPhone}`.trim() : '',
                                                    serviceId: (newBooking as any).serviceId || undefined,
                                                    serviceName: newBooking.serviceName,
                                                    price: newBooking.price,
                                                    paymentMethod: newBooking.paymentMethod,
                                                    date: `${newBooking.date}T${paddedTime}:00+01:00`,
                                                    time: paddedTime,
                                                    createdAt: new Date().toISOString(),
                                                    status: 'confirmed',
                                                    professionalId: newBooking.professionalId || undefined,
                                                    durationMinutes: bookingCaps.extended && Number(newBooking.durationMinutes) > 0 ? Number(newBooking.durationMinutes) : null
                                                };

                                                const success = await addBooking(bookingToAdd);

                                                if (success) {
                                                    setIsCreating(false);
                                                    setNewBooking({
                                                        clientName: '',
                                                        countryCode: '+34',
                                                        clientPhone: '',
                                                        serviceId: '',
                                                        serviceName: '',
                                                        price: '' as any,
                                                        professionalId: '',
                                                        date: new Date().toISOString().split('T')[0],
                                                        time: '10:00',
                                                        paymentMethod: 'cash',
                                                        durationMinutes: ''
                                                    });
                                                }
                                                setIsSaving(false);
                                            }}
                                        >
                                            {isSaving ? 'GUARDANDO...' : 'GUARDAR TURNO'}
                                        </Button>

                                        <Button
                                            disabled={isSaving}
                                            onClick={async () => {
                                                if (!newBooking.clientName || !newBooking.serviceName) {
                                                    alert('Por favor complete Nombre y Servicio');
                                                    return;
                                                }
                                                if (!validateNewBookingDuration()) return;

                                                setIsSaving(true);
                                                if (!(await confirmNewBooking())) {
                                                    setIsSaving(false);
                                                    return;
                                                }
                                                const paddedTime = newBooking.time.padStart(5, '0');
                                                const bookingToAdd: any = {
                                                    id: crypto.randomUUID(),
                                                    clientName: newBooking.clientName,
                                                    clientPhone: newBooking.clientPhone ? `${newBooking.countryCode} ${newBooking.clientPhone}`.trim() : '',
                                                    serviceId: (newBooking as any).serviceId || undefined,
                                                    serviceName: newBooking.serviceName,
                                                    price: newBooking.price,
                                                    paymentMethod: newBooking.paymentMethod,
                                                    date: `${newBooking.date}T${paddedTime}:00+01:00`,
                                                    time: paddedTime,
                                                    createdAt: new Date().toISOString(),
                                                    status: 'confirmed',
                                                    professionalId: newBooking.professionalId || undefined,
                                                    durationMinutes: bookingCaps.extended && Number(newBooking.durationMinutes) > 0 ? Number(newBooking.durationMinutes) : null
                                                };

                                                const success = await addBooking(bookingToAdd);

                                                if (success) {
                                                    // For "Add Another", we keep the form open and the data
                                                    alert('Turno guardado correctamente. Puedes editar los datos para el siguiente turno.');
                                                }
                                                setIsSaving(false);
                                            }}
                                        >
                                            {isSaving ? 'GUARDANDO...' : 'GUARDAR Y AGENDAR OTRO'}
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {isSummaryOpen && (
                    <div className="mb-8 p-6 bg-stone-50 rounded-2xl border border-stone-100 animate-in slide-in-from-top-2">
                        <div className="flex flex-col md:flex-row justify-between items-center mb-6 gap-4 print:hidden">
                            <h3 className="font-bold text-stone-800">Cierre de Caja Diario</h3>
                            <div className="flex items-center gap-2">
                                <button
                                    onClick={() => {
                                        const date = new Date(selectedSummaryDate);
                                        date.setDate(date.getDate() - 1);
                                        const newDateStr = date.toISOString().split('T')[0];
                                        setSelectedSummaryDate(newDateStr);
                                    }}
                                    className="p-1 px-3 rounded-md bg-white border border-stone-200 hover:bg-stone-50 text-stone-500 font-bold"
                                >
                                    ◀
                                </button>
                                <label htmlFor="summaryDate" className="text-xs text-stone-500 font-bold uppercase hidden">FECHA:</label>
                                <input
                                    type="date"
                                    id="summaryDate"
                                    value={selectedSummaryDate}
                                    onChange={(e) => setSelectedSummaryDate(e.target.value)}
                                    className="px-3 py-1.5 rounded-lg border border-stone-200 text-sm outline-none focus:border-gold-300"
                                />
                                <button
                                    onClick={() => {
                                        const date = new Date(selectedSummaryDate);
                                        date.setDate(date.getDate() + 1);
                                        const newDateStr = date.toISOString().split('T')[0];
                                        setSelectedSummaryDate(newDateStr);
                                    }}
                                    className="p-1 px-3 rounded-md bg-white border border-stone-200 hover:bg-stone-50 text-stone-500 font-bold"
                                >
                                    ▶
                                </button>
                            </div>
                        </div>

                        <div id="daily-summary-content">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="print-section">
                                    <h4 className="text-xs font-bold text-stone-400 uppercase mb-4 print-title">Efectivo</h4>
                                    <div className="space-y-2 mb-4">
                                        {cashBookings.map(b => (
                                            <div key={b.id} className="flex justify-between text-sm py-1 border-b border-stone-100 print-item">
                                                <span className="text-stone-600">{b.clientName} {b.paymentMethod === 'mixed' && '(Mix)'}</span>
                                                <span className="font-bold">€{(b.paymentMethod === 'mixed' ? b.cashAmount : b.price)?.toLocaleString()}</span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="text-right print-total">
                                        <p className="text-xs text-stone-400 font-bold">TOTAL EFECTIVO</p>
                                        <p className="text-2xl font-bold text-emerald-600">€{cashTotal.toLocaleString()}</p>
                                    </div>

                                    {/* Gastos en Efectivo */}
                                    <div className="mt-8 pt-4 border-t border-dashed border-stone-200">
                                        <h4 className="text-xs font-bold text-stone-400 uppercase mb-4 print-title">Gastos (Efectivo)</h4>
                                        <div className="space-y-2 mb-4">
                                            {cashExpenses.length === 0 ? (
                                                <p className="text-xs text-stone-300 italic">No hay gastos.</p>
                                            ) : (
                                                cashExpenses.map(e => (
                                                    <div key={e.id} className="flex justify-between text-sm py-1 border-b border-stone-100 print-item">
                                                        <span className="text-stone-600 text-xs">{e.categoryName} - {e.description || 'Sin descripción'}</span>
                                                        <span className="font-bold text-red-400">-€{e.amount.toLocaleString()}</span>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                        <div className="text-right">
                                            <p className="text-xs text-stone-400 font-bold">TOTAL GASTOS</p>
                                            <p className="text-xl font-bold text-red-500">-€{cashExpensesTotal.toLocaleString()}</p>
                                        </div>
                                    </div>

                                    {/* Neto Efectivo */}
                                    <div className="mt-6 pt-4 border-t-2 border-stone-200">
                                        <div className="text-right print-total">
                                            <p className="text-xs text-stone-800 font-bold uppercase tracking-widest">NETO EN CAJA</p>
                                            <p className="text-3xl font-bold text-stone-800">€{(cashTotal - cashExpensesTotal).toLocaleString()}</p>
                                        </div>
                                    </div>
                                </div>

                                <div className="print-section">
                                    <h4 className="text-xs font-bold text-stone-400 uppercase mb-4 print-title">Tarjeta / Banco</h4>
                                    <div className="space-y-2 mb-4">
                                        {cardBookings.map(b => (
                                            <div key={b.id} className="flex justify-between text-sm py-1 border-b border-stone-100 print-item">
                                                <span className="text-stone-600">{b.clientName} {b.paymentMethod === 'mixed' && '(Mix)'}</span>
                                                <span className="font-bold">€{(b.paymentMethod === 'mixed' ? b.cardAmount : b.price)?.toLocaleString()}</span>
                                            </div>
                                        ))}
                                    </div>
                                    <div className="text-right print-total">
                                        <p className="text-xs text-stone-400 font-bold">TOTAL TARJETA</p>
                                        <p className="text-2xl font-bold text-blue-600">€{cardTotal.toLocaleString()}</p>
                                    </div>

                                    {/* Gastos en Tarjeta */}
                                    <div className="mt-8 pt-4 border-t border-dashed border-stone-200">
                                        <h4 className="text-xs font-bold text-stone-400 uppercase mb-4 print-title">Gastos (Tarjeta/Transf)</h4>
                                        <div className="space-y-2 mb-4">
                                            {cardExpenses.length === 0 ? (
                                                <p className="text-xs text-stone-300 italic">No hay gastos.</p>
                                            ) : (
                                                cardExpenses.map(e => (
                                                    <div key={e.id} className="flex justify-between text-sm py-1 border-b border-stone-100 print-item">
                                                        <span className="text-stone-600 text-xs">{e.categoryName} - {e.description || 'Sin descripción'}</span>
                                                        <span className="font-bold text-red-400">-€{e.amount.toLocaleString()}</span>
                                                    </div>
                                                ))
                                            )}
                                        </div>
                                        <div className="text-right">
                                            <p className="text-xs text-stone-400 font-bold">TOTAL GASTOS</p>
                                            <p className="text-xl font-bold text-red-500">-€{cardExpensesTotal.toLocaleString()}</p>
                                        </div>
                                    </div>

                                    {/* Neto Tarjeta */}
                                    <div className="mt-6 pt-4 border-t-2 border-stone-200">
                                        <div className="text-right print-total">
                                            <p className="text-xs text-stone-800 font-bold uppercase tracking-widest">NETO BANCO</p>
                                            <p className="text-3xl font-bold text-stone-800">€{(cardTotal - cardExpensesTotal).toLocaleString()}</p>
                                        </div>
                                    </div>
                                </div>

                                {/* Resumen Global */}
                                <div className="md:col-span-2 mt-8 pt-6 border-t-4 border-stone-100 print-section">
                                    <div className="flex justify-between items-center bg-stone-50 p-6 rounded-2xl">
                                        <div>
                                            <p className="text-xs font-bold text-stone-400 uppercase mb-1">BALANCE FINAL DEL DÍA</p>
                                            <h3 className="text-4xl font-serif font-bold text-stone-800">
                                                €{((cashTotal + cardTotal) - (cashExpensesTotal + cardExpensesTotal)).toLocaleString()}
                                            </h3>
                                        </div>
                                        <div className="text-right text-xs space-y-1 text-stone-400">
                                            <p>Ingresos Totales: <span className="text-emerald-600 font-bold">+€{(cashTotal + cardTotal).toLocaleString()}</span></p>
                                            <p>Gastos Totales: <span className="text-red-500 font-bold">-€{(cashExpensesTotal + cardExpensesTotal).toLocaleString()}</span></p>
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="mt-8 flex justify-center border-t border-stone-100 pt-6 print:hidden">
                            <Button variant="outline" onClick={handlePrint}>
                                🖨️ Descargar Reporte PDF
                            </Button>
                        </div>
                    </div>
                )}

                {pendingClientChanges.length > 0 && (
                    <div className="mb-6 p-4 rounded-2xl bg-violet-50/70 border border-violet-200">
                        <p className="text-xs font-bold text-violet-700 uppercase mb-3">
                            Cambios hechos por clientas ({pendingClientChanges.length})
                        </p>
                        <div className="space-y-2">
                            {pendingClientChanges.map(group => {
                                const first = group[0];
                                const cancelled = group.every(b => b.status === 'cancelled');
                                return (
                                    <div key={first.groupId || first.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                                        <span className="text-stone-700">
                                            <strong>{first.clientName}</strong> — {formatDate(first.date)}, {first.time}
                                            {' · '}{group.map(b => b.serviceName.trim()).join(' + ')}
                                            <span className={`ml-2 text-[10px] font-bold uppercase ${cancelled ? 'text-stone-500' : 'text-violet-700'}`}>
                                                {cancelled ? 'Cancelada' : 'Modificada'}
                                            </span>
                                        </span>
                                        <span className="flex gap-3">
                                            <button
                                                onClick={() => { setFilterStatus('all'); setShowHistorical(false); setSelectedDate(first.date.slice(0, 10)); }}
                                                className="text-[10px] font-bold text-blue-600 hover:text-blue-800 uppercase"
                                            >
                                                Ver día
                                            </button>
                                            <button
                                                onClick={() => markChangeSeen(group.map(b => b.id))}
                                                className="text-[10px] font-bold text-violet-600 hover:text-violet-800 uppercase"
                                            >
                                                ✓ Visto
                                            </button>
                                        </span>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                <div className="space-y-3 max-h-[600px] overflow-y-auto pr-2 custom-scrollbar">
                    {filteredBookings.length === 0 ? (
                        <div className="text-center py-16 text-stone-400 italic bg-white rounded-xl border-2 border-dashed border-stone-100">
                            No hay turnos con este filtro.
                        </div>
                    ) : (
                        filteredBookings.map((booking) => (
                            <div
                                key={booking.id}
                                className={`bg-white border hover:border-gold-200 p-5 rounded-2xl transition-all group active:scale-[0.98] ${booking.modifiedByClient ? 'border-violet-200 ring-1 ring-violet-100' : 'border-stone-100'} ${booking.status === 'cancelled' ? 'opacity-60' : ''}`}
                            >
                                <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                                    <div className="flex-1">
                                        <div className="flex items-center gap-3 mb-1">
                                            <h3 className="font-bold text-stone-700 text-lg">{booking.clientName}</h3>
                                            <span className={`text-[10px] font-bold px-3 py-1 rounded-full border ${statusColors[booking.status as keyof typeof statusColors || 'pending']}`}>
                                                {statusLabels[booking.status as keyof typeof statusLabels || 'pending']}
                                            </span>
                                        </div>
                                        {booking.clientPhone && (
                                            <p className="text-stone-500 text-xs font-mono mb-1">📞 {booking.clientPhone}</p>
                                        )}
                                        <p className={`text-stone-400 text-sm font-medium mb-3 ${booking.status === 'cancelled' ? 'line-through' : ''}`}>
                                            {booking.serviceName} • {getProfessionalName(booking.professionalId)}
                                            {bookingCaps.extended && booking.status !== 'cancelled' && (
                                                hasUnknownDuration(booking, services) ? (
                                                    <span className="ml-2 text-[10px] font-bold text-amber-600 not-italic" title="Edita el turno e indica la duración para que la web no ofrezca este horario a otra clienta">
                                                        ⏱ sin duración (cuenta 30 min)
                                                    </span>
                                                ) : booking.durationMinutes ? (
                                                    <span className="ml-2 text-[10px] text-stone-400">⏱ {formatDurationLabel(booking.durationMinutes)}</span>
                                                ) : null
                                            )}
                                        </p>
                                        {booking.modifiedByClient && (
                                            <div className="flex items-center gap-2 mb-3">
                                                <span className="text-[10px] font-bold px-3 py-1 rounded-full bg-violet-50 text-violet-700 border border-violet-200">
                                                    {booking.status === 'cancelled' ? 'CANCELADO POR LA CLIENTA' : 'MODIFICADO POR LA CLIENTA'}
                                                </span>
                                                <button
                                                    onClick={() => markChangeSeen([booking.id])}
                                                    className="text-[10px] font-bold text-violet-600 hover:text-violet-800 uppercase"
                                                >
                                                    ✓ Visto
                                                </button>
                                            </div>
                                        )}

                                        <div className="flex items-center gap-4 text-xs">
                                            <span className="text-stone-400 font-bold">
                                                💵 €{booking.price?.toLocaleString()} •
                                                {booking.paymentMethod === 'cash' ? ' Efectivo' :
                                                    booking.paymentMethod === 'card' ? ' Tarjeta' :
                                                        ` Mixto (€${booking.cashAmount || 0} / €${booking.cardAmount || 0})`}
                                            </span>
                                        </div>
                                    </div>

                                    <div className="flex flex-wrap items-center justify-between gap-4 w-full md:w-auto mt-2 md:mt-0">
                                        <div className="text-right hidden md:block mr-4">
                                            <p className="text-xs text-stone-400 font-bold uppercase">{formatDate(booking.date)}</p>
                                            <p className="text-2xl font-serif font-bold text-stone-800">{booking.time}</p>
                                        </div>

                                        <select
                                            value={booking.status || 'pending'}
                                            onChange={(e) => handleStatusChange(booking, e.target.value as Booking['status'])}
                                            className="text-xs font-bold border border-stone-200 rounded-lg px-3 py-2 outline-none focus:border-gold-300 cursor-pointer"
                                        >
                                            <option value="pending">PENDIENTE</option>
                                            <option value="confirmed">CONFIRMADO</option>
                                            <option value="attended">ATENDIDO</option>
                                            <option value="absent">AUSENTE</option>
                                            {(bookingCaps.extended || booking.status === 'cancelled') && (
                                                <option value="cancelled">CANCELADO</option>
                                            )}
                                        </select>

                                        <div className="flex gap-2">
                                            <button
                                                onClick={() => {
                                                    // Normalize legacy data: if phone doesn't start with +, prepend +34
                                                    // This ensures the modal parsing logic works correctly (it expects "+Code Number")
                                                    let phone = booking.clientPhone || '';
                                                    if (phone && !phone.includes('+')) {
                                                        phone = `+34 ${phone}`;
                                                    }

                                                    setEditingBooking({
                                                        ...booking,
                                                        clientPhone: phone
                                                    });
                                                }}
                                                className="p-2 text-stone-300 hover:text-blue-500 transition-colors"
                                                title="Editar Reserva"
                                            >
                                                ✏️
                                            </button>
                                            <button
                                                onClick={() => setViewingHistory(booking)}
                                                className="p-2 text-stone-300 hover:text-gold-600 transition-colors"
                                                title="Ver Ficha Clínica"
                                            >
                                                📋
                                            </button>

                                            {booking.clientPhone && (
                                                <a
                                                    href={getWhatsAppLink(booking)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="p-2 text-[#25D366] hover:text-[#1da851] transition-colors"
                                                    title="Enviar Recordatorio por WhatsApp"
                                                >
                                                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" fill="currentColor" viewBox="0 0 16 16">
                                                        <path d="M13.601 2.326A7.854 7.854 0 0 0 7.994 0C3.627 0 .068 3.558.064 7.926c0 1.399.366 2.76 1.057 3.965L0 16l4.204-1.102a7.933 7.933 0 0 0 3.79.965h.004c4.368 0 7.926-3.558 7.93-7.93A7.898 7.898 0 0 0 13.6 2.326zM7.994 14.521a6.573 6.573 0 0 1-3.356-.92l-.24-.144-2.494.654.666-2.433-.156-.251a6.56 6.56 0 0 1-1.007-3.505c0-3.626 2.957-6.584 6.591-6.584a6.56 6.56 0 0 1 4.66 1.931 6.557 6.557 0 0 1 1.928 4.66c-.004 3.639-2.961 6.592-6.592 6.592zm3.615-4.934c-.197-.099-1.17-.578-1.353-.646-.182-.065-.315-.099-.445.099-.133.197-.513.646-.627.775-.114.133-.232.148-.43.05-.197-.1-.836-.308-1.592-.985-.59-.525-.985-1.175-1.103-1.372-.114-.198-.011-.304.088-.403.087-.088.197-.232.296-.346.1-.114.133-.198.198-.33.065-.134.034-.248-.015-.347-.05-.099-.445-1.076-.612-1.47-.16-.389-.323-.335-.445-.34-.114-.007-.247-.007-.38-.007a.729.729 0 0 0-.529.247c-.182.198-.691.677-.691 1.654 0 .977.71 1.916.81 2.049.098.133 1.394 2.132 3.383 2.992.47.205.84.326 1.129.418.475.152.904.129 1.246.08.38-.058 1.171-.48 1.338-.943.164-.464.164-.86.114-.943-.049-.084-.182-.133-.38-.232z" />
                                                    </svg>
                                                </a>
                                            )}
                                            <button
                                                onClick={() => {
                                                    if (confirm('¿Eliminar este turno?')) deleteBooking(booking.id);
                                                }}
                                                className="p-2 text-stone-200 hover:text-red-500 transition-colors"
                                            >
                                                ✕
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                <div className="md:hidden mt-4 pt-4 border-t border-stone-50 flex justify-between items-center bg-stone-50 rounded-lg px-4 py-2">
                                    <span className="text-xs text-stone-400 font-bold">{formatDate(booking.date)}</span>
                                    <span className="text-lg font-serif font-bold text-stone-800">{booking.time}</span>
                                </div>
                            </div>
                        ))
                    )}
                </div>
            </Card>

            {editingBooking && (
                <EditBookingModal
                    booking={editingBooking}
                    onClose={() => setEditingBooking(null)}
                    onSaveAndAddAnother={(savedBooking) => {
                        setEditingBooking(null);
                        setIsCreating(true);

                        // Parse phone number to separate country code and number
                        let countryCode = '+34';
                        let phone = savedBooking.clientPhone || '';

                        if (phone.includes('+')) {
                            const parts = phone.split(' ');
                            countryCode = parts[0];
                            phone = parts.slice(1).join(' ');
                        }

                        setNewBooking({
                            clientName: savedBooking.clientName,
                            countryCode: countryCode,
                            clientPhone: phone,
                            serviceId: '',
                            serviceName: '', // Keep empty for the new booking
                            price: '' as any,
                            professionalId: savedBooking.professionalId || '',
                            date: savedBooking.date.split('T')[0], // Keep the same date as the edited booking
                            time: '10:00',
                            paymentMethod: 'cash',
                            durationMinutes: ''
                        });

                        // Scroll to top to see the form
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                />
            )}

            {viewingHistory && (
                <ClinicalHistoryModal
                    booking={viewingHistory}
                    onClose={() => setViewingHistory(null)}
                    professionalName={getProfessionalName(viewingHistory.professionalId)}
                />
            )}
        </div>
    );
}
