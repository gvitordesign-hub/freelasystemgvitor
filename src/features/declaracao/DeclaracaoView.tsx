import React, { useEffect, useRef, useState } from 'react';
import { db } from '@/lib/database';
import RelatorioAnual from './RelatorioAnual';
import { entradasDoAno, origem, porOrigem, resumo, tetoDoAno, usoDoTeto, NAO_E_SERVICO } from '@/lib/declaracao';
import type { Client, Invoice, Task, Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';

interface Props {
  transactions: Transaction[];
  tasks: Task[];
  invoices: Invoice[];
  clients: Client[];
  businessName?: string;
  onUpdateTransaction: (id: string, patch: Partial<Transaction>) => Promise<void>;
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const cartao = 'bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5';
const campo = 'bg-slate-800 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white outline-none';

const SITUACAO = {
  ok: ['Dentro do teto', 'text-emerald-400', 'bg-emerald-500'],
  atencao: ['Passou de 80% do teto: acompanhe de perto', 'text-amber-400', 'bg-amber-500'],
  confirmar: ['Dentro do teto desde a abertura. Confirme com o contador a renda anterior', 'text-amber-400', 'bg-amber-500'],
  ate20: ['Passou do teto em até 20%: você paga a diferença e sai do MEI em 1º de janeiro do ano seguinte', 'text-rose-400', 'bg-rose-500'],
  acima: ['Passou do teto em mais de 20%: a saída do MEI é retroativa. Fale com um contador agora', 'text-rose-400', 'bg-rose-500']
} as const;

const DECLARACOES: [string, string, string][] = [
  ['DAS', 'Todo dia 20', 'Guia mensal do MEI. Paga mesmo sem faturar. Só existe depois de abrir o MEI.'],
  ['Controle do mês', 'Até o dia 20 seguinte', 'Anote o que faturou e guarde notas e comprovantes. Use o relatório desta tela.'],
  ['Nota fiscal', 'A cada serviço', 'Obrigatória para cliente com CNPJ. Para pessoa física, a partir de 2027, a DASN vale como documento, salvo se o cliente pedir.'],
  ['DASN-Simei', 'Até 31 de maio', 'Declaração anual do MEI, só com a parte do MEI do ano anterior (a de 2027 vai até 31/05/2028).'],
  ['Saída do MEI por excesso', 'Último dia útil do mês seguinte', 'Só se passar do teto: é o prazo para comunicar a Receita.'],
  ['Imposto de renda', 'Março a maio', 'É do seu CPF e separado da DASN. Inclui o que você recebeu como autônomo. Confirme com um contador se você precisa entregar.']
];

const DeclaracaoView: React.FC<Props> = ({ transactions, tasks, invoices, clients, businessName, onUpdateTransaction }) => {
  const anoAtual = Number(getLocalDateString().slice(0, 4));
  const [ano, setAno] = useState(anoAtual);
  const [abertura, setAbertura] = useState('');
  const [ehMei, setEhMei] = useState(false);
  const ultimoMes = useRef(''); // volta sozinho se a pessoa marcar Não e depois Sim
  const [conta, setConta] = useState<'carregando' | 'ok' | 'erroLer' | 'erroSalvar'>('carregando');
  const [salvando, setSalvando] = useState<string | null>(null);
  const fila = useRef(Promise.resolve());
  useEffect(() => {
    let ativo = true;
    db.mei.abertura()
      .then(m => { if (ativo) { setAbertura(m ?? ''); setEhMei(!!m); setConta('ok'); } })
      .catch(() => { if (ativo) setConta('erroLer'); });
    return () => { ativo = false; };
  }, []);
  const anos = [...new Set([anoAtual, anoAtual + 1, ...transactions.map(t => Number(t.date.slice(0, 4)))])].filter(Boolean).sort((a, b) => b - a);
  // MEI sem mês informado: vale o teto do ano inteiro até a pessoa preencher
  const semMei = !ehMei || (!!abertura && ano < Number(abertura.slice(0, 4)));
  const abre = semMei || !abertura ? null : abertura;
  const r = resumo(transactions, tasks, ano);
  const entradas = entradasDoAno(transactions, ano);
  const partes = porOrigem(entradas, abre);
  const marcaveis = abre ? entradas.filter(t => t.date.slice(0, 7) >= abre) : [];
  const teto = tetoDoAno(ano, abre);
  const uso = usoDoTeto(r, teto ?? Infinity, abre);
  const base = uso.usado;
  const [texto, cor, barra] = SITUACAO[uso.situacao];
  const mesDaAbertura = abre?.split('-').reverse().join('/');
  const meses = r.meses.filter(m => m.recebido || m.feito);

  const salvarAbertura = (v: string) => {
    setAbertura(v);
    if (v && Number(v.slice(0, 4)) < 2009) return; // ano ainda sendo digitado
    // Em fila, para o último valor escolhido ser o que fica gravado
    fila.current = fila.current
      .then(() => db.mei.salvarAbertura(v || null))
      .then(() => setConta('ok'), () => setConta('erroSalvar'));
  };
  const escolher = (sim: boolean) => {
    if (sim === ehMei) return;
    setEhMei(sim);
    if (!sim) { ultimoMes.current = abertura; if (abertura) salvarAbertura(''); }
    else if (ultimoMes.current) salvarAbertura(ultimoMes.current);
  };
  const marcar = async (id: string, natureza: string) => {
    setSalvando(id);
    await onUpdateTransaction(id, { natureza: natureza || null });
    setSalvando(null);
  };
  const tabela = (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr><th scope="col" className="text-left py-2">Mês</th><th scope="col" className="text-right py-2">Recebido</th><th scope="col" className="text-right py-2">Trabalho concluído</th></tr>
      </thead>
      <tbody>
        {meses.map(m => (
          <tr key={m.mes} className="border-t border-slate-800"><td className="py-2">{m.mes}</td><td className="text-right">{brl(m.recebido)}</td><td className="text-right">{brl(m.feito)}</td></tr>
        ))}
        <tr className="border-t border-slate-800 font-bold"><td className="py-2">Total de {ano}</td><td className="text-right">{brl(r.recebido)}</td><td className="text-right">{brl(r.feito)}</td></tr>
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
        <fieldset disabled={conta === 'carregando' || conta === 'erroLer'}>
          <legend className="text-xs text-slate-400">Você é MEI?</legend>
          <div className="flex mt-1 rounded-xl border border-slate-700 overflow-hidden">
            {([[false, 'Não'], [true, 'Sim']] as const).map(([v, nome]) => (
              <label key={nome} className={`px-5 py-2.5 text-sm font-semibold cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 ${ehMei === v ? 'bg-slate-100 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                <input type="radio" name="eh-mei" className="sr-only" checked={ehMei === v} onChange={() => escolher(v)} />{nome}
              </label>
            ))}
          </div>
        </fieldset>
        {ehMei && <label className="text-xs text-slate-400">Mês em que o MEI foi aberto
          <input type="month" className={`${campo} block mt-1`} value={abertura} disabled={conta === 'carregando' || conta === 'erroLer'} onChange={e => salvarAbertura(e.target.value)} /></label>}
      </div>
      {ehMei && !abertura && <p className="text-xs text-amber-400">Informe o mês de abertura para salvar a escolha. Sem ele, a tela usa o teto do ano inteiro.</p>}
      {conta === 'erroLer' && <p role="alert" className="text-xs text-rose-400">Não foi possível ler o mês de abertura. Recarregue a página; até lá, a conta abaixo considera que não há MEI.</p>}
      {conta === 'erroSalvar' && <p role="alert" className="text-xs text-rose-400">A escolha não foi salva. Tente de novo.</p>}

      {semMei && (
        <section className={`${cartao} space-y-2`}>
          <p className="text-xs text-slate-400">Recebido no seu CPF em {ano}</p>
          <p className="text-2xl font-bold text-white tabular-nums">{brl(r.recebido)}</p>
          <p className="text-sm font-semibold text-slate-200">{ehMei ? `Em ${ano} você ainda não tinha MEI: o teto não se aplica` : 'Sem MEI, não há teto do MEI'}</p>
          <p className="text-xs text-slate-500">Esse valor é renda do seu CPF e pode entrar no imposto de renda. Confirme com um contador.</p>
          {teto && !ehMei && <p className="border-t border-slate-800 pt-2 text-xs text-slate-400">Simulação: com MEI aberto o ano inteiro, o teto de {ano} seria {brl(teto)}, e você teria usado {brl(uso.anoTodo)} ({Math.round(uso.anoTodo / teto * 100)}%).</p>}
        </section>
      )}

      {teto && !semMei && (
        <section className={`${cartao} space-y-2`}>
          <p className="text-xs text-slate-400">Teto do MEI em {ano}: {brl(teto)}{uso.separado && `, proporcional à abertura em ${mesDaAbertura}`}</p>
          {uso.separado && <p className="text-xs text-slate-400">Feito a partir de {mesDaAbertura}, com o MEI aberto:</p>}
          <p className="text-2xl font-bold text-white tabular-nums">{brl(base)}</p>
          <div className="h-2 rounded-full bg-slate-800 overflow-hidden" role="img" aria-label={`${Math.round(base / teto * 100)}% do teto`}>
            <div className={`h-full ${barra}`} style={{ width: `${Math.min(100, base / teto * 100)}%` }} />
          </div>
          <p className={`text-sm font-semibold ${cor}`}>{texto}</p>
          <p className="text-xs text-slate-500">Restam {brl(Math.max(0, teto - base))}. Usa o maior entre o recebido e o trabalho concluído, somando MEI e CPF.</p>
          {uso.separado && (
            <div className="border-t border-slate-800 pt-2 space-y-1">
              <p className="text-sm text-slate-200 flex flex-wrap justify-between gap-x-3"><span>Ano todo, com o que veio antes pelo CPF</span><span className="font-bold tabular-nums">{brl(uso.anoTodo)}</span></p>
              <p className="text-xs text-amber-400">{uso.anoTodo > teto ? 'Somando tudo, passa do teto proporcional. ' : ''}Pergunte ao contador se a renda do CPF anterior à abertura conta no teto deste ano.</p>
            </div>
          )}
        </section>
      )}

      <section className={`${cartao} space-y-3`}>
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="text-sm font-bold text-white">Mês a mês em {ano}</h2>
        </div>
        {meses.length ? <div className="overflow-x-auto text-slate-200">{tabela}</div>
          : <p className="text-sm text-slate-400">Nada registrado neste ano.</p>}
        <p className="text-xs text-slate-500">Entrada que não é serviço (ajuda da família, reembolso)? Edite no Fluxo e escolha a categoria "{NAO_E_SERVICO}".</p>
      </section>

      <RelatorioAnual ano={ano} abertura={abre} transactions={transactions} tasks={tasks} invoices={invoices} clients={clients} businessName={businessName} />

      {abre && (
        <section className={`${cartao} space-y-3`}>
          <h2 className="text-sm font-bold text-white">Recebido pelo MEI e pelo CPF</h2>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {([['MEI', 'Vai na DASN'], ['CPF', 'Vai no seu imposto de renda'], ['Falta marcar', 'Escolha na lista abaixo']] as const).map(([nome, onde]) => (
              <div key={nome}>
                <dt className="text-xs text-slate-400">{nome}</dt>
                <dd className="text-lg font-bold text-white tabular-nums">{brl(partes[nome])}</dd>
                <dd className="text-xs text-slate-500">{onde}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-500">Marque como MEI só o serviço que a sua ocupação cobre, como edição de vídeo. Trabalho faturado e ainda não recebido não aparece aqui, mas pode entrar na DASN: confira antes de declarar.</p>
          {marcaveis.length > 0 && (
            <details open={partes['Falta marcar'] > 0 || undefined}>
              <summary className="text-sm text-slate-200 cursor-pointer py-2">Entradas ({marcaveis.length})</summary>
              <ul className="max-h-96 overflow-y-auto">
                {marcaveis.map(t => (
                  <li key={t.id} className="border-t border-slate-800 py-2 flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-200 truncate">{t.description}</p>
                      <p className="text-xs text-slate-500 tabular-nums">{t.date.slice(0, 10).split('-').reverse().join('/')} · {brl(t.value)}</p>
                    </div>
                    <select aria-label={`Recebido por: ${t.description}`} className={campo} disabled={salvando === t.id}
                      value={origem(t, abre) === 'Falta marcar' ? '' : t.natureza ?? ''} onChange={e => marcar(t.id, e.target.value)}>
                      <option value="">Marcar</option>
                      <option value="RECEITA_MEI">MEI</option>
                      <option value="SERVICO_PF">CPF</option>
                    </select>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>
      )}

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

    </div>
  );
};

export default DeclaracaoView;
