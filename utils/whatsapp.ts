import { formatDate } from "./date-helpers";

/**
 * Enlace de WhatsApp con un mensaje ya escrito.
 * Va directo a api.whatsapp.com: el enlace corto wa.me redirige ahí y en el camino
 * cambia cada emoji por "�".
 */
export function whatsappMessageLink(phone: string, message: string): string {
    const cleanPhone = phone.replace(/\D/g, '');
    return `https://api.whatsapp.com/send?phone=${cleanPhone}&text=${encodeURIComponent(message)}`;
}

const buildLink = whatsappMessageLink;

export function createWhatsAppLink(
    phone: string,
    data: {
        service: string;
        date: Date;
        time: string;
        clientName: string;
        /** Hora de fin; si se indica, la hora se muestra como "10:00 – 13:00". */
        endTime?: string;
        /** Link personal para modificar o cancelar la cita. */
        manageUrl?: string;
    },
    lang: 'es' | 'en' = 'es'
): string {
    const formattedDate = formatDate(data.date);
    const timeLabel = data.endTime ? `${data.time} – ${data.endTime}` : data.time;

    const manage = {
        es: data.manageUrl ? `\n\n✏️ *Modificar o cancelar mi turno:* ${data.manageUrl}` : '',
        en: data.manageUrl ? `\n\n✏️ *Change or cancel my booking:* ${data.manageUrl}` : '',
    };

    const messages = {
        es: `Hola! Me gustaría confirmar un turno:

🗓 *Servicio:* ${data.service}
📅 *Fecha:* ${formattedDate}
⏰ *Hora:* ${timeLabel}
👤 *Nombre:* ${data.clientName}

Espero confirmación. Gracias!${manage.es}`,
        en: `Hi! I'd like to confirm a booking:

🗓 *Service:* ${data.service}
📅 *Date:* ${formattedDate}
⏰ *Time:* ${timeLabel}
👤 *Name:* ${data.clientName}

I look forward to your confirmation. Thanks!${manage.en}`
    };

    return buildLink(phone, messages[lang]);
}

export interface AppointmentSummary {
    services: string;
    /** YYYY-MM-DD */
    dateStr: string;
    startTime: string;
    endTime: string;
}

/** Aviso al negocio cuando la clienta modifica o cancela su cita desde el link. */
export function createChangeWhatsAppLink(
    phone: string,
    data: {
        kind: 'changed' | 'cancelled';
        clientName: string;
        before: AppointmentSummary;
        after?: AppointmentSummary;
    },
    lang: 'es' | 'en' = 'es'
): string {
    const line = (s: AppointmentSummary) => `${s.services} — ${formatDate(s.dateStr)}, ${s.startTime} – ${s.endTime}`;

    const es = data.kind === 'cancelled'
        ? `Hola! Cancelé mi turno:

❌ ${line(data.before)}
👤 *Nombre:* ${data.clientName}

Gracias!`
        : `Hola! Modifiqué mi turno:

Antes: ${line(data.before)}
✅ *Ahora:* ${data.after ? line(data.after) : ''}
👤 *Nombre:* ${data.clientName}

Gracias!`;

    const en = data.kind === 'cancelled'
        ? `Hi! I cancelled my booking:

❌ ${line(data.before)}
👤 *Name:* ${data.clientName}

Thanks!`
        : `Hi! I changed my booking:

Before: ${line(data.before)}
✅ *Now:* ${data.after ? line(data.after) : ''}
👤 *Name:* ${data.clientName}

Thanks!`;

    return buildLink(phone, lang === 'en' ? en : es);
}

/** Mensaje de la clienta al negocio cuando no puede hacer el cambio desde el link. */
export function createContactWhatsAppLink(
    phone: string,
    data: { clientName: string; summary?: AppointmentSummary },
    lang: 'es' | 'en' = 'es'
): string {
    const detail = data.summary
        ? `${data.summary.services} — ${formatDate(data.summary.dateStr)}, ${data.summary.startTime} – ${data.summary.endTime}`
        : '';
    const name = data.clientName.trim();
    const es = `Hola!${name ? ` Soy ${name}.` : ''} Quería consultar por mi turno${detail ? `:\n\n📅 ${detail}` : '.'}`;
    const en = `Hi!${name ? ` This is ${name}.` : ''} I have a question about my booking${detail ? `:\n\n📅 ${detail}` : '.'}`;
    return buildLink(phone, lang === 'en' ? en : es);
}
