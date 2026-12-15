import React from 'react';
import { eyebrow as eyebrowClass } from './styles';

interface SectionHeadingProps {
    eyebrow: string;
    title: string;
    /** Palabra destacada en cursiva dorada, después del título. */
    accent?: string;
    subtitle?: string;
    center?: boolean;
    as?: 'h1' | 'h2';
}

export function SectionHeading({ eyebrow, title, accent, subtitle, center = false, as: Tag = 'h2' }: SectionHeadingProps) {
    return (
        <div className={center ? 'text-center mx-auto max-w-2xl' : 'max-w-2xl'}>
            <p className={`flex items-center gap-3 ${center ? 'justify-center' : ''} ${eyebrowClass}`}>
                <span className="h-px w-8 bg-gold-500/70" aria-hidden />
                {eyebrow}
                {center && <span className="h-px w-8 bg-gold-500/70" aria-hidden />}
            </p>
            <Tag className="mt-4 font-serif text-4xl md:text-5xl leading-[1.1] text-stone-800">
                {title} {accent && <em className="font-normal text-gold-500">{accent}</em>}
            </Tag>
            {subtitle && <p className="mt-4 text-stone-500 leading-relaxed">{subtitle}</p>}
        </div>
    );
}
