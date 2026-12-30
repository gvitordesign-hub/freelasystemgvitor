import { describe, expect, it } from 'vitest';
import { entradasDoAno, marcasPorNota, NAO_E_SERVICO, planilha, porCliente, porNota, porOrigem, relatorioDeVendas, resumo, situacao, ritmoDoTeto, tetoDoAno, usoDoTeto } from '@/lib/declaracao';
import { cnpjValido, cpfValido, formatarDocumento } from '@/lib/documento';
import type { Client, Invoice, Task, Transaction } from '@/types';

const t = (value: number, date: string, extra: Partial<Transaction> = {}) =>
  ({ id: date, description: 'x', value, date, type: 'Entrada', status: 'Pago', category: 'Serviço', ...extra }) as Transaction;
const lista = [t(100, '2027-01-10'), t(200.1, '2027-04-05'), t(900, '2027-04-06', { category: NAO_E_SERVICO }),
  t(50, '2027-04-07', { status: 'Pendente' }), t(40, '2027-04-08', { type: 'Saída' }), t(10, '2026-12-01')];
const tarefas = [{ value: 500, date: '2027-04-02', status: 'Concluído' }, { value: 70, date: '2027-04-03', status: 'Pendente' }] as unknown as Task[];

it('média do teto de 2027: R$ 9.166,67 por mês, cheio ou proporcional', () => {
  const r = ritmoDoTeto(2027, null, 30000, 110000, '2027-03-10');
  expect([r.limite.toFixed(2), r.media, r.faltam, r.podePorMes.toFixed(2)]).toEqual(['9166.67', 10000, 9, '8888.89']);
  expect(ritmoDoTeto(2027, '2027-07', 0, 55000.02, '2027-07-01').limite.toFixed(2)).toBe('9166.67');
  expect(ritmoDoTeto(2027, null, 0, 110000, '2026-12-29')).toMatchObject({ media: 0, faltam: 12 });
  expect(ritmoDoTeto(2026, null, 12000, 81000, '2027-01-05')).toMatchObject({ media: 1000, faltam: 0, podePorMes: 0 });
});

it('nota fiscal vale para a nota do cliente inteira, inclusive pagamento posterior', () => {
  const e = (id: string, date: string, value: number, x: object = {}) => ({ id, date, value, description: 'Serviço: avulso', type: 'Entrada', status: 'Pago', category: 'x', ...x }) as any;
  const tarefas = [{ id: 'a', title: 'Flyer', invoiceId: 'n1' }, { id: 'b', title: 'Story', invoiceId: 'n1' }] as any[];
  const notas = [{ id: 'n1', title: 'FESTA', clientId: 'c' }, { id: 'n2', title: 'OUTRA', clientId: 'c' }] as any[];
  const tx = marcasPorNota([e('1', '2027-03-02', 10.1, { taskId: 'a', com_nf: true }), e('2', '2027-03-02', 20.2, { taskId: 'b' }), e('3', '2027-03-09', 5, { invoiceId: 'n1' }),
    e('4', '2027-04-01', 7, { invoiceId: 'n1' }), e('5', '2027-03-05', 8, { invoiceId: 'n2', natureza: 'SERVICO_PF' }), e('6', '2027-03-06', 9)], tarefas);
  const r = porNota(tx.filter(t => t.date.startsWith('2027-03')), tx, tarefas, notas, [{ id: 'c', name: 'Ana' }] as any, '2027-01');
  expect(r.map(n => [n.titulo, n.valor, n.comNota, n.cpf])).toEqual([['FESTA', 35.3, true, false], ['OUTRA', 8, false, true], ['avulso', 9, false, false]]);
  expect(r[0].dias).toEqual([{ data: '2027-03-02', valor: 30.3 }, { data: '2027-03-09', valor: 5 }]);
  expect(r[0].ids).toEqual(['1', '2', '3', '4']);
  expect(tx.find(t => t.id === '4')!.com_nf).toBe(true);
});

