import { describe, expect, it } from 'vitest';
import { entradasDoAno, NAO_E_SERVICO, planilha, porCliente, porOrigem, resumo, situacao, tetoDoAno } from '@/lib/declaracao';
import type { Client, Invoice, Task, Transaction } from '@/types';

const t = (value: number, date: string, extra: Partial<Transaction> = {}) =>
  ({ id: date, description: 'x', value, date, type: 'Entrada', status: 'Pago', category: 'Serviço', ...extra }) as Transaction;
const lista = [t(100, '2027-01-10'), t(200.1, '2027-04-05'), t(900, '2027-04-06', { category: NAO_E_SERVICO }),
  t(50, '2027-04-07', { status: 'Pendente' }), t(40, '2027-04-08', { type: 'Saída' }), t(10, '2026-12-01')];
const tarefas = [{ value: 500, date: '2027-04-02', status: 'Concluído' }, { value: 70, date: '2027-04-03', status: 'Pendente' }] as unknown as Task[];

describe('declaração', () => {
  it('soma só serviço pago e trabalho concluído do ano', () => {
    const r = resumo(lista, tarefas, 2027);
    expect([r.recebido, r.feito]).toEqual([300.1, 500]);
  });

  it('separa MEI e CPF e mantém no teto o que veio antes de abrir', () => {
    const e = entradasDoAno([t(100, '2027-01-10', { natureza: 'RECEITA_MEI' }), t(200, '2027-05-05', { natureza: 'RECEITA_MEI' }),
      t(30, '2027-05-06', { natureza: 'SERVICO_PF' }), t(7, '2027-05-07')], 2027);
    expect(porOrigem(e, '2027-04')).toEqual({ MEI: 200, CPF: 130, 'Falta marcar': 7 });
    expect(porOrigem(e, null)).toEqual({ MEI: 0, CPF: 337, 'Falta marcar': 0 });
    expect(resumo(e, [], 2027).recebido).toBe(337);
  });

  it('calcula o teto proporcional e a situação', () => {
    expect(tetoDoAno(2027, null)).toBe(110000);
    expect(tetoDoAno(2027, '2027-01')).toBe(110000);
    expect(tetoDoAno(2027, '2027-07')).toBe(55000.02);
    expect(tetoDoAno(2028, '2027-07')).toBe(140000);
    expect([situacao(1, 100), situacao(80, 100), situacao(120, 100), situacao(121, 100)]).toEqual(['ok', 'atencao', 'ate20', 'acima']);
  });

  it('separa o recebido por cliente e detalha a nota sem somar duas vezes', () => {
    const clientes = [{ id: 'c1', name: 'Zeca', company: '' }, { id: 'c2', name: 'Ana', company: 'Ana' }] as Client[];
    const notas = [{ id: 'n1', clientId: 'c1', title: 'Axé' }] as Invoice[];
    const servicos = [{ id: 's1', title: 'Vídeo', clientId: 'c2', value: 100, status: 'Concluído', date: '2027-01-01' },
      { id: 's2', title: 'Painel', invoiceId: 'n1', value: 400, status: 'Concluído', date: '2027-01-03' },
      { id: 's3', title: 'Pago à parte', invoiceId: 'n1', value: 60, status: 'Concluído', date: '2027-01-02' },
      { id: 's4', title: 'Não feito', invoiceId: 'n1', value: 90, status: 'Pendente', date: '2027-01-04' }] as Task[];
    const todas = [t(100, '2027-01-10', { taskId: 's1' }), t(150, '2027-02-10', { invoiceId: 'n1', abatement: true }),
      t(50.1, '2027-03-10', { invoiceId: 'n1', abatement: true }), t(60, '2027-03-11', { taskId: 's3', invoiceId: 'n1' }), t(9, '2027-03-12')];
    const g = porCliente(entradasDoAno(todas, 2027), todas, servicos, notas, clientes);
    expect(g.map(x => [x.nome, x.total])).toEqual([['Ana', 100], ['Zeca', 260.1], ['Sem cliente', 9]]);
    expect(g[1].pagamentos.map(p => p.servico)).toEqual(['Pagamento parcial da nota Axé', 'Pagamento parcial da nota Axé', 'Pago à parte']);
    expect(g[1].notas.map(n => n.servicos.map(s => s.title))).toEqual([['Painel']]);
  });

  it('não deixa texto da planilha virar fórmula', () => {
    expect(planilha([t(5, '2027-01-01', { description: '=1+1' })], null)).toContain('"\'=1+1"');
  });
});
