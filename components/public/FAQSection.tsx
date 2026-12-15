"use client";

import React from 'react';
import { MessageCircle } from 'lucide-react';
import { useConfig } from '@/context/ConfigContext';
import { Accordion, AccordionItem } from '@/components/ui/Accordion';
import { useLanguage } from '@/context/LanguageContext';
import { SectionHeading } from '@/components/site/SectionHeading';

export function FAQSection() {
    const { faqs, businessPhone } = useConfig();
    const { t, language } = useLanguage();

    if (faqs.length === 0) return null;

    const whatsappUrl = `https://wa.me/${businessPhone.replace(/\D/g, '')}`;

    return (
        <section id="preguntas" className="scroll-mt-20 py-20 md:py-28">
            <div className="mx-auto grid max-w-6xl gap-12 px-6 md:grid-cols-[1fr_1.4fr] md:gap-16">
                <div>
                    <SectionHeading eyebrow={t('site.faqs_eyebrow')} title={t('site.faqs_title')} accent={t('site.faqs_title_accent')} />
                    <div className="mt-8 hidden md:block">
                        <p className="font-serif text-xl text-stone-800">{t('site.faqs_more')}</p>
                        <p className="mt-2 text-sm text-stone-500">{t('site.faqs_more_text')}</p>
                        <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.25em] text-gold-600 hover:text-gold-500">
                            <MessageCircle className="h-4 w-4" strokeWidth={1.5} /> WhatsApp →
                        </a>
                    </div>
                </div>

                <Accordion>
                    {faqs.map(faq => {
                        let question = language === 'en' && faq.question_en ? faq.question_en : faq.question;
                        let answer = language === 'en' && faq.answer_en ? faq.answer_en : faq.answer;

                        // Fallback for default items if translations are missing in DB
                        if (language === 'en' && !faq.question_en) {
                            if (faq.question.includes('cancelar')) {
                                question = t('common.faq_default_1_q');
                                answer = t('common.faq_default_1_a');
                            } else if (faq.question.includes('pago')) {
                                question = t('common.faq_default_2_q');
                                answer = t('common.faq_default_2_a');
                            }
                        }

                        return (
                            <AccordionItem key={faq.id} title={question}>
                                {answer}
                            </AccordionItem>
                        );
                    })}
                </Accordion>
            </div>
        </section>
    );
}
