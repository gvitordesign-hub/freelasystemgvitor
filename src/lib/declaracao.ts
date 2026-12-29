// Serviços recebidos e concluídos por mês, e a comparação com o teto do MEI.
import type { Client, Invoice, Task, Transaction } from '@/types';
import { buildFinanceIndex, clientIdOfTx } from '@/lib/finance';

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

export type Origem = 'MEI' | 'CPF' | 'Falta marcar';

/** Antes da abertura só existe CPF. Depois, vale a marca da entrada. */
export const origem = (t: Transaction, abertura: string | null): Origem =>
  !abertura || t.date.slice(0, 7) < abertura || t.natureza === 'SERVICO_PF' ? 'CPF'
    : t.natureza === 'RECEITA_MEI' ? 'MEI' : 'Falta marcar';

export const porOrigem = (entradas: Transaction[], abertura: string | null) => {
  const r: Record<Origem, number> = { MEI: 0, CPF: 0, 'Falta marcar': 0 };
  entradas.forEach(t => { r[origem(t, abertura)] += centavos(t.value); });
  return { MEI: r.MEI / 100, CPF: r.CPF / 100, 'Falta marcar': r['Falta marcar'] / 100 };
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
      const nome = c ? [c.name, c.company].filter((v, i, l) => v && l.indexOf(v) === i).join(' · ') : 'Sem cliente';
      grupos.set(id, { id, nome, total: 0, pagamentos: [], notas: [] });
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

export const planilha = (transacoes: Transaction[], abertura: string | null) => {
  const celula = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return '\uFEFF' + [
    ['Data', 'Descrição', 'Categoria', 'Recebido por', 'Valor'],
    ...transacoes.map(t => [t.date.slice(0, 10).split('-').reverse().join('/'), t.description, t.category ?? '', origem(t, abertura), Number(t.value).toFixed(2).replace('.', ',')])
  ].map(l => l.map(celula).join(';')).join('\r\n');
};
