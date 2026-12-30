import { describe, expect, it } from 'vitest';
import { agendaLembretes, conferenciaPendente, entradasDoMei, feriadosNacionais, guiasDas, guiasUrgentes, relatorioMensal, vencimentoDas } from '@/lib/mei';
import type { Transaction } from '@/types';

const t = (value: number, date: string, extra: Partial<Transaction> = {}) =>
  ({ id: date + value, description: 'x', value, date, type: 'Entrada', status: 'Pago', category: 'Serviço', ...extra }) as Transaction;

describe('MEI', () => {
  it('relatório mensal separa com e sem nota e deixa de fora o que é do CPF', () => {
    const l = [t(100.1, '2027-03-01', { natureza: 'RECEITA_MEI' }), t(200.2, '2027-03-02', { natureza: 'RECEITA_MEI', com_nf: true }),
      t(50, '2027-03-03', { natureza: 'SERVICO_PF' }), t(7, '2027-03-04'), t(9, '2027-01-04', { natureza: 'RECEITA_MEI' })];
    expect(relatorioMensal(entradasDoMei(l, 2027, '2027-02', false), '2027-03')).toEqual({ semNota: 107.1, comNota: 200.2, total: 307.3 });
    expect(entradasDoMei(l, 2027, '2027-02', false)).toHaveLength(3);
    expect(relatorioMensal(entradasDoMei(l, 2027, null, true), '2027-03').total).toBe(357.3);
  });

  it('vencimento do DAS pula fim de semana e feriado', () => {
    expect(feriadosNacionais(2027).has('2027-03-26')).toBe(true); // Sexta-feira Santa
    expect(vencimentoDas('2026-12')).toBe('2027-01-20');
    expect(vencimentoDas('2027-01')).toBe('2027-02-22'); // sábado
    expect(vencimentoDas('2026-10')).toBe('2026-11-23'); // feriado na sexta
  });

  it('aviso traz as atrasadas e só a próxima, virando o ano', () => {
    const u = (abertura: string, hoje: string) => guiasUrgentes(abertura, [], hoje).map(g => `${g.competencia} ${g.situacao} ${g.dias}`);
    expect(u('2026-11', '2027-01-10')).toEqual(['2026-11 ATRASADO -20', '2026-12 PENDENTE 10']);
    expect(u('2027-01', '2027-01-10')).toEqual(['2027-01 PENDENTE 43']);
    expect(u('2027-05', '2027-01-10')).toEqual(['2027-05 PENDENTE 162']);
  });

  it('pede a conferência do último mês fechado, até ser marcada', () => {
    const l = [t(10, '2026-12-05')];
    const c = { abertura: null, conferidos: [] as string[] };
    expect(conferenciaPendente(l, c, '2027-01-01')).toBe('2026-12');
    expect(conferenciaPendente(l, { ...c, conferidos: ['2026-12'] }, '2027-01-31')).toBeNull();
    expect(conferenciaPendente(l, c, '2027-02-01')).toBeNull(); // janeiro sem recebimentos e sem MEI
    expect(conferenciaPendente(l, { ...c, abertura: '2027-01' }, '2027-02-01')).toBe('2027-01');
  });

  it('guias começam na abertura e a agenda leva só as não pagas', () => {
    const g = guiasDas(2027, '2027-10', [{ competencia: '2027-10', valor: 90, pagoEm: '2027-11-10' }], '2027-12-21');
    expect(g.map(x => [x.competencia, x.situacao])).toEqual([['2027-10', 'PAGO'], ['2027-11', 'ATRASADO'], ['2027-12', 'PENDENTE']]);
    const ics = agendaLembretes(g, '2027-12-21');
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(3);
    expect(ics).toContain('DTSTART;VALUE=DATE:20280102');
    expect(ics.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75)).toBe(true);
  });
});
