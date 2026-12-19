"use client";

import React, { createContext, useCallback, useContext, useMemo, useState, useEffect, useRef } from 'react';
import { Service } from '@/components/booking/ServiceSelection';
import { supabase } from '@/lib/supabase';
import { Toast } from '@/components/ui/Toast';
import { ServiceImages, fetchServiceImages, getServiceImageUrl, removeServiceImage, saveServiceImage } from '@/lib/service-images';
import {
    BookingCaps, DayRules, LEGACY_CAPS, detectBookingCaps, fetchDayBookings, mapBookingRow, mapProfessionalBlockRow,
    markChangesSeen, toBookingRow, updateBookingIfUnchanged
} from '@/lib/appointments';
import { formatDate, getSpainNow } from '@/utils/date-helpers';

/** Los turnos leídos con select('*') traen las columnas del SQL de reservas v2 si ya se corrió. */
function rowsHaveExtendedColumns(rows: unknown[] | null | undefined): boolean {
    const row = rows?.[0];
    return !!row && typeof row === 'object' && ['duration_minutes', 'group_id', 'modified_by_client'].every(c => c in row);
}

/** Servicios que la dueña borró: una fila de app_config por servicio (ver removeService). */
const HIDDEN_SERVICE_KEY = 'hidden_service:';

export interface FAQ {
    id: string;
    question: string; // ES
    answer: string;   // ES
    question_en?: string;
    answer_en?: string;
}

export interface TeamMember {
    id: string;
    name: string;
    role: string;
    bio: string;
    image: string; // Base64
    pin?: string; // New: individual pin
    showOnHome?: boolean; // New: toggle visibility on home page
}

export interface Booking {
    id: string;
    clientName: string;
    clientPhone: string;
    serviceId: string;
    serviceName: string;
    price: number;
    paymentMethod: 'cash' | 'card' | 'mixed';
    cashAmount?: number;
    cardAmount?: number;
    date: string; // ISO
    time: string;
    createdAt: string;
    status: 'pending' | 'confirmed' | 'attended' | 'absent' | 'cancelled';
    professionalId?: string;
    /** Duración propia del turno en minutos (si es null se usa la del servicio). Requiere el SQL de reservas v2. */
    durationMinutes?: number | null;
    /** Cita a la que pertenece (turnos reservados juntos). Requiere el SQL de reservas v2. */
    groupId?: string | null;
    /** La clienta cambió o canceló este turno desde su link y la dueña todavía no lo marcó como visto. */
    modifiedByClient?: boolean;
}

export interface ClinicalRecord {
    id: string;
    clientName: string;
    clientPhone: string;
    professionalId: string | null;
    professionalName: string;
    date: string;
    treatment: string;
    notes: string;
}

export interface Review {
    id: string;
    clientName: string;
    rating: number; // 1-5
    comment: string;
    date: string;
    approved: boolean; // For moderation
}

export interface ProfessionalBlock {
    id: string;
    date: string; // YYYY-MM-DD
    professionalId: string;
}

export interface ExpenseCategory {
    id: string;
    name: string;
    color: string;
}

export interface Expense {
    id: string;
    categoryId: string;
    categoryName: string;
    amount: number;
    description: string;
    date: string; // YYYY-MM-DD
    paymentMethod: 'cash' | 'card' | 'transfer';
    createdAt: string;
}

export interface TimeBlock {
    id: string;
    date: string; // YYYY-MM-DD
    time: string; // HH:MM
}

