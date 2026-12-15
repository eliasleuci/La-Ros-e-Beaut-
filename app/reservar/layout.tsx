import type { Metadata } from 'next';

export const metadata: Metadata = {
    title: 'Reservar | Beauty Room by Shay',
    description: 'Elige tus servicios, el día y la hora. Solo te mostramos horarios libres.',
};

export default function ReservarLayout({ children }: { children: React.ReactNode }) {
    return children;
}
