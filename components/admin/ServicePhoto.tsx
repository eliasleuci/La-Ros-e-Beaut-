"use client";

import React, { useRef, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useConfig } from '@/context/ConfigContext';
import { Service } from '@/components/booking/ServiceSelection';
import { photoToJpeg } from '@/utils/image';

/** Foto de un servicio en la lista del panel: se elige y se guarda sola, sin pasar por "Editar". */
export function ServicePhoto({ service }: { service: Service }) {
    const { getServiceImage, updateServiceImage, showNotification } = useConfig();
    const inputRef = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const url = getServiceImage(service.id);

    const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = ''; // para poder volver a elegir el mismo archivo
        if (!file) return;
        setBusy(true);
        try {
            await updateServiceImage(service.id, await photoToJpeg(file));
        } catch (err) {
            console.error('Error al procesar la foto:', err);
            showNotification('No se pudo leer esa imagen. Prueba con una foto JPG o PNG.', 'error');
        } finally {
            setBusy(false);
        }
    };

    const handleRemove = async () => {
        if (!confirm(`¿Quitar la foto de "${service.name.trim()}"?`)) return;
        setBusy(true);
        await updateServiceImage(service.id, null);
        setBusy(false);
    };

    return (
        <div className="flex shrink-0 flex-col items-center gap-1">
            <input ref={inputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} aria-label={`Foto de ${service.name.trim()}`} />
            <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                title={url ? 'Cambiar foto' : 'Subir foto'}
                className={`flex h-16 w-20 items-center justify-center overflow-hidden rounded-xl border text-stone-400 transition-colors hover:border-[#C5A02E] hover:text-[#C5A02E] ${url ? 'border-stone-200' : 'border-dashed border-stone-300'}`}
            >
                {busy
                    ? <LoadingSpinner />
                    : url
                        ? <img src={url} alt="" className="h-full w-full object-cover" />
                        : <ImagePlus className="h-5 w-5" strokeWidth={1.5} />}
            </button>
            {url && !busy ? (
                <button type="button" onClick={handleRemove} className="text-[10px] font-bold uppercase text-stone-400 hover:text-red-600">
                    Quitar
                </button>
            ) : (
                <span className="text-[10px] font-bold uppercase text-stone-400">{busy ? 'Guardando' : 'Subir foto'}</span>
            )}
        </div>
    );
}
