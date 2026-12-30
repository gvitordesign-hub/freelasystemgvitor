import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { APP_NAME } from '@/config/brand';
import { db } from '@/lib/database';
import { conferenciaPendente, guiasUrgentes, PORTAIS, type GuiaDas } from '@/lib/mei';
import type { Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';
import { botaoEscuro, Portal } from './ui';

const mes = (g: GuiaDas) => g.competencia.split('-').reverse().join('/');

/** Aviso em todas as telas: mês a conferir com o extrato e guia DAS atrasada ou a 10 dias (ou menos) do vencimento. */
const AvisoDas: React.FC<{ transactions: Transaction[]; aba: string; onAbrir: () => void }> = ({ transactions, aba, onAbrir }) => {
  const [guias, setGuias] = useState<GuiaDas[]>([]);
  const [conferir, setConferir] = useState<string | null>(null);
  useEffect(() => {
    let ativo = true;
    Promise.all([db.mei.config(), db.mei.dasPagos()]).then(([c, pagos]) => {
      if (!ativo) return;
      setConferir(conferenciaPendente(transactions, c, getLocalDateString()));
      setGuias(c.abertura ? guiasUrgentes(c.abertura, pagos, getLocalDateString()).filter(g => g.dias <= 10) : []);
    }, e => console.error('Error loading reminders:', e));
    return () => { ativo = false; };
  }, [transactions, aba]);

  const atrasadas = guias.filter(g => g.situacao === 'ATRASADO');
  const proxima = guias.find(g => g.situacao === 'PENDENTE');
  const texto = [
    conferir && `Confira o PDF de ${conferir.split('-').reverse().join('/')} com o extrato da sua conta.`,
    atrasadas.length > 0 && `${atrasadas.length === 1 ? 'Guia DAS atrasada' : `${atrasadas.length} guias DAS atrasadas`}: ${atrasadas.map(mes).join(', ')}.`,
    proxima && `DAS de ${mes(proxima)} vence ${proxima.dias === 0 ? 'hoje' : proxima.dias === 1 ? 'amanhã' : `em ${proxima.dias} dias`}.`
  ].filter(Boolean).join(' ');

  // Notificação do navegador, uma vez por dia neste aparelho
  useEffect(() => {
    if (!texto || !('Notification' in window) || Notification.permission !== 'granted') return;
    const hoje = getLocalDateString();
    try {
      if (localStorage.getItem('briffy-aviso-das') === hoje) return;
      new Notification(`Lembrete ${APP_NAME}`, { body: texto });
      localStorage.setItem('briffy-aviso-das', hoje);
    } catch { /* navegador sem suporte: o aviso na tela continua */ }
  }, [texto]);

  if (!texto || (aba === 'declaracao' && !guias.length)) return null; // na Declaração, a conferência já aparece na página
  return (
    <div role="status" className="mx-4 sm:mx-6 mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-3 sm:px-4">
      <AlertTriangle size={18} aria-hidden className={atrasadas.length ? 'text-rose-400' : 'text-amber-400'} />
      <p className="flex-1 min-w-[12rem] text-sm text-slate-200">{texto}</p>
      {aba !== 'declaracao' && <button type="button" className={botaoEscuro} onClick={onAbrir}>{conferir ? 'Conferir' : 'Já paguei'}</button>}
      {guias.length > 0 && <Portal href={PORTAIS.das}>Gerar guia</Portal>}
    </div>
  );
};

export default AvisoDas;
