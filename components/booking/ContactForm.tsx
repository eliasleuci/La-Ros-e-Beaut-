import React, { useState } from 'react';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useLanguage } from '@/context/LanguageContext';
import { btnDark } from '@/components/site/styles';

interface ContactFormProps {
    onSubmit: (name: string, phone: string, paymentMethod: 'cash' | 'card') => void | Promise<void>;
    onBack: () => void;
}

export function ContactForm({ onSubmit, onBack }: ContactFormProps) {
    const { t } = useLanguage();
    const [name, setName] = useState('');
    const [countryCode, setCountryCode] = useState('+34');
    const [phone, setPhone] = useState('');
    const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card'>('cash');
    const [error, setError] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const validatePhone = (p: string) => {
        // Allows spaces, dashes, parentheses. Must have at least 8 digits.
        const digits = p.replace(/\D/g, '');
        // Validate roughly 7-15 digits
        return digits.length >= 7 && digits.length <= 15;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (!name.trim()) {
            setError(t('contact.error_name'));
            return;
        }

        if (!validatePhone(phone)) {
            setError(t('contact.error_phone'));
            return;
        }

        setIsSubmitting(true);
        // Simulate a small delay for better UX
        await new Promise(resolve => setTimeout(resolve, 800));

        try {
            await onSubmit(name, `${countryCode} ${phone}`, paymentMethod);
        } finally {
            setIsSubmitting(false);
        }
    };

    // Sin ancho: cada campo pone el suyo (w-full junto a otro ancho dejaba el número en 0 px).
    const fieldBase = 'border-0 border-b border-stone-300 bg-transparent px-0 py-3 text-[15px] text-stone-800 placeholder:text-stone-400 transition-colors focus:border-gold-500 focus:outline-none focus:ring-0';
    const field = `${fieldBase} w-full`;
    const label = 'block text-[10px] font-bold uppercase tracking-[0.25em] text-stone-500';

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <button type="button" onClick={onBack} className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-stone-500 transition-colors hover:text-stone-800">
                    <span className="text-base leading-none" aria-hidden>←</span> {t('common.back')}
                </button>
                <span className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold-600">{t('common.step')} 3 {t('common.of')} 3</span>
            </div>

            <div>
                <h2 className="font-serif text-2xl text-stone-800 md:text-3xl">{t('contact.title')}</h2>
                <p className="mt-1.5 text-sm text-stone-500">{t('contact.subtitle')}</p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-7">
                <div>
                    <label htmlFor="name" className={label}>
                        {t('contact.name_label')}
                    </label>
                    <input
                        type="text"
                        id="name"
                        required
                        autoComplete="name"
                        className={field}
                        placeholder={t('contact.name_placeholder')}
                        value={name}
                        onChange={(e) => {
                            setName(e.target.value);
                            if (error) setError('');
                        }}
                    />
                </div>

                <div>
                    <label htmlFor="phone" className={label}>
                        {t('contact.phone_label')}
                    </label>
                    <div className="flex gap-4">
                        <select
                            value={countryCode}
                            onChange={(e) => setCountryCode(e.target.value)}
                            aria-label={t('contact.phone_label')}
                            className={`${fieldBase} w-[104px] shrink-0 cursor-pointer text-sm font-medium`}
                        >
                            <option value="+34">ES +34</option>
                            <option value="">OTRO</option>
                            <option value="+33">FR +33</option>
                            <option value="+44">GB +44</option>
                            <option value="+49">DE +49</option>
                            <option value="+39">IT +39</option>
                            <option value="+1">US +1</option>
                            <option value="+54">AR +54</option>
                        </select>
                        <input
                            type="tel"
                            id="phone"
                            required
                            autoComplete="tel-national"
                            className={`${fieldBase} min-w-0 flex-1`}
                            placeholder={t('contact.phone_placeholder')}
                            value={phone}
                            onChange={(e) => {
                                setPhone(e.target.value);
                                if (error) setError('');
                            }}
                        />
                    </div>
                </div>

                <div>
                    <label htmlFor="paymentMethod" className={label}>
                        {t('contact.payment_label')}
                    </label>
                    <select
                        id="paymentMethod"
                        className={`${field} cursor-pointer`}
                        value={paymentMethod}
                        onChange={(e) => setPaymentMethod(e.target.value as 'cash' | 'card')}
                    >
                        <option value="cash">{t('contact.cash')}</option>
                        <option value="card">{t('contact.card')}</option>
                    </select>
                </div>

                {error && (
                    <p className="text-sm font-medium text-red-500 animate-in slide-in-from-top-1">
                        {error}
                    </p>
                )}

                <button
                    type="submit"
                    disabled={isSubmitting || !name || !phone}
                    className={`${btnDark} w-full`}
                >
                    {isSubmitting ? (
                        <>
                            <LoadingSpinner />
                            {t('common.processing')}
                        </>
                    ) : (
                        t('contact.submit')
                    )}
                </button>
            </form>
        </div>
    );
}
