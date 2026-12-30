import React, { useEffect, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Printer } from 'lucide-react';
import { db } from '@/lib/database';
import { cnpjValido, formatarDocumento, limparDocumento } from '@/lib/documento';
import { AVISO_LEGAL, CONFIG_PADRAO, entradasDoMei, guiasDas, guiasUrgentes, PORTAIS, relatorioMensal, type ConfigMei, type DasPago, type GuiaDas } from '@/lib/mei';
import { NAO_E_SERVICO, origem, porCliente, porOrigem, entradasDoAno, relatorioDeVendas, resumo, tetoDoAno, usoDoTeto } from '@/lib/declaracao';
import type { Client, Invoice, Task, Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';
import FaturamentoImpresso, { carregarFormulario } from './FaturamentoImpresso';
import GuiasDas from './GuiasDas';
import RelatorioAnual from './RelatorioAnual';
import { botaoClaro, brl, campo, dataBr, escreverValor, lerValor, MESES, Portal, Secao } from './ui';

interface Props {
  transactions: Transaction[];
  tasks: Task[];
  invoices: Invoice[];
  clients: Client[];
  businessName?: string;
  ownerName?: string;
  onUpdateTransaction: (id: string, patch: Partial<Transaction>) => Promise<void>;
  /** recarrega os lançamentos depois de registrar uma guia */
  onReload: () => Promise<void> | void;
}

const SITUACAO = {
  ok: ['Dentro do teto', 'text-emerald-400', 'bg-emerald-500'],
  atencao: ['Passou de 80% do teto: acompanhe de perto', 'text-amber-400', 'bg-amber-500'],
  confirmar: ['Dentro do teto desde a abertura. Confirme com o contador a renda anterior', 'text-amber-400', 'bg-amber-500'],
  ate20: ['Passou do teto em até 20%: você paga a diferença e sai do MEI em 1º de janeiro do ano seguinte', 'text-rose-400', 'bg-rose-500'],
  acima: ['Passou do teto em mais de 20%: a saída do MEI é retroativa. Fale com um contador agora', 'text-rose-400', 'bg-rose-500']
} as const;

const somar = (l: Transaction[]) => l.reduce((s, t) => s + Math.round((Number(t.value) || 0) * 100), 0) / 100;

const DeclaracaoView: React.FC<Props> = ({ transactions, tasks, invoices, clients, businessName, ownerName, onUpdateTransaction, onReload }) => {
  const hoje = getLocalDateString();
  const anoAtual = Number(hoje.slice(0, 4));
  const [ano, setAno] = useState(anoAtual);
  const [mes, setMes] = useState(hoje.slice(5, 7));
  const [abertura, setAbertura] = useState('');
  const [ehMei, setEhMei] = useState(false);
  const ultimoMes = useRef(''); // volta sozinho se a pessoa marcar Não e depois Sim
  const [conta, setConta] = useState<'carregando' | 'ok' | 'erroLer' | 'erroSalvar'>('carregando');
  const [config, setConfig] = useState<ConfigMei>(CONFIG_PADRAO);
  const [dasPagos, setDasPagos] = useState<DasPago[] | null>(null);
  const [erroDas, setErroDas] = useState('');
  const [erroCnpj, setErroCnpj] = useState('');
  const [salvando, setSalvando] = useState<string | null>(null);
  const [imprimindo, setImprimindo] = useState(false);
  const [erroPdf, setErroPdf] = useState(false);
  const fila = useRef(Promise.resolve());
  useEffect(() => {
    let ativo = true;
    db.mei.config()
      .then(c => { if (ativo) { setConfig(c); setAbertura(c.abertura ?? ''); setEhMei(!!c.abertura); setConta('ok'); } })
      .catch(() => { if (ativo) setConta('erroLer'); });
    return () => { ativo = false; };
  }, []);
  // Relê quando os lançamentos mudam: excluir a saída do DAS no Fluxo desfaz o pagamento
  useEffect(() => {
    let ativo = true;
    db.mei.dasPagos().then(l => { if (ativo) setDasPagos(l); }, () => { if (ativo) setDasPagos(null); });
    return () => { ativo = false; };
  }, [transactions]);

  const anos = [...new Set([anoAtual, anoAtual + 1, ...transactions.map(t => Number(t.date.slice(0, 4)))])].filter(Boolean).sort((a, b) => b - a);
  // MEI sem mês informado: ainda não dá para saber o que é do MEI, então mostra tudo
  const semMei = !ehMei || !abertura || ano < Number(abertura.slice(0, 4));
  const abre = semMei ? null : abertura;
  const competencia = `${ano}-${mes}`;
  const nomeDoMes = `${MESES[Number(mes) - 1].toLowerCase()} de ${ano}`;
  const mesComMei = !!abre && competencia >= abre;

  const entradas = entradasDoAno(transactions, ano);
  const doMei = entradasDoMei(transactions, ano, abre, semMei);
  const totalAno = somar(doMei);
  const meses = MESES.map((_, i) => { const m = String(i + 1).padStart(2, '0'); return { mes: m, total: somar(doMei.filter(t => t.date.startsWith(`${ano}-${m}`))) }; });
  // Mês anterior à abertura: mostra o que entrou no CPF, em vez de uma lista vazia
  const contadas = abre && !mesComMei ? entradas : doMei;
  const valores = relatorioMensal(contadas, competencia);
  const doMes = entradas.filter(t => t.date.startsWith(competencia));
  const detalhe = new Map(porCliente(doMes, transactions, tasks, invoices, clients).flatMap(g => g.pagamentos.map(p => [p.tx.id, { cliente: g.nome, servico: p.servico }] as const)));
  const aReceber = somar(relatorioDeVendas({ ano, mes }, transactions, tasks, invoices, clients).abertas);

  const teto = tetoDoAno(ano, abre);
  const uso = usoDoTeto(resumo(transactions, tasks, ano), teto ?? Infinity, abre);
  const [texto, cor, barra] = SITUACAO[uso.situacao];

  const temDas = ehMei && !!abertura;
  const guias = temDas ? guiasDas(ano, abertura, dasPagos ?? [], hoje) : [];
  const urgentes = temDas ? guiasUrgentes(abertura, dasPagos ?? [], hoje) : [];

  // Em fila, para o último valor escolhido ser o que fica gravado
  const salvar = (c: Partial<ConfigMei>) => {
    setConfig(a => ({ ...a, ...c }));
    fila.current = fila.current
      .then(() => db.mei.salvar(c))
      .then(() => setConta('ok'), e => { console.error('Error saving MEI config:', e); setConta('erroSalvar'); });
  };
  const salvarAbertura = (v: string) => {
    setAbertura(v);
    if (v && Number(v.slice(0, 4)) < 2009) return; // ano ainda sendo digitado
    salvar({ abertura: v || null });
  };
  const escolher = (sim: boolean) => {
    if (sim === ehMei) return;
    setEhMei(sim);
    if (!sim) { ultimoMes.current = abertura; if (abertura) salvarAbertura(''); }
    else if (ultimoMes.current) salvarAbertura(ultimoMes.current);
  };
  const marcar = async (t: Transaction, v: string) => {
    const comNota = v === 'nota';
    setSalvando(t.id);
    await onUpdateTransaction(t.id, { natureza: v === 'cpf' ? 'SERVICO_PF' : 'RECEITA_MEI', ...(comNota !== !!t.com_nf && { com_nf: comNota }) });
    setSalvando(null);
  };
  const pagarDas = async (g: GuiaDas, valor: number, pagoEm: string) => {
    setErroDas('');
    try {
      await db.mei.pagarDas({ competencia: g.competencia, vencimento: g.vencimento, valor, pagoEm });
      setDasPagos(l => [...(l ?? []), { competencia: g.competencia, valor, pagoEm }]);
      if (valor !== config.dasValor) salvar({ dasValor: valor }); // sugerido na próxima guia
      onReload();
      return true;
    } catch (e) {
      console.error('Error paying DAS:', e);
      setErroDas('A guia não foi registrada. Tente de novo.');
      return false;
    }
  };
  const imprimir = async () => {
    setErroPdf(false);
    try { await carregarFormulario(); } catch { setErroPdf(true); return; }
    const antes = document.title;
    flushSync(() => setImprimindo(true));
    document.title = `Faturamento ${competencia}`; // vira o nome do PDF
    window.addEventListener('afterprint', () => { document.title = antes; setImprimindo(false); }, { once: true });
    window.print();
  };
  const bloqueado = conta === 'carregando' || conta === 'erroLer';

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-3xl mx-auto">
      <header>
        <h1 className="text-xl font-bold text-white font-display">Declaração</h1>
        <p className="text-xs text-slate-500">{AVISO_LEGAL}</p>
      </header>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-slate-400">Mês
          <select className={`${campo} block mt-1`} value={mes} onChange={e => setMes(e.target.value)}>
            {MESES.map((m, i) => <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>)}
          </select></label>
        <label className="text-xs text-slate-400">Ano
          <select className={`${campo} block mt-1`} value={ano} onChange={e => setAno(Number(e.target.value))}>
            {anos.map(a => <option key={a} value={a}>{a}</option>)}
          </select></label>
        <fieldset disabled={bloqueado}>
          <legend className="text-xs text-slate-400">Você é MEI?</legend>
          <div className="flex mt-1 rounded-xl border border-slate-700 overflow-hidden">
            {([[false, 'Não'], [true, 'Sim']] as const).map(([v, nome]) => (
              <label key={nome} className={`px-5 py-2.5 text-sm font-semibold cursor-pointer has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 ${ehMei === v ? 'bg-slate-100 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>
                <input type="radio" name="eh-mei" className="sr-only" checked={ehMei === v} onChange={() => escolher(v)} />{nome}
              </label>
            ))}
          </div>
        </fieldset>
        {ehMei && <label className="text-xs text-slate-400">MEI aberto em
          <input type="month" className={`${campo} block mt-1`} value={abertura} disabled={bloqueado} onChange={e => salvarAbertura(e.target.value)} /></label>}
      </div>
      {ehMei && !abertura && <p className="text-xs text-amber-400">Informe o mês de abertura para salvar a escolha.</p>}
      {conta === 'erroLer' && <p role="alert" className="text-xs text-rose-400">Não foi possível ler seus dados de MEI. Recarregue a página; até lá, a conta abaixo considera que não há MEI.</p>}
      {conta === 'erroSalvar' && <p role="alert" className="text-xs text-rose-400">A última alteração não foi salva. Tente de novo.</p>}

      <Secao id="mes" titulo={`Faturamento de ${nomeDoMes}`} ajuda="Serviços recebidos no mês. Confira com o extrato da sua conta.">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-2xl font-bold text-white tabular-nums">{brl(valores.total)}</p>
          <button type="button" className={botaoClaro} onClick={imprimir}><Printer size={14} aria-hidden /> Gerar PDF do mês</button>
        </div>
        {erroPdf && <p role="alert" className="text-xs text-rose-400">O formulário não carregou. Verifique a internet e tente de novo.</p>}
        {!mesComMei && <p className="text-xs text-slate-500">O PDF usa o formulário oficial do MEI. Sem MEI aberto neste mês, ele serve só como controle seu.</p>}
        {mesComMei && <p className="text-xs text-slate-400 tabular-nums">Sem nota fiscal: {brl(valores.semNota)} · Com nota fiscal: {brl(valores.comNota)}</p>}
        {doMes.length ? (
          <ul>
            {doMes.map(t => (
              <li key={t.id} className="border-t border-slate-800 py-2 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-200 truncate">{detalhe.get(t.id)?.servico || t.description}</p>
                  <p className="text-xs text-slate-500 truncate tabular-nums">{dataBr(t.date)} · {detalhe.get(t.id)?.cliente}</p>
                </div>
                <p className="text-sm text-slate-200 tabular-nums whitespace-nowrap">{brl(t.value)}</p>
                {mesComMei && (
                  <select aria-label={`Nota fiscal: ${t.description}`} className={`${campo} max-w-[8rem]`} disabled={salvando === t.id}
                    value={origem(t, abre) === 'CPF' ? 'cpf' : t.com_nf ? 'nota' : 'sem'} onChange={e => marcar(t, e.target.value)}>
                    <option value="sem">Sem nota</option>
                    <option value="nota">Com nota</option>
                    <option value="cpf">No CPF</option>
                  </select>
                )}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-slate-400">Nada recebido neste mês.</p>}
        {aReceber > 0 && <p className="text-xs text-amber-400">{brl(aReceber)} em serviços feitos neste mês ainda não foram recebidos e não entram na soma.</p>}
        <p className="text-xs text-slate-500">Recebeu e não está aqui? Lance no Fluxo de Caixa. Não é serviço? Edite no Fluxo e use a categoria "{NAO_E_SERVICO}".</p>
      </Secao>

      <Secao id="ano" titulo={`Total de ${ano}`} ajuda={semMei ? 'Tudo o que você recebeu no CPF.' : `É o valor de serviços da declaração anual (DASN), entregue até 31/05/${ano + 1}.`}>
        <p className="text-2xl font-bold text-white tabular-nums">{brl(totalAno)}</p>
        {teto !== null && (
          <div className="space-y-2">
            <div className="h-2 rounded-full bg-slate-800 overflow-hidden" role="img" aria-label={`${Math.round(uso.usado / teto * 100)}% do teto`}>
              <div className={`h-full ${barra}`} style={{ width: `${Math.min(100, uso.usado / teto * 100)}%` }} />
            </div>
            <p className={`text-sm font-semibold ${semMei ? 'text-slate-200' : cor}`}>{semMei ? `Simulação: usaria ${Math.round(uso.usado / teto * 100)}% do teto do MEI` : texto}</p>
            <p className="text-xs text-slate-500">Teto de {ano}: {brl(teto)}{uso.separado && ', proporcional ao mês de abertura'}. Restam {brl(Math.max(0, teto - uso.usado))}, contando {brl(uso.usado)}: o maior entre o recebido e os serviços feitos{uso.separado && ' desde a abertura'}.</p>
            {uso.separado && uso.anoTodo > uso.usado && <p className="text-xs text-amber-400">Antes de abrir o MEI você também teve renda no CPF. Pergunte ao contador se ela conta no teto deste ano.</p>}
          </div>
        )}
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {meses.map((m, i) => (
            <li key={m.mes}>
              <button type="button" onClick={() => setMes(m.mes)} aria-pressed={m.mes === mes}
                className={`w-full text-left rounded-xl border px-3 py-2 cursor-pointer ${m.mes === mes ? 'border-slate-400 bg-slate-800' : 'border-slate-800 hover:bg-slate-800'}`}>
                <span className="block text-xs text-slate-400">{MESES[i]}</span>
                <span className="block text-sm font-semibold text-slate-200 tabular-nums">{brl(m.total)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!semMei && porOrigem(entradas, abre).CPF > 0 && <p className="text-xs text-slate-500">Recebido no CPF, fora desta soma: {brl(porOrigem(entradas, abre).CPF)}.</p>}
        {!semMei && <Portal href={PORTAIS.dasn}>Declarar no site oficial</Portal>}
      </Secao>

      <GuiasDas ano={ano} guias={guias} urgentes={urgentes} valorPadrao={config.dasValor} ativo={temDas} erro={dasPagos === null} onPagar={pagarDas} />
      {erroDas && <p role="alert" className="text-xs text-rose-400">{erroDas}</p>}

      <details className="space-y-4">
        <summary className="text-sm text-slate-300 cursor-pointer py-2">Mais opções</summary>
        {ehMei && (
          <Secao id="dados" titulo="Dados do formulário" ajuda="Salvos quando você sai do campo. O nome vem das Configurações.">
            <fieldset disabled={bloqueado} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs text-slate-400">CNPJ do MEI
                <input key={config.cnpj} defaultValue={formatarDocumento(config.cnpj)} aria-invalid={!!erroCnpj} className={`${campo} block mt-1 w-full`} onBlur={e => {
                  const v = limparDocumento(e.target.value);
                  if (v && !cnpjValido(v)) { setErroCnpj('CNPJ inválido. Confira os números.'); return; }
                  setErroCnpj('');
                  if (v !== config.cnpj) salvar({ cnpj: v });
                }} />
                {erroCnpj && <span className="block mt-1 text-rose-400">{erroCnpj}</span>}</label>
              <label className="text-xs text-slate-400">Valor mensal do DAS
                <input key={config.dasValor} defaultValue={escreverValor(config.dasValor)} inputMode="decimal" className={`${campo} block mt-1 w-full`} onBlur={e => {
                  const v = lerValor(e.target.value);
                  if (v !== config.dasValor) salvar({ dasValor: v });
                }} /></label>
            </fieldset>
          </Secao>
        )}
        <RelatorioAnual ano={ano} abertura={abre} transactions={transactions} tasks={tasks} invoices={invoices} clients={clients} businessName={businessName} semImpressao={imprimindo} />
      </details>

      <p className="text-xs text-slate-500">Cliente com CNPJ exige nota fiscal: <a className="underline" href={PORTAIS.nota} target="_blank" rel="noopener noreferrer">emitir no site oficial</a>. Criação de design não está entre as ocupações do MEI; confirme com um contador antes de abrir.</p>

      {imprimindo && createPortal(
        <FaturamentoImpresso ano={ano} mes={mes} mei={mesComMei} cnpj={config.cnpj} nome={ownerName} negocio={businessName} valores={valores}
          linhas={contadas.filter(t => t.date.startsWith(competencia)).map(t => ({ id: t.id, data: t.date, cliente: detalhe.get(t.id)?.cliente ?? '', servico: detalhe.get(t.id)?.servico || t.description, valor: t.value, comNota: !!t.com_nf }))}
          meses={meses} totalAno={totalAno} foraDoMei={semMei ? 0 : porOrigem(entradas, abre).CPF} teto={teto} />, document.body)}
    </div>
  );
};

export default DeclaracaoView;
