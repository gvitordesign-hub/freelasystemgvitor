// Serviços recebidos e concluídos por mês, e a comparação com o teto do MEI.
import type { Client, Invoice, Task, Transaction } from '@/types';
import { formatarDocumento } from '@/lib/documento';
import { buildFinanceIndex, clientIdOfTx, invoiceIdOfTx, isStandaloneForecast, pendingNoteRows } from '@/lib/finance';

/** Categoria que tira uma entrada da soma (ajuda da família, reembolso...). */
export const NAO_E_SERVICO = 'Pessoal (não é serviço)';

/** Teto anual e valor por mês de atividade no ano de abertura. 2028 depende do orçamento (LC 238/2026). */
export const TETOS: Record<number, { anual: number; porMes: number }> = {
  2026: { anual: 81000, porMes: 6750 },
  2027: { anual: 110000, porMes: 9166.67 },
  2028: { anual: 140000, porMes: 11666.67 }
};

/** `abertura` no formato AAAA-MM, ou null se o MEI ainda não foi aberto. */
export const tetoDoAno = (ano: number, abertura: string | null): number | null => {
  const t = TETOS[ano];
  if (!t) return null;
  if (!abertura || Number(abertura.slice(0, 4)) !== ano) return t.anual;
  const mes = Number(abertura.slice(5, 7));
  return mes === 1 ? t.anual : Math.round(t.porMes * (13 - mes) * 100) / 100;
};

export const situacao = (valor: number, teto: number) =>
  valor > teto * 1.2 ? 'acima' as const : valor > teto ? 'ate20' as const : valor >= teto * 0.8 ? 'atencao' as const : 'ok' as const;

const centavos = (v: number) => Math.round((Number(v) || 0) * 100);
/** Serviços pagos no ano inteiro: o que veio pelo CPF antes de abrir o MEI também pode contar no teto. */
export const entradasDoAno = (transacoes: Transaction[], ano: number) =>
  transacoes
    .filter(t => t.type === 'Entrada' && t.status === 'Pago' && t.category !== NAO_E_SERVICO && t.date.startsWith(`${ano}-`))
    .sort((a, b) => a.date.localeCompare(b.date));

export type Origem = 'MEI' | 'CPF';

/** Antes da abertura só existe CPF. Depois, tudo é do MEI, menos o que a pessoa tirar. */
export const origem = (t: Transaction, abertura: string | null): Origem =>
  !abertura || t.date.slice(0, 7) < abertura || t.natureza === 'SERVICO_PF' ? 'CPF' : 'MEI';

export const porOrigem = (entradas: Transaction[], abertura: string | null) => {
  const r: Record<Origem, number> = { MEI: 0, CPF: 0 };
  entradas.forEach(t => { r[origem(t, abertura)] += centavos(t.value); });
  return { MEI: r.MEI / 100, CPF: r.CPF / 100 };
};

export interface PagamentoDoCliente { tx: Transaction; servico: string }
export interface NotaDoCliente { id: string; titulo: string; servicos: Task[] }
export interface GrupoDoCliente { id: string; nome: string; total: number; pagamentos: PagamentoDoCliente[]; notas: NotaDoCliente[] }

/**
 * Dinheiro recebido, separado por cliente. O total é sempre a soma das entradas do caixa.
 * Pagamento feito na nota inteira (abatimento, por exemplo) não diz qual serviço pagou: por isso
 * os serviços concluídos da nota vão à parte, só como detalhe, sem entrar na soma.
 */
