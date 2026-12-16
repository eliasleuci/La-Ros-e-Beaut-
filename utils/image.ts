/** Achica una foto (las del celular pesan varios MB) y la pasa a JPG antes de subirla. */
export async function photoToJpeg(file: File, maxSide = 900, quality = 0.82): Promise<Blob> {
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('El navegador no permite procesar la imagen');
        ctx.fillStyle = '#fff'; // el JPG no tiene transparencia: sin esto, un PNG transparente queda negro
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!blob) throw new Error('No se pudo convertir la imagen');
        return blob;
    } finally {
        URL.revokeObjectURL(url);
    }
}
