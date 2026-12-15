"use client";

import React, { useState } from 'react';
import { Plus } from 'lucide-react';

interface AccordionItemProps {
    title: string;
    children: React.ReactNode;
}

export function AccordionItem({ title, children }: AccordionItemProps) {
    const [isOpen, setIsOpen] = useState(false);

    return (
        <div className="border-b border-stone-200">
            <button
                onClick={() => setIsOpen(!isOpen)}
                aria-expanded={isOpen}
                className="flex w-full items-center justify-between gap-6 py-6 text-left font-serif text-lg text-stone-800 transition-colors hover:text-gold-600 md:text-xl"
            >
                <span>{title}</span>
                <Plus
                    className={`h-5 w-5 shrink-0 text-gold-500 transition-transform duration-300 ${isOpen ? 'rotate-45' : ''}`}
                    strokeWidth={1.5}
                />
            </button>
            <div
                className={`overflow-hidden transition-all duration-300 ease-in-out ${isOpen ? 'max-h-96 opacity-100 pb-6' : 'max-h-0 opacity-0'}`}
            >
                <p className="leading-relaxed text-stone-500">{children}</p>
            </div>
        </div>
    );
}

export function Accordion({ children }: { children: React.ReactNode }) {
    return <div className="w-full border-t border-stone-200">{children}</div>;
}