export const porCliente = (entradas: Transaction[], transacoes: Transaction[], tasks: Task[], invoices: Invoice[], clients: Client[]): GrupoDoCliente[] => {
  const idx = buildFinanceIndex(tasks, invoices, transacoes);
  const clientes = new Map(clients.map(c => [c.id, c]));
  const comPagamentoProprio = new Set(transacoes.filter(t => t.type === 'Entrada' && t.status === 'Pago' && t.taskId).map(t => t.taskId));
  const grupos = new Map<string, GrupoDoCliente>();
  entradas.forEach(tx => {
    const c = clientes.get(clientIdOfTx(tx, idx) ?? '');
    const id = c?.id ?? '';
    if (!grupos.has(id)) {
      grupos.set(id, { id, nome: nomeDoCliente(c), total: 0, pagamentos: [], notas: [] });
    }
    const g = grupos.get(id)!;
    const task = tx.taskId ? idx.taskById.get(tx.taskId) : undefined;
    const nota = !task && tx.invoiceId ? idx.invoiceById.get(tx.invoiceId) : undefined;
    const servico = task ? task.title
      : nota ? `${tx.abatement ? 'Pagamento parcial da nota' : 'Pagamento da nota'} ${nota.title}`
        : tx.description.replace(/^(Previsto|Serviço): /, '');
    g.total += centavos(tx.value);
    g.pagamentos.push({ tx, servico: servico.trim() });
    if (nota && !g.notas.some(n => n.id === nota.id)) {
      const servicos = (idx.tasksByInvoice.get(nota.id) ?? [])
        .filter(t => t.status === 'Concluído' && !comPagamentoProprio.has(t.id))
        .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
      if (servicos.length) g.notas.push({ id: nota.id, titulo: nota.title, servicos });
    }
  });
  return [...grupos.values()]
    .map(g => ({ ...g, total: g.total / 100 }))
    .sort((a, b) => Number(!a.id) - Number(!b.id) || a.nome.localeCompare(b.nome, 'pt-BR'));
};

/**
 * A nota do cliente inteira gera uma nota fiscal só. Por isso a marca feita em um recebimento vale
 * para todos os da mesma nota, inclusive pagamentos que entrarem depois.
 */
export const marcasPorNota = (transacoes: Transaction[], tasks: Task[]): Transaction[] => {
  const tarefas = new Map(tasks.map(t => [t.id, t]));
  const nota = (t: Transaction) => t.type === 'Entrada' ? invoiceIdOfTx(t, tarefas) : undefined;
  const fiscais = new Set<string>();
  const cpf = new Set<string>();
  transacoes.forEach(t => {
    const id = nota(t);
    if (id && t.com_nf) fiscais.add(id);
    if (id && t.natureza === 'SERVICO_PF') cpf.add(id);
  });
  if (!fiscais.size && !cpf.size) return transacoes;
  return transacoes.map(t => {
    const id = nota(t);
    if (!id || !(fiscais.has(id) || cpf.has(id))) return t;
    return cpf.has(id) ? { ...t, natureza: 'SERVICO_PF' as const, com_nf: false } : { ...t, com_nf: true };
  });
};

export interface NotaRecebida {
  id: string;
  titulo: string;
  cliente: string;
  valor: number;
  /** o que entrou em cada dia, para achar no extrato */
  dias: { data: string; valor: number }[];
  comNota: boolean;
  cpf: boolean;
  /** todos os recebimentos da nota, de qualquer mês: a marca vale para todos */
  ids: string[];
}

/** Recebimentos agrupados pela nota do cliente. Entrada sem nota fica em uma linha própria. */
export const porNota = (entradas: Transaction[], transacoes: Transaction[], tasks: Task[], invoices: Invoice[], clients: Client[], abertura: string | null): NotaRecebida[] => {
  const idx = buildFinanceIndex(tasks, invoices, transacoes);
  const clientes = new Map(clients.map(c => [c.id, c]));
  const notas = new Map<string, NotaRecebida>();
  entradas.forEach(t => {
    const nota = idx.invoiceById.get(invoiceIdOfTx(t, idx.taskById) ?? '');
    const id = nota?.id ?? t.id;
    if (!notas.has(id)) notas.set(id, {
      id, valor: 0, dias: [], comNota: !!t.com_nf, cpf: origem(t, abertura) === 'CPF',
      titulo: (nota?.title ?? t.description.replace(/^(Previsto|Serviço): /, '')).trim(),
      cliente: nomeDoCliente(clientes.get(clientIdOfTx(t, idx) ?? '')),
      ids: nota ? (idx.entradasByInvoice.get(nota.id) ?? []).filter(x => x.status === 'Pago').map(x => x.id) : [t.id]
    });
    const n = notas.get(id)!;
    const dia = n.dias.find(d => d.data === t.date);
    if (dia) dia.valor = (centavos(dia.valor) + centavos(t.value)) / 100;
    else n.dias.push({ data: t.date, valor: Number(t.value) || 0 });
    n.valor = (centavos(n.valor) + centavos(t.value)) / 100;
  });
  return [...notas.values()];
};

