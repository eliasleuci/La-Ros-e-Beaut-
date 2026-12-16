import { useEffect } from 'react';
import { useConfig } from '@/context/ConfigContext';

const REFRESH_EVERY_MS = 60_000;
const MIN_GAP_MS = 5_000;

/**
 * Mantiene al día los turnos mientras el panel está abierto: cada minuto con la pestaña a la
 * vista y cada vez que se vuelve a ella. Así una reserva o un cambio hecho desde la web aparece
 * sin recargar la página.
 */
export function useBookingsAutoRefresh(enabled: boolean) {
    const { refreshBookings, bookingsLoaded } = useConfig();

    useEffect(() => {
        if (!enabled || !bookingsLoaded) return;
        let last = 0;
        const refresh = () => {
            if (document.visibilityState !== 'visible' || Date.now() - last < MIN_GAP_MS) return;
            last = Date.now();
            void refreshBookings();
        };
        const timer = window.setInterval(refresh, REFRESH_EVERY_MS);
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        return () => {
            window.clearInterval(timer);
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
        };
    }, [enabled, bookingsLoaded, refreshBookings]);
}
