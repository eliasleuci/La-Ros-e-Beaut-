import { formatDate } from "./date-helpers";

export function createWhatsAppLink(
    phone: string,
    data: {
        service: string;
        date: Date;
        time: string;
        clientName: string;
        /** Hora de fin; si se indica, la hora se muestra como "10:00 – 13:00". */
        endTime?: string;
    },
    lang: 'es' | 'en' = 'es'
): string {
    const formattedDate = formatDate(data.date);
    const timeLabel = data.endTime ? `${data.time} – ${data.endTime}` : data.time;

    const messages = {
        es: `Hola! Me gustaría confirmar un turno:
        
🗓 *Servicio:* ${data.service}
📅 *Fecha:* ${formattedDate}
⏰ *Hora:* ${timeLabel}
👤 *Nombre:* ${data.clientName}

Espero confirmación. Gracias!`,
        en: `Hi! I'd like to confirm a booking:
        
🗓 *Service:* ${data.service}
📅 *Date:* ${formattedDate}
⏰ *Time:* ${timeLabel}
👤 *Name:* ${data.clientName}

I look forward to your confirmation. Thanks!`
    };

    const message = messages[lang];
    const cleanPhone = phone.replace(/\D/g, '');

    return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;
}
