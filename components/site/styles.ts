/** Estilos compartidos de la web pública (paleta actual: oro, crema, piedra). */
const pill = 'inline-flex items-center justify-center gap-2 rounded-full px-7 py-3.5 text-[11px] font-bold uppercase tracking-[0.22em] transition-all duration-300 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed';

export const btnGold = `${pill} text-stone-900 shadow-md shadow-gold-600/20 bg-[linear-gradient(110deg,#B08D2A_0%,#C5A02E_14%,#E2C878_26%,#C5A02E_38%,#B08D2A_50%,#C5A02E_64%,#E2C878_76%,#C5A02E_88%,#B08D2A_100%)] bg-[length:200%_100%] bg-left hover:bg-right`;
export const btnDark = `${pill} bg-stone-800 text-cream-50 hover:bg-black shadow-md`;
export const btnLight = `${pill} bg-white text-stone-800 border border-stone-200 hover:border-gold-400`;
export const btnOutline = `${pill} border border-stone-300 text-stone-700 hover:border-gold-500 hover:text-gold-600`;

export const goldText = 'bg-gradient-to-r from-[#BF953F] via-[#D4AF37] to-[#8A6E2F] bg-clip-text text-transparent';
export const eyebrow = 'text-[11px] font-bold uppercase tracking-[0.3em] text-gold-600';
export const card = 'bg-white rounded-3xl border border-stone-200/70 shadow-[0_20px_50px_-30px_rgba(120,90,40,0.25)]';
export const hideScrollbar = '[scrollbar-width:none] [&::-webkit-scrollbar]:hidden';
