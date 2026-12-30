// =================================================================
// Fonte única de verdade para os números financeiros.
//
// Regras:
// * Valor da nota  = valor personalizado ?? soma das demandas da nota.
// * Recebido       = soma das ENTRADAS PAGAS ligadas à nota (pela nota ou
//                    por uma demanda da nota) — inclui abatimentos.
// * Restante       = valor da nota - recebido (nunca negativo).
// * A receber      = restante das notas pendentes
//                    + entradas pendentes que NÃO pertencem a nota
//                      (demanda avulsa ou lançamento manual).
//   Entradas pendentes de demandas dentro de nota são ignoradas: quem
//   cobra é a nota (evita somar o valor cheio das demandas quando a
//   nota tem valor personalizado).
// * Cliente de um lançamento = cliente da demanda ?? da nota ?? o
//   cliente escolhido no lançamento manual. Nunca por texto/descrição.
// =================================================================
import { Client, Invoice, Task, Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';

const round2 = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown) => Number(v) || 0;

export interface InvoiceSummary {
  total: number;
  received: number;
  remaining: number;
  /** parte do recebido que veio de abatimentos */
  abated: number;
}

export interface FinanceIndex {
  taskById: Map<string, Task>;
  invoiceById: Map<string, Invoice>;
  tasksByInvoice: Map<string, Task[]>;
  /** lançamentos de entrada agrupados pela nota a que pertencem */
  entradasByInvoice: Map<string, Transaction[]>;
}

/** Nota à qual o lançamento pertence (direto ou via demanda). */
export const invoiceIdOfTx = (tx: Transaction, taskById: Map<string, Task>): string | undefined =>
  tx.invoiceId || (tx.taskId ? taskById.get(tx.taskId)?.invoiceId : undefined) || undefined;

export const buildFinanceIndex = (tasks: Task[], invoices: Invoice[], transactions: Transaction[]): FinanceIndex => {
  const taskById = new Map(tasks.map(t => [t.id, t]));
  const invoiceById = new Map(invoices.map(i => [i.id, i]));
  const tasksByInvoice = new Map<string, Task[]>();
  tasks.forEach(t => {
    if (!t.invoiceId) return;
    const list = tasksByInvoice.get(t.invoiceId) || [];
    list.push(t);
    tasksByInvoice.set(t.invoiceId, list);
  });
  const entradasByInvoice = new Map<string, Transaction[]>();
  transactions.forEach(tx => {
    if (tx.type !== 'Entrada') return;
    const invId = invoiceIdOfTx(tx, taskById);
    if (!invId) return;
    const list = entradasByInvoice.get(invId) || [];
    list.push(tx);
    entradasByInvoice.set(invId, list);
  });
  return { taskById, invoiceById, tasksByInvoice, entradasByInvoice };
};

export const invoiceSummary = (inv: Invoice, idx: FinanceIndex): InvoiceSummary => {
  const invTasks = idx.tasksByInvoice.get(inv.id) || [];
  const calc = invTasks.reduce((s, t) => s + num(t.value), 0);
  const total = inv.customValue !== undefined && inv.customValue !== null ? num(inv.customValue) : calc;
  const paid = (idx.entradasByInvoice.get(inv.id) || []).filter(t => t.status === 'Pago');
  const received = round2(paid.reduce((s, t) => s + num(t.value), 0));
  const abated = round2(paid.filter(t => t.abatement).reduce((s, t) => s + num(t.value), 0));
  return { total: round2(total), received, remaining: round2(Math.max(total - received, 0)), abated };
};

/** Cliente dono do lançamento (demanda → nota → escolhido no lançamento). */
export const clientIdOfTx = (tx: Transaction, idx: FinanceIndex): string | undefined => {
  const task = tx.taskId ? idx.taskById.get(tx.taskId) : undefined;
  if (task?.clientId) return task.clientId;
  const inv = tx.invoiceId ? idx.invoiceById.get(tx.invoiceId) : undefined;
  if (inv?.clientId) return inv.clientId;
  return tx.clientId || undefined;
};

/** Entrada pendente que é previsão real (não pertence a nota — a nota já é a cobrança). */
export const isStandaloneForecast = (tx: Transaction, idx: FinanceIndex) =>
  tx.type === 'Entrada' && tx.status === 'Pendente' && !invoiceIdOfTx(tx, idx.taskById);

export interface ClientFinancials {
  paid: number;          // dinheiro que entrou no caixa
  pending: number;       // ainda a receber
  pendingInvoices: number; // notas com saldo a receber
  oldestOpenInvoice?: Invoice;
}

export const clientFinancials = (
  client: Client,
  invoices: Invoice[],
  transactions: Transaction[],
  idx: FinanceIndex
): ClientFinancials => {
  let paid = 0;
  let pending = 0;
  transactions.forEach(tx => {
    if (tx.type !== 'Entrada' || clientIdOfTx(tx, idx) !== client.id) return;
    if (tx.status === 'Pago') paid += num(tx.value);
    else if (isStandaloneForecast(tx, idx)) pending += num(tx.value);
  });
  let pendingInvoices = 0;
  let oldestOpenInvoice: Invoice | undefined;
  invoices.forEach(inv => {
    if (inv.clientId !== client.id || inv.status !== 'Pendente') return;
    const s = invoiceSummary(inv, idx);
    if (s.remaining <= 0.009) return;
    pending += s.remaining;
    pendingInvoices++;
    if (!oldestOpenInvoice || inv.createdAt < oldestOpenInvoice.createdAt) oldestOpenInvoice = inv;
  });
  return { paid: round2(paid), pending: round2(pending), pendingInvoices, oldestOpenInvoice };
};

