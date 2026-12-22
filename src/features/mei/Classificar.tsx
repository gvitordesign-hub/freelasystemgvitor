import React, { useState } from 'react';
import { db } from '@/lib/database';
import { errorMessage, notify } from '@/context/ToastContext';
import { NATUREZAS, type Natureza } from '@/lib/mei/tipos';
import type { Client, Transaction } from '@/types';
import { formatDateBR } from '@/utils/dateUtils';
import { brl, campo, cartao, secundario } from './ui';

interface Props { transacoes: Transaction[]; clientes: Client[]; onRecarregar: () => void }

const Classificar: React.FC<Props> = ({ transacoes, clientes, onRecarregar }) => {
  const [lote, setLote] = useState<{ Entrada: string; 'Saída': string }>({ Entrada: '', 'Saída': '' });
  const [salvando, setSalvando] = useState(false);

  const gravar = async (acoes: (() => Promise<unknown>)[]) => {
    setSalvando(true);
    try {
      for (const a of acoes) await a();
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setSalvando(false);
      onRecarregar();
    }
  };
  const classificar = (lista: Transaction[], natureza: Natureza) => gravar(lista.map(t => () => db.transactions.update(t.id, { natureza })));
  const tipar = (lista: Client[], tipo: 'PF' | 'PJ') => gravar(lista.map(c => () => db.clients.update(c.id, { tipo })));

  if (!transacoes.length && !clientes.length) return <p className={`${cartao} text-sm text-slate-400`}>Nada para classificar.</p>;

  return (
    <div className="space-y-4">
      {clientes.length > 0 && (
        <section className={`${cartao} space-y-2`}>
          <h2 className="text-sm font-bold text-white">Clientes: pessoa física ou empresa?</h2>
          <p className="text-xs text-slate-500">Vale quem contratou. Empresa precisa de nota fiscal.</p>
          {clientes.map(c => (
            <div key={c.id} className="flex items-center justify-between gap-2 border-t border-slate-800 pt-2">
              <span className="text-sm text-slate-200 truncate">{c.name}{c.company ? ` · ${c.company}` : ''}</span>
              <span className="flex gap-2 shrink-0">
                <button disabled={salvando} onClick={() => tipar([c], 'PF')} className={secundario}>Pessoa física</button>
                <button disabled={salvando} onClick={() => tipar([c], 'PJ')} className={secundario}>Empresa</button>
              </span>
            </div>
          ))}
        </section>
      )}

      {(['Entrada', 'Saída'] as const).map(tipo => {
        const lista = transacoes.filter(t => t.type === tipo);
        if (!lista.length) return null;
        return (
          <section key={tipo} className={`${cartao} space-y-2`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">{tipo === 'Entrada' ? 'Entradas' : 'Saídas'} sem classificação ({lista.length})</h2>
              <select disabled={salvando} aria-label="Classificar todas" className={`${campo} !w-auto`} value={lote[tipo]}
                onChange={e => { const n = e.target.value as Natureza; setLote({ ...lote, [tipo]: '' }); if (n) classificar(lista, n); }}>
                <option value="">Marcar todas como...</option>
                {NATUREZAS[tipo].map(n => <option key={n.id} value={n.id}>{n.nome}</option>)}
              </select>
            </div>
            {lista.map(t => (
              <div key={t.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-t border-slate-800 pt-2">
                <span className="text-sm text-slate-200">{formatDateBR(t.date)} · {t.description} · <span className="tabular-nums">{brl(t.value)}</span></span>
                <select disabled={salvando} aria-label={`Classificar ${t.description}`} className={`${campo} sm:!w-64`} value=""
                  onChange={e => e.target.value && classificar([t], e.target.value as Natureza)}>
                  <option value="">O que foi?</option>
                  {NATUREZAS[tipo].map(n => <option key={n.id} value={n.id}>{n.nome}</option>)}
                </select>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
};

export default Classificar;
