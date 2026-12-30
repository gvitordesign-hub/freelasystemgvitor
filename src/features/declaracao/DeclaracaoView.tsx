import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { Check, Printer } from 'lucide-react';
import { db } from '@/lib/database';
import { cnpjValido, formatarDocumento, limparDocumento } from '@/lib/documento';
import { AVISO_LEGAL, CONFIG_PADRAO, conferenciaPendente, entradasDoMei, guiasDas, guiasUrgentes, PORTAIS, relatorioMensal, type ConfigMei, type DasPago, type GuiaDas } from '@/lib/mei';
import { marcasPorNota, NAO_E_SERVICO, porNota, porOrigem, entradasDoAno, relatorioDeVendas, resumo, ritmoDoTeto, tetoDoAno, usoDoTeto, type NotaRecebida } from '@/lib/declaracao';
import type { Client, Invoice, Task, Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';
import FaturamentoImpresso, { carregarFormulario } from './FaturamentoImpresso';
import GuiasDas from './GuiasDas';
import Lembretes from './Lembretes';
import RelatorioAnual from './RelatorioAnual';
import { botaoClaro, botaoEscuro, brl, campo, dataBr, escreverValor, lerValor, MESES, Portal, Secao } from './ui';

interface Props {
  transactions: Transaction[];
  tasks: Task[];
  invoices: Invoice[];
  clients: Client[];
  businessName?: string;
  ownerName?: string;
  /** marca todos os recebimentos de uma nota de uma vez */
  onMarcar: (ids: string[], marca: { natureza: 'RECEITA_MEI' | 'SERVICO_PF'; com_nf: boolean }) => Promise<void>;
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

const DeclaracaoView: React.FC<Props> = ({ transactions: lancamentos, tasks, invoices, clients, businessName, ownerName, onMarcar, onReload }) => {
  const transactions = useMemo(() => marcasPorNota(lancamentos, tasks), [lancamentos, tasks]);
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
  const agrupar = (l: Transaction[]) => porNota(l, transactions, tasks, invoices, clients, abre);
  const notasDoMes = agrupar(doMes);
  const aReceber = somar(relatorioDeVendas({ ano, mes }, transactions, tasks, invoices, clients).abertas);

  const teto = tetoDoAno(ano, abre);
  const uso = usoDoTeto(resumo(transactions, tasks, ano), teto ?? Infinity, abre);
  const [texto, cor, barra] = SITUACAO[uso.situacao];
  const ritmo = ritmoDoTeto(ano, abre, uso.usado, teto ?? 0, hoje);

  const bloqueado = conta === 'carregando' || conta === 'erroLer';
  const conferido = config.conferidos.includes(competencia);
  const aConferir = bloqueado ? null : conferenciaPendente(transactions, config, hoje);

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
  const marcar = async (n: NotaRecebida, v: string) => {
    setSalvando(n.id);
    await onMarcar(n.ids, { natureza: v === 'cpf' ? 'SERVICO_PF' : 'RECEITA_MEI', com_nf: v === 'nota' });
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

      {aConferir && aConferir !== competencia && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-3 sm:px-4">
          <p className="flex-1 min-w-[12rem] text-sm text-amber-400">Falta conferir {MESES[Number(aConferir.slice(5)) - 1].toLowerCase()} de {aConferir.slice(0, 4)} com o extrato da sua conta.</p>
          <button type="button" className={botaoEscuro} onClick={() => { setAno(Number(aConferir.slice(0, 4))); setMes(aConferir.slice(5)); }}>Abrir o mês</button>
        </div>
      )}

      <Secao id="mes" titulo={`Faturamento de ${nomeDoMes}`} ajuda={`O que entrou no mês, por nota do cliente.${mesComMei ? ' Marque "Com nota" quando emitir a nota fiscal: vale para a nota inteira.' : ''}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-2xl font-bold text-white tabular-nums">{brl(valores.total)}</p>
          <button type="button" className={botaoClaro} onClick={imprimir}><Printer size={14} aria-hidden /> Gerar PDF do mês</button>
        </div>
        {erroPdf && <p role="alert" className="text-xs text-rose-400">O formulário não carregou. Verifique a internet e tente de novo.</p>}
        {!mesComMei && <p className="text-xs text-slate-500">O PDF usa o formulário oficial do MEI. Sem MEI aberto neste mês, ele serve só como controle seu.</p>}
        {mesComMei && <p className="text-xs text-slate-400 tabular-nums">Sem nota fiscal: {brl(valores.semNota)} · Com nota fiscal: {brl(valores.comNota)}</p>}
        {notasDoMes.length ? (
          <ul>
            {notasDoMes.map(n => (
              <li key={n.id} className="border-t border-slate-800 py-2 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-slate-200 truncate">{n.titulo}</p>
                  <p className="text-xs text-slate-500 truncate">{n.cliente}</p>
                  <p className="text-xs text-slate-500 tabular-nums">{n.dias.length === 1 ? dataBr(n.dias[0].data) : n.dias.map(d => `${dataBr(d.data).slice(0, 5)}: ${brl(d.valor)}`).join(' · ')}</p>
                </div>
                <p className="text-sm text-slate-200 tabular-nums whitespace-nowrap">{brl(n.valor)}</p>
                {mesComMei && (
                  <select aria-label={`Nota fiscal de ${n.titulo}`} className={`${campo} max-w-[8rem]`} disabled={salvando === n.id}
                    value={n.cpf ? 'cpf' : n.comNota ? 'nota' : 'sem'} onChange={e => marcar(n, e.target.value)}>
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
        {competencia < hoje.slice(0, 7) && (
          <div className="flex flex-wrap items-center gap-3 border-t border-slate-800 pt-3">
            <p className={`flex-1 min-w-[12rem] text-sm ${conferido ? 'text-emerald-400' : 'text-slate-300'}`}>{conferido ? 'Mês conferido com o extrato.' : 'Gere o PDF, compare com o extrato e marque aqui.'}</p>
            <button type="button" className={botaoEscuro} disabled={bloqueado}
              onClick={() => salvar({ conferidos: conferido ? config.conferidos.filter(m => m !== competencia) : [...config.conferidos, competencia] })}>
              {conferido ? 'Desfazer' : <><Check size={14} aria-hidden /> Já conferi</>}</button>
          </div>
        )}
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
            <dl className="grid grid-cols-2 gap-2 text-xs text-slate-400">
              <div><dt>Limite médio por mês</dt><dd className="text-sm font-semibold text-slate-200 tabular-nums">{brl(ritmo.limite)}</dd></div>
              <div><dt>Sua média por mês</dt><dd className={`text-sm font-semibold tabular-nums ${ritmo.media > ritmo.limite ? 'text-amber-400' : 'text-slate-200'}`}>{brl(ritmo.media)}</dd></div>
            </dl>
            <p className="text-xs text-slate-500">O teto vale para o ano: um mês pode passar da média.{ritmo.faltam > 0 && ` ${ritmo.faltam === 1 ? 'No último mês' : `Nos ${ritmo.faltam} meses que faltam`}, você pode faturar até ${brl(ritmo.podePorMes)} por mês.`}</p>
            {uso.separado && uso.anoTodo > uso.usado && <p className="text-xs text-amber-400">Antes de abrir o MEI você também teve renda no CPF. Pergunte ao contador se ela conta no teto deste ano.</p>}
          </div>
        )}
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {meses.map((m, i) => (
            <li key={m.mes}>
              <button type="button" onClick={() => setMes(m.mes)} aria-pressed={m.mes === mes}
                className={`w-full text-left rounded-xl border px-3 py-2 cursor-pointer ${m.mes === mes ? 'border-slate-400 bg-slate-800' : 'border-slate-800 hover:bg-slate-800'}`}>
                <span className="flex items-center gap-1 text-xs text-slate-400">{MESES[i]}{config.conferidos.includes(`${ano}-${m.mes}`) && <Check size={12} role="img" aria-label="conferido" className="text-emerald-400" />}</span>
                <span className="block text-sm font-semibold text-slate-200 tabular-nums">{brl(m.total)}</span>
              </button>
            </li>
          ))}
        </ul>
        {!semMei && porOrigem(entradas, abre).CPF > 0 && <p className="text-xs text-slate-500">Recebido no CPF, fora desta soma: {brl(porOrigem(entradas, abre).CPF)}.</p>}
        {!semMei && <Portal href={PORTAIS.dasn}>Declarar no site oficial</Portal>}
      </Secao>

      <GuiasDas ano={ano} guias={guias} urgentes={urgentes} valorPadrao={config.dasValor} ativo={temDas} erro={dasPagos === null} onPagar={pagarDas} />
      <Lembretes abertura={temDas ? abertura : null} pagos={dasPagos ?? []} hoje={hoje} />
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
          linhas={agrupar(contadas.filter(t => t.date.startsWith(competencia))).flatMap(n => n.dias.map(d => ({ id: n.id + d.data, data: d.data, cliente: n.cliente, nota: n.titulo, valor: d.valor, comNota: n.comNota }))).sort((a, b) => a.data.localeCompare(b.data))}
          meses={meses} totalAno={totalAno} foraDoMei={semMei ? 0 : porOrigem(entradas, abre).CPF} teto={teto} />, document.body)}
    </div>
  );
};

export default DeclaracaoView;