export const resumo = (transacoes: Transaction[], tasks: Task[], ano: number) => {
  const recebido = Array<number>(12).fill(0);
  const feito = Array<number>(12).fill(0);
  entradasDoAno(transacoes, ano).forEach(t => { recebido[Number(t.date.slice(5, 7)) - 1] += centavos(t.value); });
  tasks.filter(t => t.status === 'Concluído' && t.date?.startsWith(`${ano}-`))
    .forEach(t => { feito[Number(t.date!.slice(5, 7)) - 1] += centavos(t.value); });
  const soma = (l: number[]) => l.reduce((s, x) => s + x, 0) / 100;
  return {
    meses: recebido.map((r, i) => ({ mes: `${String(i + 1).padStart(2, '0')}/${ano}`, recebido: r / 100, feito: feito[i] / 100 })),
    recebido: soma(recebido),
    feito: soma(feito)
  };
};

/**
 * Quanto do teto foi usado. No ano em que o MEI abre no meio, separa o que veio a partir da abertura
 * do ano todo: a renda anterior no CPF pode contar, mas isso depende de confirmação do contador.
 * Por isso, excesso causado só por ela vira 'confirmar', e não um alerta de saída do MEI.
 */
export const usoDoTeto = (r: ReturnType<typeof resumo>, teto: number, abertura: string | null) => {
  const anoTodo = Math.max(r.recebido, r.feito);
  const [ano, mes] = (abertura ?? '').split('-');
  if (!mes || mes === '01' || !r.meses[0].mes.endsWith(`/${ano}`)) return { usado: anoTodo, anoTodo, separado: false, situacao: situacao(anoTodo, teto) };
  const depois = r.meses.filter(m => m.mes.slice(0, 2) >= mes);
  const soma = (k: 'recebido' | 'feito') => depois.reduce((s, m) => s + centavos(m[k]), 0) / 100;
  const usado = Math.max(soma('recebido'), soma('feito'));
  return { usado, anoTodo, separado: true, situacao: usado <= teto && anoTodo > teto ? 'confirmar' as const : situacao(usado, teto) };
};

/** Média por mês comparada com o limite médio. O teto é anual: um mês acima da média não é problema sozinho. */
export const ritmoDoTeto = (ano: number, abertura: string | null, usado: number, teto: number, hoje: string) => {
  const inicio = abertura?.startsWith(`${ano}-`) ? Number(abertura.slice(5, 7)) : 1;
  const total = 13 - inicio;
  const anoHoje = Number(hoje.slice(0, 4));
  const passados = ano < anoHoje ? total : ano > anoHoje ? 0 : Math.min(total, Math.max(0, Number(hoje.slice(5, 7)) - inicio + 1));
  const faltam = total - passados;
  return { limite: teto / total, media: passados ? usado / passados : 0, faltam, podePorMes: faltam ? Math.max(0, teto - usado) / faltam : 0 };
};

