export interface LinhaTrabalho { data: string; centavos: number; concluida: boolean }
export interface CoberturaNF { emissao: string; centavos: number }
export interface Reconhecido { data: string; centavos: number; documentado: boolean }
export interface ParametrosAno { ano: number; tetoAnual: number; tetoMensalAbertura: number; toleranciaPct: number }
export type SituacaoTeto = 'ok' | 'atencao' | 'excedeu_ate_tolerancia' | 'excedeu_acima';

export const paraCentavos = (v: number) => Math.round(v * 100);
const pad = (n: number) => String(n).padStart(2, '0');
const fimDoMes = (iso: string) => {
  const [a, m] = iso.split('-').map(Number);
  return `${a}-${pad(m)}-${pad(new Date(Date.UTC(a, m, 0)).getUTCDate())}`;
};

/** Demandas de uma nota do Briffy. Com valor personalizado, reparte na proporção; a última absorve os centavos. */
export const linhasDaNota = (
  demandas: { data: string; valor: number; concluida: boolean }[],
  valorPersonalizado: number | null,
  criadaEm: string
): LinhaTrabalho[] => {
  const ordenadas = [...demandas].sort((a, b) => a.data.localeCompare(b.data));
  const soma = ordenadas.reduce((s, d) => s + paraCentavos(d.valor), 0);
  if (valorPersonalizado === null) {
    return ordenadas.map(d => ({ data: d.data, centavos: paraCentavos(d.valor), concluida: d.concluida }));
  }
  const total = paraCentavos(valorPersonalizado);
  if (soma === 0) {
    if (total === 0) return [];
    const ultima = ordenadas[ordenadas.length - 1];
    return [{ data: ultima?.data ?? criadaEm, centavos: total, concluida: ordenadas.every(d => d.concluida) }];
  }
  let usado = 0;
  return ordenadas.map((d, i) => {
    const centavos = i === ordenadas.length - 1 ? total - usado : Math.round(paraCentavos(d.valor) * total / soma);
    usado += centavos;
    return { data: d.data, centavos, concluida: d.concluida };
  });
};

/**
 * Receita de uma origem (nota do Briffy, demanda avulsa ou lançamento) segundo a R4.
 * A nota fiscal cobre as linhas mais antigas primeiro. Emitida até o fim do mês do trabalho, vale a emissão;
 * depois disso é atrasada e vale a data do trabalho. Trabalho não concluído só conta se já tiver nota fiscal.
 */
export const reconhecerReceita = (linhas: LinhaTrabalho[], notas: CoberturaNF[]): Reconhecido[] => {
  const fila = [...linhas].sort((a, b) => a.data.localeCompare(b.data)).map(l => ({ ...l }));
  const saida: Reconhecido[] = [];
  [...notas].sort((a, b) => a.emissao.localeCompare(b.emissao)).forEach(nf => {
    let resto = nf.centavos;
    for (const l of fila) {
      if (resto <= 0) break;
      const parte = Math.min(resto, l.centavos);
      if (parte <= 0) continue;
      l.centavos -= parte;
      resto -= parte;
      const atrasada = l.concluida && nf.emissao > fimDoMes(l.data);
      saida.push({ data: atrasada ? l.data : nf.emissao, centavos: parte, documentado: true });
    }
    if (resto > 0) saida.push({ data: nf.emissao, centavos: resto, documentado: true });
  });
  fila.forEach(l => { if (l.concluida && l.centavos > 0) saida.push({ data: l.data, centavos: l.centavos, documentado: false }); });
  return saida;
};

export const somaDoAno = (rs: Reconhecido[], ano: number) =>
  rs.filter(r => r.data.startsWith(`${ano}-`)).reduce((s, r) => s + r.centavos, 0) / 100;

/** Teto do ano. No ano da abertura: valor mensal x meses, com o mês de abertura inteiro. */
export const tetoDoAno = (p: ParametrosAno, dataAbertura: string | null): number => {
  if (!dataAbertura) return p.tetoAnual;
  const [ano, mes] = dataAbertura.split('-').map(Number);
  if (ano > p.ano) return 0;
  if (ano < p.ano || mes === 1) return p.tetoAnual;
  return paraCentavos(p.tetoMensalAbertura * (13 - mes)) / 100;
};

export const situacaoTeto = (faturado: number, teto: number, toleranciaPct: number): SituacaoTeto => {
  const f = paraCentavos(faturado);
  if (f > Math.round(paraCentavos(teto) * (100 + toleranciaPct) / 100)) return 'excedeu_acima';
  if (f > paraCentavos(teto)) return 'excedeu_ate_tolerancia';
  return f >= paraCentavos(teto) * 0.8 ? 'atencao' : 'ok';
};

const dia = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86400000;

/** Projeção linear até 31/12. Antes de 30 dias de atividade devolve null: a amostra é pequena demais. */
export const projecaoAno = (faturado: number, ano: number, hoje: string, dataAbertura: string | null): number | null => {
  const inicio = dataAbertura && dataAbertura > `${ano}-01-01` ? dataAbertura : `${ano}-01-01`;
  const decorridos = dia(hoje) - dia(inicio) + 1;
  if (decorridos < 30) return null;
  return Math.round(faturado / decorridos * (dia(`${ano}-12-31`) - dia(inicio) + 1) * 100) / 100;
};

export const estimativaIrpf = (receitaMei: number, despesas: number, percentualIsencao: number) => {
  const lucro = Math.max(paraCentavos(receitaMei) - paraCentavos(despesas), 0);
  const isento = Math.min(lucro, Math.round(paraCentavos(receitaMei) * percentualIsencao / 100));
  return { lucro: lucro / 100, isento: isento / 100, tributavel: (lucro - isento) / 100 };
};

/** competencia 'AAAA-MM'. Vence no dia 20 do mês seguinte ou no próximo dia útil. */
export const vencimentoDas = (competencia: string, feriados: ReadonlySet<string> = new Set()): string => {
  const [a, m] = competencia.split('-').map(Number);
  const d = new Date(Date.UTC(a, m, 20));
  const iso = () => d.toISOString().slice(0, 10);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6 || feriados.has(iso())) d.setUTCDate(d.getUTCDate() + 1);
  return iso();
};

export const situacaoDas = (vencimento: string, pagoEm: string | null, hoje: string) =>
  pagoEm ? 'PAGO' as const : hoje > vencimento ? 'ATRASADO' as const : 'PENDENTE' as const;
