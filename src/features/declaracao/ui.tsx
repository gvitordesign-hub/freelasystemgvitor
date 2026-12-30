import React from 'react';
import { ExternalLink } from 'lucide-react';

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dataBr = (d: string) => d.slice(0, 10).split('-').reverse().join('/');
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const cartao = 'bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5';
export const campo = 'bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none';
export const botao = 'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed border';
export const botaoClaro = `${botao} bg-slate-100 border-slate-100 text-slate-950`;
export const botaoEscuro = `${botao} bg-slate-800 border-slate-700 text-slate-200`;

/** Aceita "1.234,56", "1234,56" e "1234.56". Vazio ou inválido devolve null. */
export const lerValor = (v: string): number | null => {
  const s = v.replace(/[R$\s]/g, '');
  const n = Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  return s && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : null;
};
export const escreverValor = (v: number | null) => v === null ? '' : v.toFixed(2).replace('.', ',');

export const Secao: React.FC<React.PropsWithChildren<{ id: string; titulo: string; ajuda?: React.ReactNode }>> = ({ id, titulo, ajuda, children }) => (
  <section id={`decl-${id}`} className={`${cartao} space-y-3 scroll-mt-4`}>
    <div>
      <h2 className="text-sm font-bold text-white">{titulo}</h2>
      {ajuda && <p className="text-xs text-slate-500">{ajuda}</p>}
    </div>
    {children}
  </section>
);

export const Portal: React.FC<React.PropsWithChildren<{ href: string }>> = ({ href, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className={botaoEscuro}>{children} <ExternalLink size={14} aria-hidden /></a>
);
