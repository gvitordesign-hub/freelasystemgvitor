export const cartao = 'bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5';
export const rotulo = 'block text-xs font-semibold text-slate-400 mb-1.5';
export const campo = 'w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none focus:border-[var(--primary-color)]';
export const botao = 'inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
export const primario = `${botao} bg-[var(--primary-color)] text-white hover:brightness-110`;
export const secundario = `${botao} bg-slate-800 border border-slate-700 text-slate-200 hover:bg-slate-700`;
export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const mesBR = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