export interface FiltroRelatorio {
  ano: number;
  /** '01' a '12', ou vazio para o ano inteiro */
  mes?: string;
  /** id do cliente, 'sem' para entradas sem cliente, ou vazio para todos */
  cliente?: string;
  /** 'PJ', 'PF', 'nao' (não informado), ou vazio para todos */
  tipo?: string;
}
export interface LinhaDeCliente { id: string; nome: string; tipo: string; documento: string; pagamentos: number; recebido: number; aberto: number }
export interface ServicoPrestado { id: string; data: string; cliente: string; servico: string; valor: number; situacao: string }
export interface RelatorioDeVendas {
  /** todos os serviços concluídos, pela data em que foram feitos, pagos ou não */
  servicos: { mes: string; total: number; lista: ServicoPrestado[] }[];
  prestado: number;
  quantidade: number;
  entradas: Transaction[];
  abertas: Transaction[];
  meses: { mes: string; PJ: number; PF: number; nao: number; total: number }[];
  clientes: LinhaDeCliente[];
  recebido: { PJ: number; PF: number; nao: number; total: number };
  aberto: number;
}

const nomeDoCliente = (c?: Client) => c ? [c.name, c.company].filter((v, i, l) => v && l.indexOf(v) === i).join(' · ') : 'Sem cliente';

/**
 * Vendas do ano: o que foi recebido (pela data do pagamento) e o que foi feito no ano e ainda falta receber.
 * As linhas em aberto são as mesmas do Fluxo; trabalho não concluído fica de fora, porque ainda não é venda.
 */
