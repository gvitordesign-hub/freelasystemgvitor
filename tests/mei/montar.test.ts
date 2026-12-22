import { describe, expect, it } from 'vitest';
import { alvoDoItem, itensDaNota, itensSemNota, montarOrigens, pendenciasDeDocumento, resumoDoAno } from '@/lib/mei/montar';
import { cnpjValido, cpfValido } from '@/lib/mei/documento';
import { CONFIG_PADRAO, type NotaFiscal } from '@/lib/mei/tipos';
import type { Client, Invoice, Task, Transaction } from '@/types';

const cliente = (id: string, tipo: 'PF' | 'PJ' | null) => ({ id, name: id, company: '', tipo }) as Client;
const demanda = (id: string, value: number, extra: Partial<Task> = {}) =>
  ({ id, title: id, value, date: '2027-01-10', status: 'Concluído', category: '', day: '', position: 0, ...extra }) as Task;
const lanc = (id: string, value: number, extra: Partial<Transaction>) =>
  ({ id, description: id, value, type: 'Entrada', status: 'Pago', date: '2027-01-15', category: '', ...extra }) as Transaction;
const nota = (valor: number, itens: NotaFiscal['itens'], extra: Partial<NotaFiscal> = {}) =>
  ({ id: 'nf', numero: '1', chave: null, dataEmissao: '2027-01-20', valor, tomadorTipo: 'PJ', consolidada: false,
    descricao: '', cnae: null, pdfPath: null, canceladaEm: null, itens, ...extra }) as NotaFiscal;

const dados = {
  clients: [cliente('pj', 'PJ'), cliente('pf', 'PF')],
  invoices: [{ id: 'n1', clientId: 'pj', title: 'Festa', createdAt: '2027-01-01', status: 'Pendente' } as Invoice],
  tasks: [demanda('a', 300, { invoiceId: 'n1', clientId: 'pj' }), demanda('b', 200, { invoiceId: 'n1', clientId: 'pj' }),
    demanda('c', 100, { clientId: 'pf' })],
  transactions: [
    lanc('abatimento', 150, { invoiceId: 'n1' }),
    lanc('avulsa', 50, { natureza: 'RECEITA_MEI' }),
    lanc('cpf', 70, { natureza: 'SERVICO_PF' }),
    lanc('ajuda', 900, { natureza: 'APORTE_FAMILIA_REEMBOLSO' }),
    lanc('software', 40, { type: 'Saída', natureza: 'DESPESA_OPERACIONAL' }),
    lanc('retirada', 500, { type: 'Saída', natureza: 'RETIRADA_PJ_PF' })
  ]
};

describe('montar', () => {
  it('fatura o trabalho feito e deixa fora ajuda e retirada', () => {
    const r = resumoDoAno(dados, [], CONFIG_PADRAO, 2027);
    expect(r.faturado).toBe(720);
    expect(r.recebido).toBe(270);
    expect(r.sobra).toBe(230);
    expect(r.retiradas).toBe(500);
    expect(r.servicoPf).toBe(70);
    expect(r.irpf.lucro).toBe(610);
  });

  it('nota fiscal não soma duas vezes e sai das pendências', () => {
    const nfs = [nota(500, [{ invoiceId: 'n1', valor: 500 }])];
    expect(resumoDoAno(dados, nfs, CONFIG_PADRAO, 2027).faturado).toBe(720);
    expect(pendenciasDeDocumento(dados, nfs, CONFIG_PADRAO).some(p => p.origem.ref.invoiceId === 'n1')).toBe(false);
  });

  it('parte da nota sem vínculo soma no teto e aparece separada', () => {
    const r = resumoDoAno(dados, [nota(80, [])], CONFIG_PADRAO, 2027);
    expect(r.faturado).toBe(800);
    expect(r.semVinculo).toBe(80);
  });

  it('nota cancelada é ignorada', () => {
    expect(resumoDoAno(dados, [nota(80, [], { canceladaEm: '2027-01-21' })], CONFIG_PADRAO, 2027).faturado).toBe(720);
  });

  it('antes do início do controle não conta', () => {
    expect(resumoDoAno(dados, [], CONFIG_PADRAO, 2026).faturado).toBe(0);
  });

  it('reparte o valor da nota e nunca passa dele', () => {
    const itens = itensDaNota(pendenciasDeDocumento(dados, [], CONFIG_PADRAO).map(p => ({ ref: p.origem.ref, centavos: p.centavos })), 450);
    expect(itens.reduce((s, i) => s + i.valor, 0)).toBe(450);
    expect(montarOrigens(dados, []).length).toBe(4);
  });

  it('depois da nota de uma demanda, só a outra continua por documentar', () => {
    const inicial = pendenciasDeDocumento(dados, [], CONFIG_PADRAO).find(p => p.origem.ref.invoiceId === 'n1')!;
    expect(alvoDoItem(inicial.origem, 'a')).toEqual({ taskId: 'a' });
    const depois = pendenciasDeDocumento(dados, [nota(300, [{ taskId: 'a', valor: 300 }])], CONFIG_PADRAO)
      .find(p => p.origem.ref.invoiceId === 'n1')!;
    expect(depois.centavos).toBe(20000);
    expect(itensSemNota(depois).map(i => i.id)).toEqual(['b']);
  });

  it('confere CPF e CNPJ', () => {
    expect(cpfValido('529.982.247-25')).toBe(true);
    expect(cpfValido('111.111.111-11')).toBe(false);
    expect(cnpjValido('11.222.333/0001-81')).toBe(true);
    expect(cnpjValido('12ABC34501DE35')).toBe(true);
    expect(cnpjValido('11.222.333/0001-80')).toBe(false);
  });
});
