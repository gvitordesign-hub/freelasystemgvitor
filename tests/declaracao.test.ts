import { describe, expect, it } from 'vitest';
import { NAO_E_SERVICO, planilha, resumo, situacao, tetoDoAno } from '@/lib/declaracao';
import type { Task, Transaction } from '@/types';

const t = (value: number, date: string, extra: Partial<Transaction> = {}) =>
  ({ id: date, description: 'x', value, date, type: 'Entrada', status: 'Pago', category: 'Serviço', ...extra }) as Transaction;
const lista = [t(100, '2027-01-10'), t(200.1, '2027-04-05'), t(900, '2027-04-06', { category: NAO_E_SERVICO }),
  t(50, '2027-04-07', { status: 'Pendente' }), t(40, '2027-04-08', { type: 'Saída' }), t(10, '2026-12-01')];
const tarefas = [{ value: 500, date: '2027-04-02', status: 'Concluído' }, { value: 70, date: '2027-04-03', status: 'Pendente' }] as unknown as Task[];

describe('declaração', () => {
  it('soma só serviço pago e trabalho concluído do ano', () => {
    const r = resumo(lista, tarefas, 2027, null);
    expect([r.recebido, r.feito]).toEqual([300.1, 500]);
    expect(resumo(lista, tarefas, 2027, '2027-04').recebido).toBe(200.1);
  });

  it('calcula o teto proporcional e a situação', () => {
    expect(tetoDoAno(2027, null)).toBe(110000);
    expect(tetoDoAno(2027, '2027-01')).toBe(110000);
    expect(tetoDoAno(2027, '2027-07')).toBe(55000.02);
    expect(tetoDoAno(2028, '2027-07')).toBe(140000);
    expect([situacao(1, 100), situacao(80, 100), situacao(120, 100), situacao(121, 100)]).toEqual(['ok', 'atencao', 'ate20', 'acima']);
  });

  it('não deixa texto da planilha virar fórmula', () => {
    expect(planilha([t(5, '2027-01-01', { description: '=1+1' })])).toContain('"\'=1+1"');
  });
});