describe('declaração', () => {
  it('soma só serviço pago e trabalho concluído do ano', () => {
    const r = resumo(lista, tarefas, 2027);
    expect([r.recebido, r.feito]).toEqual([300.1, 500]);
  });

  it('separa MEI e CPF e mantém no teto o que veio antes de abrir', () => {
    const e = entradasDoAno([t(100, '2027-01-10', { natureza: 'RECEITA_MEI' }), t(200, '2027-05-05', { natureza: 'RECEITA_MEI' }),
      t(30, '2027-05-06', { natureza: 'SERVICO_PF' }), t(7, '2027-05-07')], 2027);
    expect(porOrigem(e, '2027-04')).toEqual({ MEI: 207, CPF: 130 });
    expect(porOrigem(e, null)).toEqual({ MEI: 0, CPF: 337 });
    expect(resumo(e, [], 2027).recebido).toBe(337);
  });

  it('separa o que veio depois da abertura e só alarma quando o excesso é do MEI', () => {
    const r = resumo([t(17000, '2026-06-10'), t(3000, '2026-12-05')], [], 2026);
    expect(usoDoTeto(r, 6750, '2026-12')).toEqual({ usado: 3000, anoTodo: 20000, separado: true, situacao: 'confirmar' });
    expect(usoDoTeto(r, 2000, '2026-12').situacao).toBe('acima');
    expect(usoDoTeto(r, 90000, '2026-12').situacao).toBe('ok');
    expect(usoDoTeto(r, 81000, null)).toEqual({ usado: 20000, anoTodo: 20000, separado: false, situacao: 'ok' });
    expect([usoDoTeto(r, 81000, '2026-01').separado, usoDoTeto(r, 81000, '2025-07').separado]).toEqual([false, false]);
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

  it('relatório de vendas: separa por tipo, soma o que falta receber e respeita os filtros', () => {
    const cli = [{ id: 'e', name: 'Empresa X', company: '', tipo: 'PJ', documento: '11222333000181' }, { id: 'p', name: 'Pessoa Y', company: '', tipo: 'PF' }] as Client[];
    const inv = [{ id: 'n', clientId: 'e', title: 'N', status: 'Pendente', createdAt: '2027-01-01' }] as Invoice[];
    const tk = [{ id: '1', title: 'A', invoiceId: 'n', clientId: 'e', value: 100, status: 'Concluído', date: '2027-01-02' },
      { id: '2', title: 'B', invoiceId: 'n', clientId: 'e', value: 200, status: 'Concluído', date: '2027-02-02' },
      { id: '3', title: 'C', invoiceId: 'n', clientId: 'e', value: 50, status: 'Pendente', date: '2027-03-02' }] as Task[];
    const tx = [t(100, '2027-01-20', { invoiceId: 'n', abatement: true }), t(30.1, '2027-02-20', { clientId: 'p' }), t(7, '2027-02-21'), t(99, '2026-12-31')];
    const rel = (x = {}) => relatorioDeVendas({ ano: 2027, ...x }, tx, tk, inv, cli);
    expect(rel().recebido).toEqual({ PJ: 100, PF: 30.1, nao: 7, total: 137.1 });
    expect(rel().aberto).toBe(200);
    expect(rel().meses).toHaveLength(12);
    expect(rel().servicos.map(m => [m.mes, m.total, m.lista.map(s => `${s.servico} ${s.cliente} ${s.situacao}`)])).toEqual([
      ['01/2027', 100, ['A Empresa X Recebido']], ['02/2027', 200, ['B Empresa X A receber']]]);
    const solta = [{ id: '9', title: 'Solta', clientId: 'p', value: 40, status: 'Concluído', date: '2027-05-01' }] as Task[];
    expect(relatorioDeVendas({ ano: 2027 }, [], solta, [], cli).servicos[0].lista[0].situacao).toBe('Sem pagamento lançado');
    expect([rel({ mes: '02' }).quantidade, rel({ tipo: 'PF' }).quantidade]).toEqual([1, 0]);
    expect(rel().clientes.map(c => [c.nome, c.documento, c.recebido, c.aberto])).toEqual([['Empresa X', '11.222.333/0001-81', 100, 200], ['Pessoa Y', '', 30.1, 0], ['Sem cliente', '', 7, 0]]);
    expect(rel({ mes: '02' }).recebido.total).toBe(37.1);
    expect([rel({ tipo: 'PJ' }).recebido.total, rel({ cliente: 'p' }).recebido.total, rel({ cliente: 'sem' }).recebido.total]).toEqual([100, 30.1, 7]);
  });

  it('confere e formata CPF e CNPJ', () => {
    expect([cpfValido('529.982.247-25'), cpfValido('111.111.111-11'), cnpjValido('11.222.333/0001-81'), cnpjValido('11.222.333/0001-80')]).toEqual([true, false, true, false]);
    expect(formatarDocumento('52998224725')).toBe('529.982.247-25');
  });

  it('não deixa texto da planilha virar fórmula', () => {
    expect(planilha(porCliente([t(5, '2027-01-01', { description: '=1+1' })], [], [], [], []), [], null)).toContain('"\'=1+1"');
  });
});
