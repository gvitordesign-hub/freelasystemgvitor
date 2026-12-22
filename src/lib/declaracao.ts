// Serviços recebidos e concluídos por mês, e a comparação com o teto do MEI.
import type { Task, Transaction } from '@/types';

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
export const entradasDoAno = (transacoes: Transaction[], ano: number, abertura: string | null) => {
  // No ano em que o MEI abre, só conta o que veio a partir do mês de abertura
  const desde = abertura && Number(abertura.slice(0, 4)) === ano ? abertura : `${ano}-01`;
  return transacoes
    .filter(t => t.type === 'Entrada' && t.status === 'Pago' && t.category !== NAO_E_SERVICO)
    .filter(t => t.date.startsWith(`${ano}-`) && t.date.slice(0, 7) >= desde)
    .sort((a, b) => a.date.localeCompare(b.date));
};

export const resumo = (transacoes: Transaction[], tasks: Task[], ano: number, abertura: string | null) => {
  const desde = abertura && Number(abertura.slice(0, 4)) === ano ? abertura : `${ano}-01`;
  const recebido = Array<number>(12).fill(0);
  const feito = Array<number>(12).fill(0);
  entradasDoAno(transacoes, ano, abertura).forEach(t => { recebido[Number(t.date.slice(5, 7)) - 1] += centavos(t.value); });
  tasks.filter(t => t.status === 'Concluído' && t.date?.startsWith(`${ano}-`) && t.date.slice(0, 7) >= desde)
    .forEach(t => { feito[Number(t.date!.slice(5, 7)) - 1] += centavos(t.value); });
  const soma = (l: number[]) => l.reduce((s, x) => s + x, 0) / 100;
  return {
    meses: recebido.map((r, i) => ({ mes: `${String(i + 1).padStart(2, '0')}/${ano}`, recebido: r / 100, feito: feito[i] / 100 })),
    recebido: soma(recebido),
    feito: soma(feito)
  };
};

export const planilha = (transacoes: Transaction[]) => {
  const celula = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;
  return '\uFEFF' + [
    ['Data', 'Descrição', 'Categoria', 'Valor'],
    ...transacoes.map(t => [t.date.slice(0, 10).split('-').reverse().join('/'), t.description, t.category ?? '', Number(t.value).toFixed(2).replace('.', ',')])
  ].map(l => l.map(celula).join(';')).join('\r\n');
};
