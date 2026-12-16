"use client";

import React, { useState } from 'react';
import { useConfig } from '@/context/ConfigContext';
import { formatDate } from '@/utils/date-helpers';
import { useLanguage } from '@/context/LanguageContext';
import { SectionHeading } from '@/components/site/SectionHeading';
import { btnDark, btnLight, btnOutline, card } from '@/components/site/styles';

export function ReviewsSection() {
    const { t } = useLanguage();
    const { reviews, addReview } = useConfig();
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [formData, setFormData] = useState({ name: '', rating: 5, comment: '' });
    const [isSubmitted, setIsSubmitted] = useState(false);

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const newReview = {
            id: crypto.randomUUID(),
            clientName: formData.name,
            rating: formData.rating,
            comment: formData.comment,
            date: new Date().toISOString(),
            approved: true // Auto-approve for now
        };
        addReview(newReview);
        setIsSubmitted(true);
        setTimeout(() => {
            setIsSubmitted(false);
            setIsFormOpen(false);
            setFormData({ name: '', rating: 5, comment: '' });
        }, 2000);
    };

    const inputClass = 'w-full border-b border-stone-300 bg-transparent py-3 text-stone-800 outline-none transition-colors placeholder:text-stone-400 focus:border-gold-500';
    const labelClass = 'block text-[11px] font-bold uppercase tracking-[0.22em] text-stone-500';

    return (
        <section id="opiniones" className="scroll-mt-20 border-y border-gold-400/20 bg-gold-400/[0.07] py-20 md:py-28">
            <div className="mx-auto max-w-6xl px-6">
                <SectionHeading center eyebrow={t('site.reviews_eyebrow')} title={t('reviews.title')} />

                {reviews.length === 0 ? (
                    <p className="mx-auto mt-10 max-w-md text-center font-serif text-xl italic text-stone-500">
                        {t('reviews.empty') || 'Sé el primero en compartir tu experiencia.'}
                    </p>
                ) : (
                    <div className="mt-12 grid gap-6 md:grid-cols-2">
                        {reviews.slice(0, 4).map((review) => (
                            <figure key={review.id} className={`${card} p-8`}>
                                <div className="flex gap-1 text-lg text-gold-500" aria-label={`${review.rating}/5`}>
                                    {[...Array(5)].map((_, i) => (
                                        <span key={i}>{i < review.rating ? '★' : '☆'}</span>
                                    ))}
                                </div>
                                <blockquote className="mt-5 font-serif text-lg italic leading-relaxed text-stone-700">“{review.comment}”</blockquote>
                                <figcaption className="mt-6 flex items-center justify-between border-t border-stone-100 pt-4">
                                    <span className="font-serif text-stone-800">{review.clientName}</span>
                                    <span className="text-[11px] uppercase tracking-[0.2em] text-stone-400">{formatDate(new Date(review.date))}</span>
                                </figcaption>
                            </figure>
                        ))}
                    </div>
                )}

                <div className="mt-10 text-center">
                    {!isFormOpen ? (
                        <button className={btnOutline} onClick={() => setIsFormOpen(true)}>
                            {t('reviews.leave_review') || 'Dejar una Reseña'}
                        </button>
                    ) : (
                        <div className={`${card} mx-auto max-w-lg p-8 md:p-10 text-left animate-in fade-in slide-in-from-bottom-2 duration-300`}>
                            {isSubmitted ? (
                                <div className="py-10 text-center">
                                    <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-gold-500/10 text-2xl text-gold-600">✓</span>
                                    <p className="mt-4 font-serif text-xl text-stone-800">{t('reviews.thanks')}</p>
                                </div>
                            ) : (
                                <form onSubmit={handleSubmit} className="space-y-7">
                                    <h3 className="text-center font-serif text-2xl text-stone-800">{t('reviews.share')}</h3>

                                    <div>
                                        <label className={labelClass}>{t('reviews.name')}</label>
                                        <input
                                            required
                                            className={inputClass}
                                            value={formData.name}
                                            onChange={e => setFormData({ ...formData, name: e.target.value })}
                                            placeholder={t('reviews.name_placeholder')}
                                        />
                                    </div>

                                    <div>
                                        <label className={labelClass}>{t('reviews.rating')}</label>
                                        <div className="mt-2 flex gap-2 text-3xl text-gold-500">
                                            {[1, 2, 3, 4, 5].map((star) => (
                                                <button
                                                    type="button"
                                                    key={star}
                                                    onClick={() => setFormData({ ...formData, rating: star })}
                                                    className="transition-transform hover:scale-110"
                                                    aria-label={`${star}/5`}
                                                >
                                                    {star <= formData.rating ? '★' : '☆'}
                                                </button>
                                            ))}
                                        </div>
                                    </div>

                                    <div>
                                        <label className={labelClass}>{t('reviews.comment')}</label>
                                        <textarea
                                            required
                                            className="mt-3 min-h-[110px] w-full rounded-2xl border border-stone-200 bg-cream-50 p-4 text-stone-800 outline-none transition-colors placeholder:text-stone-400 focus:border-gold-500"
                                            value={formData.comment}
                                            onChange={e => setFormData({ ...formData, comment: e.target.value })}
                                            placeholder={t('reviews.comment_placeholder')}
                                        />
                                    </div>

                                    <div className="flex gap-3">
                                        <button type="button" onClick={() => setIsFormOpen(false)} className={`${btnLight} flex-1`}>
                                            {t('reviews.cancel')}
                                        </button>
                                        <button type="submit" className={`${btnDark} flex-1`}>
                                            {t('reviews.publish')}
                                        </button>
                                    </div>
                                </form>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </section>
    );
}
