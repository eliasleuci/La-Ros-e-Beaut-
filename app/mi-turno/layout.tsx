import type { Metadata } from 'next';

// Página personal de cada clienta: que no aparezca en buscadores.
export const metadata: Metadata = {
    title: 'Mi reserva | Beauty Room by Shay',
    robots: { index: false, follow: false },
};

export default function MiTurnoLayout({ children }: { children: React.ReactNode }) {
    return children;
}
