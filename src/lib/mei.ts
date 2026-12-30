// Contas do MEI usadas na Declaração: faturamento do mês (formulário oficial), total do ano e guia DAS.
import type { Transaction } from '@/types';
import { entradasDoAno, origem } from '@/lib/declaracao';

export const PORTAIS = {
  das: 'https://www8.receita.fazenda.gov.br/SimplesNacional/Aplicacoes/ATSPO/pgmei.app/Identificacao',
  dasn: 'https://www8.receita.fazenda.gov.br/SimplesNacional/Aplicacoes/ATSPO/dasnsimei.app/Identificacao',
  nota: 'https://www.gov.br/pt-br/servicos/emitir-nota-fiscal-de-servico-eletronica',
  ccmei: 'https://www.gov.br/empresas-e-negocios/pt-br/empreendedor/servicos-para-mei/emissao-de-comprovante-ccmei',
  empreendedor: 'https://www.gov.br/empresas-e-negocios/pt-br/empreendedor'
};
export const AVISO_LEGAL = 'Ferramenta de organização e pré-cálculo. Não substitui contador nem a decisão da Receita Federal.';

export interface ConfigMei {
  cnpj: string;
  abertura: string | null; // AAAA-MM
  dasValor: number | null;
  /** meses (AAAA-MM) já conferidos com o extrato do banco */
  conferidos: string[];
}
export const CONFIG_PADRAO: ConfigMei = { cnpj: '', abertura: null, dasValor: null, conferidos: [] };
export interface DasPago { competencia: string; valor: number; pagoEm: string }

const cent = (v: number) => Math.round((Number(v) || 0) * 100);
const soma = (l: { value: number }[]) => l.reduce((s, t) => s + cent(t.value), 0);
const pad = (n: number) => String(n).padStart(2, '0');

/** Entradas do MEI no ano. Quem ainda não abriu (previa) vê tudo o que recebeu. */
export const entradasDoMei = (transacoes: Transaction[], ano: number, abertura: string | null, previa: boolean) =>
  entradasDoAno(transacoes, ano).filter(t => previa || origem(t, abertura) === 'MEI');

/** Campos VII a X do formulário oficial (Anexo X da Res. CGSN 140/2018). I a VI ficam em zero: só serviços. */
export const relatorioMensal = (entradasMei: Transaction[], competencia: string) => {
  const doMes = entradasMei.filter(t => t.date.startsWith(competencia));
  const com = soma(doMes.filter(t => t.com_nf));
  const total = soma(doMes);
  return { semNota: (total - com) / 100, comNota: com / 100, total: total / 100 };
};

/** Feriados nacionais em que não há expediente bancário (fixos, Carnaval, Sexta-feira Santa e Corpus Christi). */
export const feriadosNacionais = (ano: number): Set<string> => {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100;
  const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  const pascoa = Date.UTC(ano, Math.floor(n / 31) - 1, (n % 31) + 1);
  const movel = (dias: number) => new Date(pascoa + dias * 86400000).toISOString().slice(0, 10);
  return new Set([...['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25'].map(d => `${ano}-${d}`),
    movel(-48), movel(-47), movel(-2), movel(60)]);
};

/** Dia 20 do mês seguinte à competência (AAAA-MM) ou o próximo dia útil. */
export const vencimentoDas = (competencia: string): string => {
  const [a, m] = competencia.split('-').map(Number);
  const d = new Date(Date.UTC(a, m, 20));
  const feriados = feriadosNacionais(d.getUTCFullYear());
  const iso = () => d.toISOString().slice(0, 10);
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6 || feriados.has(iso())) d.setUTCDate(d.getUTCDate() + 1);
  return iso();
};

export interface GuiaDas { competencia: string; vencimento: string; situacao: 'PAGO' | 'ATRASADO' | 'PENDENTE'; dias: number; pago?: DasPago }