export const relatorioDeVendas = (f: FiltroRelatorio, transacoes: Transaction[], tasks: Task[], invoices: Invoice[], clients: Client[]): RelatorioDeVendas => {
  const idx = buildFinanceIndex(tasks, invoices, transacoes);
  const clientes = new Map(clients.map(c => [c.id, c]));
  const dono = (t: Transaction) => clientes.get(clientIdOfTx(t, idx) ?? '');
  const chave = (c?: Client): 'PJ' | 'PF' | 'nao' => c?.tipo ?? 'nao';
  const prefixo = f.mes ? `${f.ano}-${f.mes}` : `${f.ano}-`;
  const passa = (t: Transaction) => {
    if (!t.date.startsWith(prefixo)) return false;
    const c = dono(t);
    return (!f.cliente || (f.cliente === 'sem' ? !c : c?.id === f.cliente)) && (!f.tipo || chave(c) === f.tipo);
  };
  const entradas = entradasDoAno(transacoes, f.ano).filter(passa);
  const abertas = [...pendingNoteRows(invoices, idx), ...transacoes.filter(t => isStandaloneForecast(t, idx) && t.category !== NAO_E_SERVICO)]
    .filter(t => { const task = t.taskId ? idx.taskById.get(t.taskId) : undefined; return !task || task.status === 'Concluído'; })
    .filter(passa)
    .sort((a, b) => a.date.localeCompare(b.date));

  // Parte de cada demanda que falta receber, com a mesma conta usada no Fluxo
  const falta = new Map<string, number>();
  [...pendingNoteRows(invoices, idx), ...transacoes.filter(t => isStandaloneForecast(t, idx))]
    .forEach(t => { if (t.taskId) falta.set(t.taskId, (falta.get(t.taskId) ?? 0) + centavos(t.value)); });
  const pagas = transacoes.filter(t => t.type === 'Entrada' && t.status === 'Pago');
  const demandasPagas = new Set(pagas.map(t => t.taskId).filter(Boolean));
  const notasPagas = new Set(pagas.map(t => t.invoiceId).filter(Boolean));
  const situacaoDa = (t: Task) => {
    const valor = centavos(t.value);
    const resta = falta.get(t.id) ?? 0;
    if (!valor) return 'Sem valor';
    if (resta) return resta < valor ? 'Recebido em parte' : 'A receber';
    return demandasPagas.has(t.id) || (t.invoiceId && notasPagas.has(t.invoiceId)) ? 'Recebido' : 'Sem pagamento lançado';
  };
  const donoDaDemanda = (t: Task) => clientes.get(t.clientId || (t.invoiceId && idx.invoiceById.get(t.invoiceId)?.clientId) || '');
  const feitos = tasks
    .filter(t => {
      if (t.status !== 'Concluído' || !t.date?.startsWith(prefixo)) return false;
      const c = donoDaDemanda(t);
      return (!f.cliente || (f.cliente === 'sem' ? !c : c?.id === f.cliente)) && (!f.tipo || chave(c) === f.tipo);
    })
    .sort((a, b) => a.date.localeCompare(b.date));
  const somaDe = (l: Task[]) => l.reduce((s, t) => s + centavos(t.value), 0) / 100;
  const servicos = [...new Set(feitos.map(t => t.date.slice(5, 7)))].map(m => {
    const doMes = feitos.filter(t => t.date.slice(5, 7) === m);
    return {
      mes: `${m}/${f.ano}`,
      total: somaDe(doMes),
      lista: doMes.map(t => ({ id: t.id, data: t.date, cliente: nomeDoCliente(donoDaDemanda(t)), servico: t.title.trim(), valor: Number(t.value) || 0, situacao: situacaoDa(t) }))
    };
  });

  const zero = () => ({ PJ: 0, PF: 0, nao: 0, total: 0 });
  const porMes = new Map<string, ReturnType<typeof zero>>();
  (f.mes ? [f.mes] : Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'))).forEach(m => porMes.set(m, zero()));
  const linhas = new Map<string, LinhaDeCliente>();
  const linha = (t: Transaction) => {
    const c = dono(t);
    const id = c?.id ?? '';
    if (!linhas.has(id)) linhas.set(id, { id, nome: nomeDoCliente(c), tipo: c?.tipo === 'PJ' ? 'Empresa' : c?.tipo === 'PF' ? 'Pessoa física' : '', documento: formatarDocumento(c?.documento), pagamentos: 0, recebido: 0, aberto: 0 });
    return linhas.get(id)!;
  };
  const recebido = zero();
  let aberto = 0;
  entradas.forEach(t => {
    const v = centavos(t.value);
    const k = chave(dono(t));
    const m = porMes.get(t.date.slice(5, 7))!;
    m[k] += v; m.total += v; recebido[k] += v; recebido.total += v;
    const l = linha(t);
    l.recebido += v; l.pagamentos += 1;
  });
  abertas.forEach(t => { const v = centavos(t.value); aberto += v; linha(t).aberto += v; });
  const reais = (o: ReturnType<typeof zero>) => ({ PJ: o.PJ / 100, PF: o.PF / 100, nao: o.nao / 100, total: o.total / 100 });
  return {
    servicos,
    prestado: somaDe(feitos),
    quantidade: feitos.length,
    entradas,
    abertas,
    meses: [...porMes].map(([m, v]) => ({ mes: `${m}/${f.ano}`, ...reais(v) })),
    clientes: [...linhas.values()].map(l => ({ ...l, recebido: l.recebido / 100, aberto: l.aberto / 100 }))
      .sort((a, b) => Number(!a.id) - Number(!b.id) || a.nome.localeCompare(b.nome, 'pt-BR')),
    recebido: reais(recebido),
    aberto: aberto / 100
  };
};

export const planilha = (grupos: GrupoDoCliente[], clients: Client[], abertura: string | null) => {
  const celula = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  const clientes = new Map(clients.map(c => [c.id, c]));
  const linhas = grupos.flatMap(g => g.pagamentos.map(p => ({ g, ...p }))).sort((a, b) => a.tx.date.localeCompare(b.tx.date));
  return '\uFEFF' + [
    ['Data', 'Cliente', 'Quem contrata', 'CPF/CNPJ', 'Serviço', 'Categoria', 'Recebido por', 'Valor'],
    ...linhas.map(({ g, tx, servico }) => {
      const c = clientes.get(g.id);
      return [tx.date.slice(0, 10).split('-').reverse().join('/'), g.nome, c?.tipo === 'PJ' ? 'Empresa' : c?.tipo === 'PF' ? 'Pessoa física' : '',
        formatarDocumento(c?.documento), servico, tx.category ?? '', origem(tx, abertura), Number(tx.value).toFixed(2).replace('.', ',')];
    })
  ].map(l => l.map(celula).join(';')).join('\r\n');
};
