import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Printer } from 'lucide-react';
import { entradasDoAno, planilha, resumo, situacao, tetoDoAno, NAO_E_SERVICO } from '@/lib/declaracao';
import type { Task, Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';

interface Props { transactions: Transaction[]; tasks: Task[] }

const CHAVE = 'declaracao:abertura';
const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const cartao = 'bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5';
const campo = 'bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none';
const botao = 'inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50 bg-slate-800 border border-slate-700 text-slate-200';

const SITUACAO = {
  ok: ['Dentro do teto', 'text-emerald-400', 'bg-emerald-500'],
  atencao: ['Passou de 80% do teto: acompanhe de perto', 'text-amber-400', 'bg-amber-500'],
  ate20: ['Teto excedido em até 20%: fale com um contador', 'text-rose-400', 'bg-rose-500'],
  acima: ['Teto excedido em mais de 20%: fale com um contador agora', 'text-rose-400', 'bg-rose-500']
} as const;

const DECLARACOES: [string, string, string][] = [
  ['DAS', 'Todo dia 20', 'Guia mensal do MEI. Paga mesmo sem faturar. Só existe depois de abrir o MEI.'],
  ['Controle do mês', 'Até o dia 20 seguinte', 'Anote o que faturou e guarde notas e comprovantes. Use a planilha desta tela.'],
  ['Nota fiscal', 'A cada serviço', 'Obrigatória para cliente com CNPJ. Para pessoa física, a partir de 2027, a DASN vale como documento, salvo se o cliente pedir.'],
  ['DASN-Simei', 'Até 31 de maio', 'Declaração anual do MEI, com o total faturado no ano anterior (o de 2027 vai até 31/05/2028).'],
  ['Imposto de renda', 'Março a maio', 'É do seu CPF e separado da DASN. Confirme com um contador se você precisa entregar.']
];

const DeclaracaoView: React.FC<Props> = ({ transactions, tasks }) => {
  const anoAtual = Number(getLocalDateString().slice(0, 4));
  const [ano, setAno] = useState(anoAtual);
  const [abertura, setAbertura] = useState<string>(() => localStorage.getItem(CHAVE) ?? '');
  const anos = [...new Set([anoAtual, anoAtual + 1, ...transactions.map(t => Number(t.date.slice(0, 4)))])].filter(Boolean).sort((a, b) => b - a);
  const antesDoMei = !abertura || ano < Number(abertura.slice(0, 4));
  const abre = antesDoMei ? null : abertura;
  const r = resumo(transactions, tasks, ano, abre);
  const entradas = entradasDoAno(transactions, ano, abre);
  const teto = tetoDoAno(ano, abre);
  const base = Math.max(r.recebido, r.feito);
  const [texto, cor, barra] = SITUACAO[teto ? situacao(base, teto) : 'ok'];
  const meses = r.meses.filter(m => m.recebido || m.feito);

  const salvarAbertura = (v: string) => {
    setAbertura(v);
    localStorage.setItem(CHAVE, v);
  };
  const baixar = () => {
    const url = URL.createObjectURL(new Blob([planilha(entradas)], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `servicos-recebidos-${ano}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const tabela = (linha: string) => (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr><th scope="col" className="text-left py-2">Mês</th><th scope="col" className="text-right py-2">Recebido</th><th scope="col" className="text-right py-2">Trabalho concluído</th></tr>
      </thead>
      <tbody>
        {meses.map(m => (
          <tr key={m.mes} className={`border-t ${linha}`}><td className="py-2">{m.mes}</td><td className="text-right">{brl(m.recebido)}</td><td className="text-right">{brl(m.feito)}</td></tr>
        ))}
        <tr className={`border-t ${linha} font-bold`}><td className="py-2">Total de {ano}</td><td className="text-right">{brl(r.recebido)}</td><td className="text-right">{brl(r.feito)}</td></tr>
      </tbody>
    </table>
  );

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-3xl mx-auto">
      <header>
        <h1 className="text-xl font-bold text-white font-display">Declaração</h1>
        <p className="text-xs text-slate-500">Controle para se organizar. Não substitui contador nem a Receita Federal.</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-400">Ano
          <select className={`${campo} block mt-1`} value={ano} onChange={e => setAno(Number(e.target.value))}>
            {anos.map(a => <option key={a} value={a}>{a}</option>)}
          </select></label>
        <label className="text-xs text-slate-400">Abertura do MEI (deixe vazio se ainda não abriu)
          <input type="month" className={`${campo} block mt-1`} value={abertura} onChange={e => salvarAbertura(e.target.value)} /></label>
      </div>

      {teto && (
        <section className={`${cartao} space-y-2`}>
          <p className="text-xs text-slate-400">Teto do MEI em {ano}: {brl(teto)}</p>
          <p className="text-2xl font-bold text-white tabular-nums">{brl(base)}</p>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden" role="img" aria-label={`${Math.round(base / teto * 100)}% do teto`}>
            <div className={`h-full ${barra}`} style={{ width: `${Math.min(100, base / teto * 100)}%` }} />
          </div>
          <p className={`text-sm font-semibold ${cor}`}>{texto}</p>
          <p className="text-xs text-slate-500">Restam {brl(Math.max(0, teto - base))}. Usa o maior entre o recebido e o trabalho concluído.</p>
          {antesDoMei && <p className="text-xs text-amber-400">Sem MEI em {ano}: o que você recebeu é renda do seu CPF. A barra é só uma simulação.</p>}
        </section>
      )}

      <section className={`${cartao} space-y-3`}>
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Serviços de {ano}</h2>
          <div className="flex gap-2">
            <button onClick={baixar} disabled={!entradas.length} className={botao}><Download size={14} /> Planilha</button>
            <button onClick={() => window.print()} disabled={!meses.length} className={botao}><Printer size={14} /> PDF</button>
          </div>
        </div>
        {meses.length ? <div className="overflow-x-auto text-slate-200">{tabela('border-slate-800')}</div>
          : <p className="text-sm text-slate-400">Nada registrado neste ano.</p>}
        <p className="text-xs text-slate-500">Entrada que não é serviço (ajuda da família, reembolso)? Edite no Fluxo e escolha a categoria "{NAO_E_SERVICO}".</p>
      </section>

      <section className={`${cartao} space-y-3`}>
        <h2 className="text-sm font-bold text-white">O que declarar</h2>
        {DECLARACOES.map(([nome, quando, oque]) => (
          <div key={nome} className="border-t border-slate-800 pt-2">
            <p className="text-sm text-slate-200 font-semibold">{nome} <span className="text-xs font-normal text-slate-400">· {quando}</span></p>
            <p className="text-xs text-slate-500">{oque}</p>
          </div>
        ))}
        <p className="text-xs text-amber-400">Criação de design (flyer, logo, identidade visual) não está entre as ocupações do MEI. Vale confirmar com um contador antes de abrir.</p>
      </section>

      {createPortal(
        <div id="printable-area" className="hidden print:block text-black">
          <style>{'@media print { #root { display: none !important; } }'}</style>
          <h1 className="text-lg font-bold">Serviços de {ano}</h1>
          <p className="text-xs mb-3">Gerado em {getLocalDateString().split('-').reverse().join('/')}. Relatório de controle.</p>
          {tabela('border-gray-300')}
        </div>,
        document.body
      )}
    </div>
  );
};

export default DeclaracaoView;