interface ConfigContextType {
    /** Todos, también los borrados: los turnos que ya los usan necesitan su nombre y su duración. */
    services: Service[];
    /** Los que se pueden ver y elegir (sin los borrados). */
    activeServices: Service[];
    businessPhone: string;
    instagramLink: string;
    categoryOrder: string[];
    adminPin: string;
    blockedDates: string[];
    professionalBlocks: ProfessionalBlock[];
    timeBlocks: TimeBlock[];
    faqs: FAQ[];
    galleryImages: string[];
    team: TeamMember[];
    bookings: Booking[];
    reviews: Review[];
    clinicalRecords: ClinicalRecord[];
    expenseCategories: ExpenseCategory[];
    expenses: Expense[];
    updateServices: (services: Service[]) => void;
    /** Borra un servicio de la web y del panel sin tocar los turnos que lo usan. */
    removeService: (serviceId: string) => Promise<boolean>;
    /** false si todavía no se corrió el SQL de fotos: el panel no ofrece subirlas. */
    serviceImagesEnabled: boolean;
    /** Dirección de la foto de un servicio, si tiene. */
    getServiceImage: (serviceId: string) => string | undefined;
    /** Guarda la foto nueva de un servicio, o la quita (null). */
    updateServiceImage: (serviceId: string, photo: Blob | null) => Promise<boolean>;
    updatePhone: (phone: string) => void;
    updateInstagramLink: (link: string) => void;
    updateCategoryOrder: (order: string[]) => void;
    updatePin: (pin: string) => void;
    toggleBlockedDate: (date: string) => void;
    updateBlockedDates: (dates: string[]) => void;
    addProfessionalBlock: (block: ProfessionalBlock) => void;
    removeProfessionalBlock: (id: string) => void;
    addTimeBlock: (block: TimeBlock) => void;
    removeTimeBlock: (id: string) => void;
    updateFaqs: (faqs: FAQ[]) => void;
    updateGallery: (images: string[]) => void;
    updateTeam: (team: TeamMember[]) => void;
    addBooking: (booking: Booking) => Promise<boolean>;
    /** Qué soporta la tabla de turnos (si ya se corrió el SQL de reservas v2). */
    bookingCaps: BookingCaps;
    /** true cuando ya se cargaron todos los turnos (antes de eso no se puede mostrar disponibilidad). */
    bookingsLoaded: boolean;
    bookingsLoadError: boolean;
    /** Agrega o reemplaza (por id) turnos en la lista local, tras guardarlos en la base. */
    mergeBookings: (rows: Booking[]) => void;
    /** Reemplaza los turnos de un día por los leídos de la base. */
    replaceDayBookings: (dateStr: string, rows: Booking[]) => void;
    /** Reemplaza los bloqueos de un día por los leídos de la base. */
    replaceDayRules: (dateStr: string, rules: DayRules) => void;
    /** Relee de la base los turnos de un día y los devuelve. null si no se pudo leer. */
    refreshDay: (dateStr: string) => Promise<Booking[] | null>;
    /** Relee los turnos de ayer en adelante, para que un panel abierto hace horas no quede viejo. */
    refreshBookings: () => Promise<void>;
    /** La dueña marca como vistos los cambios hechos por la clienta. */
    markChangeSeen: (ids: string[]) => Promise<void>;
    /**
     * Guarda un turno editado. `seen` es el turno tal como estaba al abrirlo: si mientras tanto
     * cambió en la base no se guarda nada, se avisa y devuelve 'changed'.
     */
    updateBooking: (booking: Booking, seen: Booking) => Promise<'ok' | 'changed' | 'error'>;
    updateBookingStatus: (id: string, status: Booking['status']) => Promise<void>;
    deleteBooking: (id: string) => void;
    addReview: (review: Review) => void;
    deleteReview: (id: string) => void;
    addClinicalRecord: (record: ClinicalRecord) => void;
    updateClinicalRecord: (record: ClinicalRecord) => void;
    deleteClinicalRecord: (id: string) => void;
    addExpenseCategory: (category: ExpenseCategory) => void;
    updateExpenseCategory: (category: ExpenseCategory) => void;
    deleteExpenseCategory: (id: string) => void;
    addExpense: (expense: Expense) => void;
    updateExpense: (expense: Expense) => void;
    deleteExpense: (id: string) => void;
    importHolidays: () => void;
    resetToDefaults: () => void;
    notification: { message: string, type: 'success' | 'error' } | null;
    showNotification: (message: string, type: 'success' | 'error') => void;
    clearNotification: () => void;
    isLoaded: boolean;
}

const DEFAULT_SERVICES: Service[] = [
    {
        id: 's1',
        name: 'Limpieza de Cutis Profunda',
        name_en: 'Deep Facial Cleansing',
        price: 45,
        duration: '60 min',
        category: 'Tratamiento Facial',
        description: 'Tratamiento completo de exfoliación, extracción e hidratación.',
        description_en: 'Full treatment involving exfoliation, extraction, and hydration.'
    },
    {
        id: 's2',
        name: 'Lifting de Pestañas',
        name_en: 'Lash Lifting',
        price: 30,
        duration: '45 min',
        category: 'Lifting y Cejas',
        description: 'Diseño y curvado natural de pestañas.',
        description_en: 'Natural design and curling of eyelashes.'
    }
];

const DEFAULT_PHONE = '34617586856';
const DEFAULT_INSTAGRAM = 'https://www.instagram.com/la_rosee_beaute/';
const DEFAULT_PIN = '1234';
const DEFAULT_BLOCKED_DATES: string[] = [];
const DEFAULT_PROFESSIONAL_BLOCKS: ProfessionalBlock[] = [];
const DEFAULT_FAQS: FAQ[] = [
    {
        id: '1',
        question: '¿Con cuánto tiempo debo cancelar?',
        answer: 'Requerimos al menos 24hs de aviso para cancelaciones sin cargo.',
        question_en: 'How far in advance should I cancel?',
        answer_en: 'We require at least 24 hours notice for cancellations free of charge.'
    },
    {
        id: '2',
        question: '¿Qué medios de pago aceptan?',
        answer: 'Efectivo y Tarjeta.',
        question_en: 'What payment methods do you accept?',
        answer_en: 'Cash and Card.'
    },
];
const DEFAULT_GALLERY: string[] = [];
const DEFAULT_TEAM: TeamMember[] = [];
const DEFAULT_BOOKINGS: Booking[] = [];
const DEFAULT_REVIEWS: Review[] = [];

const MARBELLA_HOLIDAYS_2026 = [
    '2026-01-01', // Año Nuevo
    '2026-01-06', // Epifanía
    '2026-02-28', // Día de Andalucía
    '2026-04-02', // Jueves Santo
    '2026-04-03', // Viernes Santo
    '2026-05-01', // Fiesta del Trabajo
    '2026-06-11', // San Bernabé (Local)
    '2026-08-15', // Asunción
    '2026-10-12', // Fiesta Nacional
    '2026-10-19', // San Pedro de Alcántara (Local)
    '2026-11-02', // Todos los Santos (trasladado)
    '2026-12-08', // Inmaculada
    '2026-12-25', // Navidad
];

const ConfigContext = createContext<ConfigContextType | undefined>(undefined);

