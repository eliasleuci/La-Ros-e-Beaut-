import React from 'react';

/**
 * Mármol de la marca detrás de toda la página. Queda quieto mientras el contenido se desliza: así cubre
 * páginas de cualquier largo sin cortes ni repeticiones. El contenedor de la página tiene que ser `relative isolate`.
 * (Es un elemento fijo y no `background-attachment: fixed`, que en iPhone no funciona.)
 */
export function MarbleBackground() {
    return (
        <div className="pointer-events-none fixed inset-x-0 top-0 -z-10 h-lvh" aria-hidden>
            <img src="/branding/marble-bg.webp" alt="" className="h-full w-full object-cover" />
            {/* Velo crema: suaviza las vetas para que los textos se lean bien encima */}
            <div className="absolute inset-0 bg-cream-50/45" />
        </div>
    );
}