export interface OpenItems {
  notes: { invoice: Invoice; tasks: Task[]; summary: InvoiceSummary }[];
  standalone: Transaction[];
  total: number;
}

/** O que o cliente ainda deve: notas com saldo e pendentes avulsos. O total é igual ao `pending` de clientFinancials. */
export const clientOpenItems = (client: Client, invoices: Invoice[], transactions: Transaction[], idx: FinanceIndex): OpenItems => {
  const notes = invoices
    .filter(i => i.clientId === client.id && i.status === 'Pendente')
    .map(invoice => ({
      invoice,
      tasks: [...(idx.tasksByInvoice.get(invoice.id) || [])].sort((a, b) => (a.date || '').localeCompare(b.date || '')),
      summary: invoiceSummary(invoice, idx)
    }))
    .filter(n => n.summary.remaining > 0.009)
    .sort((a, b) => a.invoice.createdAt.localeCompare(b.invoice.createdAt));
  const standalone = transactions.filter(tx => isStandaloneForecast(tx, idx) && clientIdOfTx(tx, idx) === client.id && num(tx.value) > 0);
  const total = notes.reduce((s, n) => s + n.summary.remaining, 0) + standalone.reduce((s, tx) => s + num(tx.value), 0);
  return { notes, standalone, total: round2(total) };
};

export interface Receivables {
  total: number;
  fromInvoices: number;
  standalone: number;
  openInvoices: number;
}

/** 'YYYY-MM' no fuso local (datas puras YYYY-MM-DD são usadas como estão). */
export const monthKey = (value?: string | null): string | null => {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 7);
  const d = new Date(value);
  if (isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export const isNoteRow = (tx: Transaction) => tx.id.startsWith('note:');

/**
 * Trabalhos ainda não recebidos das notas pendentes, como linhas calculadas (não vão para o banco).
 * O que já foi pago abate a própria demanda; abatimentos abatem das mais antigas.
 * A soma das linhas de cada nota é sempre o restante dela.
 */
export const pendingNoteRows = (invoices: Invoice[], idx: FinanceIndex): Transaction[] =>
  invoices.flatMap(inv => {
    if (inv.status !== 'Pendente') return [];
    const { remaining } = invoiceSummary(inv, idx);
    if (remaining <= 0.009) return [];

    const tasks = [...(idx.tasksByInvoice.get(inv.id) || [])].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const paid = (idx.entradasByInvoice.get(inv.id) || []).filter(t => t.status === 'Pago');
    const open = tasks.map(t => {
      const own = paid.filter(p => p.taskId === t.id).reduce((s, p) => s + num(p.value), 0);
      return { task: t, value: round2(Math.max(num(t.value) - own, 0)) };
    });
    const openSum = open.reduce((s, o) => s + o.value, 0);
    let covered = round2(Math.max(openSum - remaining, 0));

    const row = (key: string, description: string, value: number, date: string, extra: Partial<Transaction>): Transaction => ({
      id: `note:${key}`, description, value, date, type: 'Entrada', status: 'Pendente',
      category: 'Serviço', invoiceId: inv.id, ...extra
    });
    const createdOn = getLocalDateString(new Date(inv.createdAt));
    const rows: Transaction[] = [];
    open.forEach(({ task, value }) => {
      const used = Math.min(covered, value);
      covered = round2(covered - used);
      const rest = round2(value - used);
      if (rest > 0) rows.push(row(task.id, `Serviço: ${task.title}`, rest, task.date || createdOn, { taskId: task.id, category: task.category || 'Serviço' }));
    });
    // valor personalizado maior que a soma das demandas (ou nota sem demandas)
    const surplus = round2(remaining - openSum);
    if (surplus > 0.009) rows.push(row(inv.id, `Nota: ${inv.title}`, surplus, tasks[tasks.length - 1]?.date || createdOn, {}));
    return rows;
  });

/** A receber agrupado por mês: mesmas linhas que aparecem na lista do fluxo. */
export const receivablesByMonth = (invoices: Invoice[], transactions: Transaction[], idx: FinanceIndex): Map<string, number> => {
  const out = new Map<string, number>();
  const add = (k: string | null, v: number) => { if (!k || v <= 0) return; out.set(k, round2((out.get(k) || 0) + v)); };
  pendingNoteRows(invoices, idx).forEach(r => add(monthKey(r.date), r.value));
  transactions.forEach(tx => { if (isStandaloneForecast(tx, idx)) add(monthKey(tx.date), num(tx.value)); });
  return out;
};

/** Tudo o que ainda falta receber, de qualquer mês. */
export const receivables = (invoices: Invoice[], transactions: Transaction[], idx: FinanceIndex): Receivables => {
  let fromInvoices = 0;
  let openInvoices = 0;
  invoices.forEach(inv => {
    if (inv.status !== 'Pendente') return;
    const r = invoiceSummary(inv, idx).remaining;
    if (r > 0.009) { fromInvoices += r; openInvoices++; }
  });
  const standalone = transactions
    .filter(tx => isStandaloneForecast(tx, idx))
    .reduce((s, tx) => s + num(tx.value), 0);
  return { total: round2(fromInvoices + standalone), fromInvoices: round2(fromInvoices), standalone: round2(standalone), openInvoices };
};