/** Guias do ano, a partir da abertura. A situação é sempre calculada pela data de hoje. */
export const guiasDas = (ano: number, abertura: string | null, pagos: DasPago[], hoje: string): GuiaDas[] =>
  Array.from({ length: 12 }, (_, i) => `${ano}-${pad(i + 1)}`)
    .filter(c => !abertura || c >= abertura)
    .map(competencia => {
      const vencimento = vencimentoDas(competencia);
      const pago = pagos.find(p => p.competencia === competencia);
      return {
        competencia, vencimento, pago,
        situacao: pago ? 'PAGO' : hoje > vencimento ? 'ATRASADO' : 'PENDENTE',
        dias: Math.round((Date.parse(vencimento) - Date.parse(hoje)) / 86400000)
      };
    });

/** Atrasadas e a próxima a vencer. Olha também o ano anterior: a guia de dezembro vence em janeiro. */
export const guiasUrgentes = (abertura: string, pagos: DasPago[], hoje: string): GuiaDas[] => {
  const ano = Number(hoje.slice(0, 4));
  const inicio = Math.min(ano, Math.max(Number(abertura.slice(0, 4)), ano - 1));
  const abertas = [...new Set([inicio, ano])].flatMap(a => guiasDas(a, abertura, pagos, hoje)).filter(g => !g.pago);
  const proxima = abertas.find(g => g.situacao === 'PENDENTE');
  return [...abertas.filter(g => g.situacao === 'ATRASADO'), ...(proxima ? [proxima] : [])];
};

/** Último mês fechado, se ainda falta conferir com o extrato. Sem recebimentos e sem MEI, não há o que conferir. */
export const conferenciaPendente = (transacoes: Transaction[], c: Pick<ConfigMei, 'abertura' | 'conferidos'>, hoje: string): string | null => {
  const [a, m] = hoje.split('-').map(Number);
  const mes = m === 1 ? `${a - 1}-12` : `${a}-${pad(m - 1)}`;
  if (c.conferidos.includes(mes)) return null;
  const temMei = !!c.abertura && mes >= c.abertura;
  return temMei || entradasDoAno(transacoes, Number(mes.slice(0, 4))).some(t => t.date.startsWith(mes)) ? mes : null;
};

/** Lembretes para a agenda do celular: conferência todo dia 2 e, com MEI, o DAS (3 dias antes e no dia). */
export const agendaLembretes = (guias: GuiaDas[], hoje: string): string => {
  const [a, m] = hoje.split('-').map(Number);
  const inicio = new Date(Date.UTC(a, m, 2)).toISOString().slice(0, 10).replace(/-/g, '');
  const conferir = ['BEGIN:VEVENT', 'UID:conferencia@briffy', `DTSTAMP:${inicio}T000000Z`, `DTSTART;VALUE=DATE:${inicio}`, 'RRULE:FREQ=MONTHLY;BYMONTHDAY=2',
    'SUMMARY:Conferir o PDF do mês com o extrato do banco', 'DESCRIPTION:No Briffy: Declaração\, mês anterior\, Gerar PDF do mês. Depois marque Já conferi.',
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Conferir o PDF do mês com o extrato', 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT'];
  const linhas = guias.filter(g => g.situacao !== 'PAGO').flatMap(g => {
    const d = g.vencimento.replace(/-/g, '');
    const fim = new Date(Date.parse(g.vencimento) + 86400000).toISOString().slice(0, 10).replace(/-/g, '');
    const alarme = (quando: string) => ['BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Pagar o DAS do MEI', `TRIGGER:${quando}`, 'END:VALARM'];
    return ['BEGIN:VEVENT', `UID:das-${g.competencia}@briffy`, `DTSTAMP:${d}T000000Z`, `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${fim}`,
      `SUMMARY:Pagar DAS do MEI (${g.competencia.split('-').reverse().join('/')})`, `DESCRIPTION:Gere a guia só no site oficial. ${AVISO_LEGAL}`,
      `URL:${PORTAIS.das}`, ...alarme('-P3D'), ...alarme('PT9H'), 'END:VEVENT'];
  });
  // O formato pede linhas de até 75 bytes: o resto continua na linha seguinte, após um espaço
  const dobrar = (l: string) => (l.match(/.{1,60}/gu) ?? ['']).join('\r\n ');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Briffy//Lembretes//PT-BR', ...conferir, ...linhas, 'END:VCALENDAR'].map(dobrar).join('\r\n') + '\r\n';
};
