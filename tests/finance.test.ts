import { describe, expect, it } from 'vitest';
import { buildFinanceIndex, clientFinancials, clientOpenItems } from '@/lib/finance';

const nota = (id: string, x: object = {}) => ({ id, title: id, clientId: 'c', status: 'Pendente', createdAt: `2026-0${id.slice(1)}-01T12:00:00Z`, ...x }) as any;
const demanda = (id: string, invoiceId: string | undefined, value: number, x: object = {}) => ({ id, title: id, clientId: 'c', invoiceId, value, status: 'Concluído', date: '2026-06-01', ...x }) as any;
const entrada = (id: string, value: number, x: object) => ({ id, description: id, type: 'Entrada', status: 'Pago', date: '2026-06-02', value, ...x }) as any;

describe('o que o cliente ainda deve', () => {
  const cliente = { id: 'c', name: 'C' } as any;
  const notas = [
    nota('n1', { status: 'Pago' }), nota('n2'), nota('n3', { customValue: 2390 }), nota('n4'),
    nota('n5'), nota('n6', { clientId: 'outro' }),
  ];
  const demandas = [
    demanda('a', 'n1', 800), demanda('b', 'n2', 450), demanda('d', 'n3', 2990), demanda('e', 'n5', 120),
    demanda('f', 'n6', 999, { clientId: 'outro' }), demanda('g', undefined, 40), demanda('h', 'n2', 50, { status: 'Pendente' }),
  ];
  const caixa = [
    entrada('1', 800, { taskId: 'a' }), entrada('2', 2100, { invoiceId: 'n3', abatement: true }), entrada('3', 120, { taskId: 'e' }),
    entrada('4', 40, { taskId: 'g', status: 'Pendente' }), entrada('5', 450, { taskId: 'b', status: 'Pendente' }),
  ];
  const idx = buildFinanceIndex(demandas, notas, caixa);
  const aberto = clientOpenItems(cliente, notas, caixa, idx);

  it('deixa de fora nota paga, vazia, já recebida e de outro cliente', () => {
    expect(aberto.notes.map(n => [n.invoice.id, n.summary.remaining])).toEqual([['n2', 500], ['n3', 290]]);
    expect(aberto.standalone.map(t => t.id)).toEqual(['4']);
  });

  it('o total é o mesmo do cartão do cliente', () => {
    expect(aberto.total).toBe(830);
    expect(aberto.total).toBe(clientFinancials(cliente, notas, caixa, idx).pending);
  });
});