// Supabase devuelve como máximo 1000 filas por consulta: traemos la tabla
// completa en tandas, ordenando también por id para que ninguna fila se
// repita ni se saltee entre una tanda y la siguiente.
const PAGE_SIZE = 1000;

async function fetchAllRows(table: string, orderBy: string): Promise<{ data: unknown[] | null; error: unknown }> {
    let rows: unknown[] = [];
    try {
        for (let from = 0; ; from += PAGE_SIZE) {
            const { data, error } = await supabase
                .from(table)
                .select('*')
                .order(orderBy, { ascending: false })
                .order('id', { ascending: true })
                .range(from, from + PAGE_SIZE - 1);

            if (error) {
                console.error(`Error al cargar '${table}' (desde la fila ${from}):`, error);
                return { data: rows.length > 0 ? rows : null, error };
            }
            rows = rows.concat(data ?? []);
            if (!data || data.length < PAGE_SIZE) break;
        }
        return { data: rows, error: null };
    } catch (error) {
        console.error(`Error inesperado al cargar '${table}':`, error);
        return { data: rows.length > 0 ? rows : null, error };
    }
}

export function ConfigProvider({ children }: { children: React.ReactNode }) {
    const [services, setServices] = useState<Service[]>(() => {
        if (typeof window === 'undefined') return [];
        const saved = localStorage.getItem('estetica_services');
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                return Array.isArray(parsed) ? parsed : [];
            } catch (e) { return []; }
        }
        return [];
    });
    const [hiddenServiceIds, setHiddenServiceIds] = useState<string[]>([]);
    const activeServices = useMemo(() => services.filter(s => !hiddenServiceIds.includes(s.id)), [services, hiddenServiceIds]);
    const [businessPhone, setBusinessPhone] = useState(() => {
        if (typeof window === 'undefined') return DEFAULT_PHONE;
        const saved = localStorage.getItem('estetica_phone');
        return saved ? saved.replace(/\D/g, '') : DEFAULT_PHONE;
    });
    const [instagramLink, setInstagramLink] = useState(DEFAULT_INSTAGRAM);
    const [categoryOrder, setCategoryOrder] = useState<string[]>([]);
    const [adminPin, setAdminPin] = useState(DEFAULT_PIN);
    const [blockedDates, setBlockedDates] = useState<string[]>(DEFAULT_BLOCKED_DATES);
    const [professionalBlocks, setProfessionalBlocks] = useState<ProfessionalBlock[]>(DEFAULT_PROFESSIONAL_BLOCKS);
    const [timeBlocks, setTimeBlocks] = useState<TimeBlock[]>([]);
    const [faqs, setFaqs] = useState<FAQ[]>(() => {
        if (typeof window === 'undefined') return DEFAULT_FAQS;
        const saved = localStorage.getItem('estetica_faqs');
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                return Array.isArray(parsed) ? parsed : DEFAULT_FAQS;
            } catch (e) { return DEFAULT_FAQS; }
        }
        return DEFAULT_FAQS;
    });
    const [galleryImages, setGalleryImages] = useState<string[]>(DEFAULT_GALLERY);
    const [team, setTeam] = useState<TeamMember[]>(() => {
        if (typeof window === 'undefined') return DEFAULT_TEAM;
        const saved = localStorage.getItem('estetica_team');
        if (saved) {
            try {
                const parsed = JSON.parse(saved);
                return Array.isArray(parsed) ? parsed : DEFAULT_TEAM;
            } catch (e) { return DEFAULT_TEAM; }
        }
        return DEFAULT_TEAM;
    });
    const [bookings, setBookings] = useState<Booking[]>(DEFAULT_BOOKINGS);
    const [reviews, setReviews] = useState<Review[]>(DEFAULT_REVIEWS);
    const [clinicalRecords, setClinicalRecords] = useState<ClinicalRecord[]>([]);
    const [expenseCategories, setExpenseCategories] = useState<ExpenseCategory[]>([]);
    const [expenses, setExpenses] = useState<Expense[]>([]);
    const [notification, setNotification] = useState<{ message: string, type: 'success' | 'error' } | null>(null);

    const showNotification = (message: string, type: 'success' | 'error') => {
        setNotification({ message, type });
    };

    const clearNotification = () => setNotification(null);

    const [isLoaded, setIsLoaded] = useState(false);
    // null = la base no tiene las fotos activadas
    const [serviceImages, setServiceImages] = useState<ServiceImages | null>(null);
    const [bookingCaps, setBookingCaps] = useState<BookingCaps>(LEGACY_CAPS);
    const [bookingsLoaded, setBookingsLoaded] = useState(false);
    const [bookingsLoadError, setBookingsLoadError] = useState(false);

    // Load from Supabase on mount with migration and self-healing logic
    useEffect(() => {
        async function loadData() {
            try {
                console.log('Iniciando sincronización con la nube...');

                // TIER 1: Critical for initial UI display and booking basic functionality
                const [
                    { data: servicesData },
                    { data: configData },
                    { data: proBlockedData },
                    { data: timeBlockedData },
                    serviceImagesData,
                ] = await Promise.all([
                    supabase.from('services').select('*').order('sort_order', { ascending: true }),
                    supabase.from('app_config').select('*'),
                    supabase.from('professional_blocks').select('*'),
                    supabase.from('time_blocks').select('*'),
                    fetchServiceImages(supabase),
                ]);
                setServiceImages(serviceImagesData);

                // Improved Cloud-Ready check:
                const cloudIsInitialized = (configData && configData.length > 0);
                const cloudIsEmpty = (servicesData && servicesData.length === 0) && !cloudIsInitialized;

                if (cloudIsEmpty) {
                    console.log('Cloud detectado como nuevo. Buscando datos locales para migrar...');

                    const savedServices = localStorage.getItem('estetica_services');
                    const savedFaqs = localStorage.getItem('estetica_faqs');
                    const savedPhone = localStorage.getItem('estetica_phone');

                    let servicesToUse = savedServices ? JSON.parse(savedServices) : DEFAULT_SERVICES;
                    const hasValidCategories = servicesToUse.every((s: Service) => s.category && s.category !== 'Otros');
                    if (!hasValidCategories) {
                        console.log('Datos locales antiguos detectados. Usando nuevos defaults...');
                        servicesToUse = DEFAULT_SERVICES;
                    }

                    const phoneToUse = (savedPhone || DEFAULT_PHONE).replace(/\D/g, '');
                    setServices(servicesToUse);
                    setBusinessPhone(phoneToUse);

                    // Upload to Cloud
                    await supabase.from('services').upsert(servicesToUse);
                    await supabase.from('app_config').upsert({ key: 'business_phone', value: phoneToUse });
                } else {
                    // Cloud has data
                    setServices(servicesData || []);
                    if (proBlockedData) setProfessionalBlocks(proBlockedData.map(mapProfessionalBlockRow));
                    if (timeBlockedData) setTimeBlocks(timeBlockedData);

                    if (configData) {
                        const adminPinVal = configData.find((c: any) => c.key === 'admin_pin')?.value;
                        const phoneVal = configData.find((c: any) => c.key === 'business_phone')?.value;
                        const instagramVal = configData.find((c: any) => c.key === 'instagram_link')?.value;
                        const categoryOrderVal = configData.find((c: any) => c.key === 'category_order')?.value;
                        const blockedDatesVal = configData.find((c: any) => c.key === 'blocked_dates')?.value;
                        if (adminPinVal) setAdminPin(adminPinVal);
                        if (phoneVal) setBusinessPhone(phoneVal.replace(/\D/g, ''));
                        if (instagramVal) setInstagramLink(instagramVal);
                        if (categoryOrderVal) setCategoryOrder(JSON.parse(categoryOrderVal));
                        if (blockedDatesVal) setBlockedDates(JSON.parse(blockedDatesVal));
                        setHiddenServiceIds(configData
                            .filter((c: { key: string }) => c.key.startsWith(HIDDEN_SERVICE_KEY))
                            .map((c: { key: string }) => c.key.slice(HIDDEN_SERVICE_KEY.length)));
                    }
                }

                // Show UI as soon as tier 1 is ready
                setIsLoaded(true);

                // TIER 2: Background data (non-blocking for initial booking view)
                Promise.all([
                    supabase.from('faqs').select('*'),
                    supabase.from('team').select('*'),
                    fetchAllRows('bookings', 'created_at'),
                    supabase.from('reviews').select('*').order('date', { ascending: false }),
                    fetchAllRows('clinical_records', 'date'),
                    supabase.from('gallery').select('*'),
                    supabase.from('expense_categories').select('*'),
                    fetchAllRows('expenses', 'created_at'),
                    detectBookingCaps(supabase)
                ]).then(([
                    { data: faqsData },
                    { data: teamData },
                    { data: bookingsData },
                    { data: reviewsData },
                    { data: clinicalData },
                    { data: galleryData },
                    { data: expenseCategoriesData },
                    { data: expensesData },
                    capsResult
                ]) => {
                    // Si la consulta de columnas falló por la red pero los turnos llegaron con las columnas nuevas, valen igual.
                    setBookingCaps(capsResult.extended || rowsHaveExtendedColumns(bookingsData) ? { extended: true } : capsResult);
                    if (faqsData) setFaqs(faqsData);
                    if (teamData) setTeam(teamData);

                    if (bookingsData) {
                        setBookings(bookingsData.map(mapBookingRow));
                        setBookingsLoaded(true);
                    } else {
                        setBookingsLoadError(true);
                    }
                    if (reviewsData) setReviews(reviewsData.map((r: any) => ({ ...r, clientName: r.client_name })));
                    if (clinicalData) {
                        setClinicalRecords(clinicalData.map((c: any) => ({
                            ...c,
                            clientName: c.client_name,
                            clientPhone: c.client_phone,
                            professionalId: c.professional_id,
                            professionalName: c.professional_name
                        })));
                    }
                    if (galleryData) setGalleryImages(galleryData.map((g: any) => g.image_url));
                    if (expenseCategoriesData) setExpenseCategories(expenseCategoriesData);
                    if (expensesData) {
                        setExpenses(expensesData.map((e: any) => ({
                            ...e,
                            categoryId: e.category_id,
                            categoryName: e.category_name,
                            paymentMethod: e.payment_method,
                            createdAt: e.created_at
                        })));
                    }
                });

            } catch (error) {
                console.error('Error crítico en sincronización:', error);
                const saved = localStorage.getItem('estetica_services');
                if (saved) setServices(JSON.parse(saved));
                setIsLoaded(true); // Still show something if local exists
            }
        }
        loadData();
    }, []);



    const updateServices = async (newServices: Service[]) => {
        setServices(newServices);
        // Keep localStorage as a rescue fallback, but cloud is primary
        localStorage.setItem('estetica_services', JSON.stringify(newServices));

        try {
            // Solo guarda: borrar es aparte (removeService), para que un panel viejo no quite servicios que no conoce.
            if (newServices.length > 0) {
                console.log('💾 Intentando guardar en Supabase:', newServices);
                const { error: upsertError, data: upsertData } = await supabase
                    .from('services')
                    .upsert(newServices, { onConflict: 'id' })
                    .select(); // Request back the data to verify what was saved

                if (upsertError) {
                    console.error('❌ Error al guardar servicios:', upsertError);
                    alert('Error al guardar cambios: ' + upsertError.message);
                } else {
                    console.log('✅ Servicios actualizados correctamente en DB:', upsertData);
                }
            }

            // Se relee para que lo que ve la dueña sea lo que quedó guardado
            const { data: finalData } = await supabase.from('services').select('*').order('sort_order', { ascending: true });
            if (finalData) {
                console.log('🔄 Sincronización final: actualizando estado local desde DB');
                setServices(finalData);
            }

        } catch (err) {
            console.error('❌ Error inesperado en updateServices:', err);
            alert('Ocurrió un error inesperado al guardar los servicios.');
        }
    };

    /**
     * La base no deja quitar un servicio con turnos, y sin él esos turnos perderían su duración en la agenda.
     * Por eso "borrar" lo marca como oculto y la fila del servicio queda.
     */
    const removeService = async (serviceId: string): Promise<boolean> => {
        const { error } = await supabase
            .from('app_config')
            .upsert({ key: HIDDEN_SERVICE_KEY + serviceId, value: 'true' }, { onConflict: 'key' });
        if (error) {
            console.error('Error al borrar el servicio:', error);
            showNotification('No se pudo borrar el servicio. Intenta de nuevo.', 'error');
            return false;
        }
        setHiddenServiceIds(prev => prev.includes(serviceId) ? prev : [...prev, serviceId]);
        showNotification('Servicio borrado', 'success');

        const photoPath = serviceImages?.[serviceId];
        if (photoPath) {
            const result = await removeServiceImage(supabase, serviceId, photoPath);
            if (result.ok) {
                setServiceImages(prev => {
                    const next = { ...prev };
                    delete next[serviceId];
                    return next;
                });
            } else {
                console.error('El servicio se borró pero su foto no:', result.message);
            }
        }
        return true;
    };

    const getServiceImage = (serviceId: string) => {
        const path = serviceImages?.[serviceId];
        return path ? getServiceImageUrl(supabase, path) : undefined;
    };

    const updateServiceImage = async (serviceId: string, photo: Blob | null): Promise<boolean> => {
        const previousPath = serviceImages?.[serviceId];
        const result = photo
            ? await saveServiceImage(supabase, serviceId, photo, previousPath)
            : await removeServiceImage(supabase, serviceId, previousPath);
        if (!result.ok) {
            console.error('Error al guardar la foto del servicio:', result.message);
            showNotification('No se pudo guardar la foto: ' + result.message, 'error');
            return false;
        }
        setServiceImages(prev => {
            const next = { ...prev };
            if (result.path) next[serviceId] = result.path;
            else delete next[serviceId];
            return next;
        });
        showNotification(photo ? 'Foto guardada' : 'Foto quitada', 'success');
        return true;
    };

    const updatePhone = async (phone: string) => {
        const cleanPhone = phone.replace(/\D/g, '');
        setBusinessPhone(cleanPhone);
        localStorage.setItem('estetica_phone', cleanPhone);

        const { error } = await supabase
            .from('app_config')
            .upsert({ key: 'business_phone', value: cleanPhone }, { onConflict: 'key' });

        if (error) {
            console.error('Error al actualizar teléfono:', error);
        } else {
            console.log('Teléfono actualizado exitosamente:', cleanPhone);
        }
    };

    const updateInstagramLink = async (link: string) => {
        setInstagramLink(link);
        await supabase
            .from('app_config')
            .upsert({ key: 'instagram_link', value: link }, { onConflict: 'key' });
    };

    const updateCategoryOrder = async (order: string[]) => {
        setCategoryOrder(order);
        await supabase
            .from('app_config')
            .upsert({ key: 'category_order', value: JSON.stringify(order) }, { onConflict: 'key' });
    };

    const updatePin = async (pin: string) => {
        setAdminPin(pin);
        await supabase.from('app_config').upsert({ key: 'admin_pin', value: pin }, { onConflict: 'key' });
    };

    const toggleBlockedDate = async (date: string) => {
        const newBlocked = blockedDates.includes(date)
            ? blockedDates.filter(d => d !== date)
            : [...blockedDates, date];
        setBlockedDates(newBlocked);
        await supabase.from('app_config').upsert({ key: 'blocked_dates', value: JSON.stringify(newBlocked) }, { onConflict: 'key' });
    };

    const updateBlockedDates = async (newBlocked: string[]) => {
        setBlockedDates(newBlocked);
        await supabase.from('app_config').upsert({ key: 'blocked_dates', value: JSON.stringify(newBlocked) }, { onConflict: 'key' });
    };

    const addProfessionalBlock = async (block: ProfessionalBlock) => {
        setProfessionalBlocks(prev => [...prev, block]);
        const { error } = await supabase.from('professional_blocks')
            .insert({ id: block.id, date: block.date, professional_id: block.professionalId });
        if (error) {
            console.error('❌ Error al bloquear el día de la profesional:', error);
            setProfessionalBlocks(prev => prev.filter(b => b.id !== block.id));
            showNotification('No se pudo guardar el bloqueo: ' + error.message, 'error');
        }
    };

    const removeProfessionalBlock = async (id: string) => {
        setProfessionalBlocks(prev => prev.filter(b => b.id !== id));
        await supabase.from('professional_blocks').delete().eq('id', id);
    };

    const addTimeBlock = async (block: TimeBlock) => {
        setTimeBlocks(prev => [...prev, block]);
        const { error } = await supabase.from('time_blocks').insert(block);
        if (error) {
            console.error('❌ Error al bloquear el horario:', error);
            setTimeBlocks(prev => prev.filter(b => b.id !== block.id));
            showNotification('No se pudo guardar el bloqueo: ' + error.message, 'error');
        }
    };

    const removeTimeBlock = async (id: string) => {
        setTimeBlocks(prev => prev.filter(b => b.id !== id));
        await supabase.from('time_blocks').delete().eq('id', id);
    };

    const updateFaqs = async (newFaqs: FAQ[]) => {
        setFaqs(newFaqs);
        await supabase.from('faqs').delete().not('id', 'is', null);
        await supabase.from('faqs').insert(newFaqs);
    };

    const updateGallery = async (images: string[]) => {
        setGalleryImages(images);
        const { error: delError } = await supabase.from('gallery').delete().not('id', 'is', null);
        if (delError) console.error('Error al limpiar galería:', delError);

        const { error: insError } = await supabase.from('gallery').insert(images.map(url => ({ image_url: url })));
        if (insError) console.error('Error al insertar en galería:', insError);
        else console.log('Galería sincronizada exitosamente');
    };

    const updateTeam = async (newTeam: TeamMember[]) => {
        setTeam(newTeam);
        await supabase.from('team').delete().not('id', 'is', null);
        await supabase.from('team').insert(newTeam);
    };

    // Guardados de turnos en curso: una relectura que se cruza con un guardado se descarta,
    // para que una respuesta vieja no pise en pantalla lo que se acaba de cambiar.
    const bookingWrites = useRef({ pending: 0, version: 0 });
    const trackWrite = async <T,>(write: () => Promise<T>): Promise<T> => {
        bookingWrites.current.pending++;
        bookingWrites.current.version++;
        try {
            return await write();
        } finally {
            bookingWrites.current.pending--;
            bookingWrites.current.version++;
        }
    };

    const refreshBookings = useCallback(async () => {
        const writes = bookingWrites.current;
        if (writes.pending > 0) return;
        const version = writes.version;
        const yesterday = getSpainNow();
        yesterday.setDate(yesterday.getDate() - 1);
        const from = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
        try {
            const { data, error } = await supabase.from('bookings').select('*')
                .gte('date', from).order('date').order('id').limit(PAGE_SIZE);
            // Si la respuesta vino cortada no se puede saber qué turnos se borraron: se deja todo como está.
            if (error || !data || data.length >= PAGE_SIZE) return;
            // Un corte al abrir el panel no lo deja sin duración ni avisos: se corrige en la próxima actualización.
            if (rowsHaveExtendedColumns(data)) setBookingCaps(caps => (caps.extended ? caps : { extended: true }));
            if (writes.pending > 0 || writes.version !== version) return;

            const fresh = new Map<string, Booking>();
            (data as { id: string }[]).forEach(row => fresh.set(row.id, mapBookingRow(row)));
            setBookings(prev => {
                const known = new Set(prev.map(b => b.id));
                let changed = false;
                const next = prev
                    .filter(b => {
                        const keep = fresh.has(b.id) || b.date.slice(0, 10) < from;
                        if (!keep) changed = true;
                        return keep;
                    })
                    .map(b => {
                        const row = fresh.get(b.id);
                        if (!row || JSON.stringify(row) === JSON.stringify(b)) return b;
                        changed = true;
                        return row;
                    });
                const added = [...fresh.values()].filter(b => !known.has(b.id));
                return changed || added.length > 0 ? [...added, ...next] : prev;
            });
        } catch (err) {
            console.error('No se pudieron actualizar los turnos:', err);
        }
    }, []);

    const refreshDay = async (dateStr: string): Promise<Booking[] | null> => {
        const rows = await fetchDayBookings(supabase, dateStr);
        if (rows) replaceDayBookings(dateStr, rows);
        return rows;
    };

    const addBooking = (booking: Booking): Promise<boolean> => trackWrite(async () => {
        try {
            const { error } = await supabase.from('bookings').insert(toBookingRow(booking, bookingCaps));

            if (error) {
                console.error('❌ Error al guardar reserva en Supabase:', error);
                showNotification('Error al conectar con la base de datos: ' + error.message, 'error');
                return false;
            } else {
                setBookings(prev => [booking, ...prev]);
                showNotification('¡Turno guardado con éxito!', 'success');
                return true;
            }
        } catch (err) {
            console.error('❌ Error fatal al guardar:', err);
            showNotification('Error inesperado al guardar el turno.', 'error');
            return false;
        }
    });

    const mergeBookings = (rows: Booking[]) => {
        if (rows.length === 0) return;
        const byId = new Map(rows.map(r => [r.id, r]));
        setBookings(prev => [
            ...rows.filter(r => !prev.some(p => p.id === r.id)),
            ...prev.map(p => byId.get(p.id) || p),
        ]);
    };

    const replaceDayBookings = (dateStr: string, rows: Booking[]) => {
        const freshIds = new Set(rows.map(b => b.id));
        setBookings(prev => [
            ...rows.filter(b => !prev.some(p => p.id === b.id)),
            ...prev
                .filter(b => !b.date.startsWith(dateStr) || freshIds.has(b.id))
                .map(b => rows.find(f => f.id === b.id) || b),
        ]);
    };

    const replaceDayRules = (dateStr: string, rules: DayRules) => {
        setTimeBlocks(prev => [...prev.filter(b => b.date !== dateStr), ...rules.timeBlocks]);
        setProfessionalBlocks(prev => [...prev.filter(b => b.date !== dateStr), ...rules.professionalBlocks]);
        setBlockedDates(prev => rules.closed
            ? (prev.includes(dateStr) ? prev : [...prev, dateStr])
            : prev.filter(d => d !== dateStr));
    };

    /** El turno cambió en la base mientras la dueña lo tenía en pantalla: se actualiza y se explica. */
    const handleChangedBooking = (seen: Booking, current: Booking | null) => {
        setBookings(prev => current
            ? prev.map(b => b.id === seen.id ? current : b)
            : prev.filter(b => b.id !== seen.id));
        const name = seen.clientName.trim();
        const now = !current
            ? 'ya no existe: se borró desde otro lugar'
            : current.status === 'cancelled' && seen.status !== 'cancelled'
                ? 'ahora está CANCELADO'
                : current.date.slice(0, 10) !== seen.date.slice(0, 10) || current.time !== seen.time
                    ? `ahora es el ${formatDate(current.date)} a las ${current.time}`
                    : 'tiene otro estado';
        alert(`El turno de ${name} cambió mientras tenías el panel abierto: ${now}.\n\nNo se guardó nada, para no pisar ese cambio. La lista ya está actualizada: revísalo y, si hace falta, vuelve a hacer tu cambio.`);
        void refreshBookings();
    };

    const markChangeSeen = async (ids: string[]) => {
        const ok = await trackWrite(() => markChangesSeen(supabase, ids));
        if (ok) {
            setBookings(prev => prev.map(b => ids.includes(b.id) ? { ...b, modifiedByClient: false } : b));
        } else {
            showNotification('No se pudo marcar como visto. Intenta de nuevo.', 'error');
        }
    };

    const updateBooking = async (booking: Booking, seen: Booking): Promise<'ok' | 'changed' | 'error'> => {
        const result = await trackWrite(() => updateBookingIfUnchanged(supabase, seen, {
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
            ...(bookingCaps.extended
                ? { duration_minutes: booking.durationMinutes && booking.durationMinutes > 0 ? booking.durationMinutes : null }
                : {})
        }));

        if (result.status === 'ok') {
            setBookings(prev => prev.map(b => b.id === booking.id ? booking : b));
            showNotification('¡Turno actualizado correctamente!', 'success');
        } else if (result.status === 'changed') {
            handleChangedBooking(seen, result.current);
        } else {
            console.error('❌ Error al actualizar reserva:', result.message);
            showNotification('Error al actualizar el turno: ' + result.message, 'error');
        }
        return result.status;
    };

    const updateBookingStatus = async (id: string, status: Booking['status']) => {
        const seen = bookings.find(b => b.id === id);
        if (!seen) return;
        setBookings(prev => prev.map(b => b.id === id ? { ...b, status } : b));
        const result = await trackWrite(() => updateBookingIfUnchanged(supabase, seen, { status }));
        if (result.status === 'changed') {
            handleChangedBooking(seen, result.current);
        } else if (result.status === 'error') {
            console.error('❌ Error al cambiar el estado del turno:', result.message);
            setBookings(prev => prev.map(b => b.id === id ? { ...b, status: seen.status } : b));
            showNotification('No se pudo cambiar el estado: ' + result.message, 'error');
        }
    };

    const deleteBooking = async (id: string) => {
        setBookings(prev => prev.filter(b => b.id !== id));
        await trackWrite(async () => supabase.from('bookings').delete().eq('id', id));
    };

    const addReview = async (review: Review) => {
        setReviews(prev => [review, ...prev]);
        await supabase.from('reviews').insert({
            id: review.id,
            client_name: review.clientName,
            rating: review.rating,
            comment: review.comment,
            date: review.date,
            approved: review.approved
        });
    };

    const deleteReview = async (id: string) => {
        setReviews(prev => prev.filter(r => r.id !== id));
        await supabase.from('reviews').delete().eq('id', id);
    };

    const addClinicalRecord = async (record: ClinicalRecord) => {
        setClinicalRecords(prev => [record, ...prev]);
        const { error } = await supabase.from('clinical_records').insert({
            id: record.id,
            client_name: record.clientName,
            client_phone: record.clientPhone,
            professional_id: record.professionalId,
            professional_name: record.professionalName,
            date: record.date,
            treatment: record.treatment,
            notes: record.notes
        });

        if (error) {
            console.error('❌ Error saving clinical record to Supabase:', error);
            alert('Error al guardar el registro: ' + error.message);
        } else {
            console.log('✅ Registro clínico guardado en Supabase');
        }
    };

    const updateClinicalRecord = async (record: ClinicalRecord) => {
        setClinicalRecords(prev => prev.map(r => r.id === record.id ? record : r));
        await supabase.from('clinical_records').update({
            notes: record.notes,
            treatment: record.treatment,
            date: record.date
        }).eq('id', record.id);
    };

    const deleteClinicalRecord = async (id: string) => {
        setClinicalRecords(prev => prev.filter(r => r.id !== id));
        await supabase.from('clinical_records').delete().eq('id', id);
    };

    // Expense Category CRUD
    const addExpenseCategory = async (category: ExpenseCategory) => {
        setExpenseCategories(prev => [...prev, category]);
        await supabase.from('expense_categories').insert(category);
    };

    const updateExpenseCategory = async (category: ExpenseCategory) => {
        setExpenseCategories(prev => prev.map(c => c.id === category.id ? category : c));
        await supabase.from('expense_categories').update({
            name: category.name,
            color: category.color
        }).eq('id', category.id);
    };

    const deleteExpenseCategory = async (id: string) => {
        setExpenseCategories(prev => prev.filter(c => c.id !== id));
        await supabase.from('expense_categories').delete().eq('id', id);
        // Also delete all expenses in this category
        setExpenses(prev => prev.filter(e => e.categoryId !== id));
        await supabase.from('expenses').delete().eq('category_id', id);
    };

    // Expense CRUD
    const addExpense = async (expense: Expense) => {
        setExpenses(prev => [expense, ...prev]);
        await supabase.from('expenses').insert({
            id: expense.id,
            category_id: expense.categoryId,
            category_name: expense.categoryName,
            amount: expense.amount,
            description: expense.description,
            date: expense.date,
            payment_method: expense.paymentMethod,
            created_at: expense.createdAt
        });
    };

    const updateExpense = async (expense: Expense) => {
        setExpenses(prev => prev.map(e => e.id === expense.id ? expense : e));
        await supabase.from('expenses').update({
            category_id: expense.categoryId,
            category_name: expense.categoryName,
            amount: expense.amount,
            description: expense.description,
            date: expense.date,
            payment_method: expense.paymentMethod
        }).eq('id', expense.id);
    };

    const deleteExpense = async (id: string) => {
        setExpenses(prev => prev.filter(e => e.id !== id));
        await supabase.from('expenses').delete().eq('id', id);
    };

    const importHolidays = async () => {
        const newDates = Array.from(new Set([...blockedDates, ...MARBELLA_HOLIDAYS_2026]));
        setBlockedDates(newDates);
        await supabase.from('app_config').upsert({ key: 'blocked_dates', value: JSON.stringify(newDates) }, { onConflict: 'key' });
        alert(`Se han importado ${MARBELLA_HOLIDAYS_2026.length} feriados de Marbella 2026.`);
    };

    const resetToDefaults = () => {
        setServices(DEFAULT_SERVICES);
        setBusinessPhone(DEFAULT_PHONE);
        setAdminPin(DEFAULT_PIN);
        setBlockedDates(DEFAULT_BLOCKED_DATES);
        setFaqs(DEFAULT_FAQS);
        setGalleryImages(DEFAULT_GALLERY);
        setTeam(DEFAULT_TEAM);
        setBookings(DEFAULT_BOOKINGS);
        setReviews(DEFAULT_REVIEWS);
    };

    return (
        <ConfigContext.Provider value={{
            services,
            activeServices,
            businessPhone,
            instagramLink,
            categoryOrder,
            adminPin,
            blockedDates,
            professionalBlocks,
            timeBlocks,
            faqs,
            galleryImages,
            team,
            bookings,
            reviews,
            clinicalRecords,
            expenseCategories,
            expenses,
            updateServices,
            removeService,
            serviceImagesEnabled: serviceImages !== null,
            getServiceImage,
            updateServiceImage,
            updatePhone,
            updateInstagramLink,
            updateCategoryOrder,
            updatePin,
            toggleBlockedDate,
            updateBlockedDates,
            addProfessionalBlock,
            removeProfessionalBlock,
            addTimeBlock,
            removeTimeBlock,
            updateFaqs,
            updateGallery,
            updateTeam,
            addBooking,
            bookingCaps,
            bookingsLoaded,
            bookingsLoadError,
            mergeBookings,
            replaceDayBookings,
            replaceDayRules,
            refreshDay,
            refreshBookings,
            markChangeSeen,
            updateBooking,
            updateBookingStatus,
            deleteBooking,
            addReview,
            deleteReview,
            addClinicalRecord,
            updateClinicalRecord,
            deleteClinicalRecord,
            addExpenseCategory,
            updateExpenseCategory,
            deleteExpenseCategory,
            addExpense,
            updateExpense,
            deleteExpense,
            importHolidays,
            resetToDefaults,
            notification,
            showNotification,
            clearNotification,
            isLoaded
        }}>
            {children}
            {notification && (
                <Toast
                    message={notification.message}
                    type={notification.type}
                    onClose={clearNotification}
                />
            )}
        </ConfigContext.Provider>
    );
}

export function useConfig() {
    const context = useContext(ConfigContext);
    if (context === undefined) {
        throw new Error('useConfig must be used within a ConfigProvider');
    }
    return context;
}
