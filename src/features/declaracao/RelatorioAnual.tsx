import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer } from 'lucide-react';
import RelatorioImpresso from './RelatorioImpresso';
import { planilha, porCliente, relatorioDeVendas } from '@/lib/declaracao';
import type { Client, Invoice, Task, Transaction } from '@/types';

interface Props {
  ano: number;
  abertura: string | null;
  transactions: Transaction[];
  tasks: Task[];
  invoices: Invoice[];
  clients: Client[];
  businessName?: string;
  /** outro documento desta página está sendo impresso */
  semImpressao?: boolean;
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const TIPOS: Record<string, string> = { PJ: 'Empresas', PF: 'Pessoas físicas', nao: 'Não informado' };
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const campo = 'block mt-1 w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none cursor-pointer';
const botao = 'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed border';

const RelatorioAnual: React.FC<Props> = ({ ano, abertura, transactions, tasks, invoices, clients, businessName, semImpressao }) => {
  const [mes, setMes] = useState('');
  const [cliente, setCliente] = useState('');
  const [tipo, setTipo] = useState('');
  const [detalhar, setDetalhar] = useState(true);

  const r = relatorioDeVendas({ ano, mes, cliente, tipo }, transactions, tasks, invoices, clients);
  const vazio = !r.quantidade && !r.entradas.length && !r.abertas.length;
  const filtros = [
    mes && MESES[Number(mes) - 1].toLowerCase(),
    cliente && (cliente === 'sem' ? 'sem cliente' : `cliente ${clients.find(c => c.id === cliente)?.name ?? ''}`),
    tipo && `tipo ${TIPOS[tipo].toLowerCase()}`
  ].filter(Boolean).join(', ');
  const incompletos = r.clientes.filter(c => c.id && c.recebido && (!c.tipo || !c.documento)).length;
  const nome = `Relatório ${filtros ? 'parcial' : 'anual'} de vendas ${ano}`;

  const imprimir = () => {
    // O navegador usa o título da página como nome do PDF
    const antes = document.title;
    document.title = nome;
    window.addEventListener('afterprint', () => { document.title = antes; }, { once: true });
    window.print();
  };
  const baixar = () => {
    const csv = planilha(porCliente(r.entradas, transactions, tasks, invoices, clients), clients, abertura);
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nome}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section id="decl-anual" className="scroll-mt-4 bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      <div>
        <h2 className="text-sm font-bold text-white">Relatório anual de vendas</h2>
        <p className="text-xs text-slate-500">Para a declaração, deixe todos os filtros abertos: assim ele traz o ano inteiro.</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="text-xs text-slate-400">Período
          <select className={campo} value={mes} onChange={e => setMes(e.target.value)}>
            <option value="">Ano inteiro ({ano})</option>
            {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
          </select></label>
        <label className="text-xs text-slate-400">Cliente
          <select className={campo} value={cliente} onChange={e => setCliente(e.target.value)}>
            <option value="">Todos</option>
            <option value="sem">Sem cliente</option>
            {[...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label className="text-xs text-slate-400">Quem contrata
          <select className={campo} value={tipo} onChange={e => setTipo(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select></label>
      </div>
      {filtros && (
        <p className="text-xs text-amber-400">Relatório parcial: {filtros}.{' '}
          <button type="button" className="underline cursor-pointer" onClick={() => { setMes(''); setCliente(''); setTipo(''); }}>Limpar filtros</button></p>
      )}

      <dl className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {([[`Serviços prestados (${r.quantidade})`, r.prestado], ['Recebido', r.recebido.total], ['De empresas', r.recebido.PJ], ['De pessoas físicas', r.recebido.PF], ['Feito, a receber', r.aberto]] as const).map(([k, v]) => (
          <div key={k}><dt className="text-xs text-slate-400">{k}</dt><dd className="text-base font-bold text-white tabular-nums">{brl(v)}</dd></div>
        ))}
      </dl>
      {incompletos > 0 && <p className="text-xs text-amber-400">{incompletos} {incompletos === 1 ? 'cliente está' : 'clientes estão'} sem tipo ou CPF/CNPJ. Complete em Clientes para o relatório sair completo.</p>}

      {vazio ? <p className="text-sm text-slate-400">Nada encontrado com esses filtros.</p> : (
        <details>
          <summary className="text-sm text-slate-200 cursor-pointer py-1">Ver por cliente ({r.clientes.length})</summary>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-slate-200 tabular-nums">
              <thead><tr><th scope="col" className="text-left py-2">Cliente</th><th scope="col" className="text-right py-2 pl-3">Recebido</th><th scope="col" className="text-right py-2 pl-3">A receber</th></tr></thead>
              <tbody>{r.clientes.map(c => (
                <tr key={c.id} className="border-t border-slate-800">
                  <td className="py-2">{c.nome}<span className="block text-xs text-slate-500">{[c.tipo, c.documento].filter(Boolean).join(' · ') || 'Sem tipo e CPF/CNPJ'}</span></td>
                  <td className="text-right pl-3 whitespace-nowrap">{brl(c.recebido)}</td><td className="text-right pl-3 whitespace-nowrap">{brl(c.aberto)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </details>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={imprimir} disabled={vazio} className={`${botao} bg-slate-100 border-slate-100 text-slate-950`}><Printer size={14} /> Gerar PDF</button>
        <button type="button" onClick={baixar} disabled={!r.entradas.length} className={`${botao} bg-slate-800 border-slate-700 text-slate-200`}><Download size={14} /> Planilha</button>
        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer py-2">
          <input type="checkbox" checked={detalhar} onChange={e => setDetalhar(e.target.checked)} /> Detalhar cada serviço no PDF</label>
      </div>

      {!semImpressao && createPortal(
        <RelatorioImpresso titulo={`Relatório anual de vendas ${ano}`} entradas={r.entradas} vendas={r} filtros={filtros || undefined} detalhar={detalhar}
          transactions={transactions} tasks={tasks} invoices={invoices} clients={clients} businessName={businessName} abertura={abertura} />,
        document.body
      )}
    </section>
  );
};

export default RelatorioAnual;
