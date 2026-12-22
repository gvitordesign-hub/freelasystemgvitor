// Liga os dados do app ao motor. Não acessa banco nem tela.
import type { Client, Invoice, Task, Transaction } from '@/types';
import { estimativaIrpf, linhasDaNota, paraCentavos, reconhecerReceita, type CoberturaNF, type LinhaTrabalho } from './motor';
import { descreverServico, escolherModelo, type DescricaoTecnica, type ModeloServico } from './descricao';
import type { DescricaoSalva, ItemNF, MeiConfig, NotaFiscal, Ref, Respostas } from './tipos';

export interface Dados { clients: Client[]; tasks: Task[]; invoices: Invoice[]; transactions: Transaction[] }
export interface ItemTrabalho { id: string; texto: string; categoria: string; centavos: number; data: string; comNota: number }
export interface Origem {
  chave: string; ref: Ref; titulo: string; clienteId: string | null; servicoPf: boolean;
  itens: ItemTrabalho[];
  reconhecido: { data: string; centavos: number; documentado: boolean }[];
}

const dataDe = (v: unknown, reserva: string) => (typeof v === 'string' && v ? v.slice(0, 10) : reserva);
const criadoEm = (x: unknown) => dataDe((x as { created_at?: string; createdAt?: string }).createdAt ?? (x as { created_at?: string }).created_at, '1970-01-01');
const avulsa = (t: Transaction) => !t.taskId && !t.invoiceId;
export const receitaAvulsa = (t: Transaction) =>
  t.type === 'Entrada' && t.status === 'Pago' && avulsa(t) && (t.natureza === 'RECEITA_MEI' || t.natureza === 'SERVICO_PF');

export const montarOrigens = (d: Dados, notas: NotaFiscal[]): Origem[] => {
  const validas = notas.filter(n => !n.canceladaEm);
  const cobertura = (bate: (i: ItemNF) => boolean): CoberturaNF[] => validas.flatMap(n =>
    n.itens.filter(bate).map(i => ({ emissao: n.dataEmissao, centavos: paraCentavos(i.valor) })));
  const origens: Origem[] = [];
  const idsNotas = new Set(d.invoices.map(i => i.id));
  const porNota = new Map<string, Task[]>();
  d.tasks.forEach(t => {
    if (t.invoiceId && idsNotas.has(t.invoiceId)) porNota.set(t.invoiceId, [...(porNota.get(t.invoiceId) ?? []), t]);
  });
  const demanda = (t: Task, reserva: string) => ({ data: dataDe(t.date, reserva), valor: t.value, concluida: t.status === 'Concluído' });
  const soma = (l: CoberturaNF[]) => l.reduce((s, x) => s + x.centavos, 0);
  const item = (t: Task, reserva: string): ItemTrabalho => ({
    id: t.id, texto: t.title, categoria: t.category ?? '', centavos: paraCentavos(t.value),
    data: dataDe(t.date, reserva), comNota: soma(cobertura(i => i.taskId === t.id))
  });

  d.invoices.forEach(inv => {
    const ts = porNota.get(inv.id) ?? [];
    const ids = new Set(ts.map(t => t.id));
    const linhas = linhasDaNota(ts.map(t => demanda(t, criadoEm(t))), inv.customValue ?? null, criadoEm(inv));
    origens.push({
      chave: `n:${inv.id}`, ref: { invoiceId: inv.id }, titulo: inv.title, clienteId: inv.clientId || null, servicoPf: false,
      itens: ts.length ? ts.map(t => item(t, criadoEm(t))) : [{
        id: inv.id, texto: inv.title, categoria: '', centavos: paraCentavos(inv.customValue ?? 0),
        data: criadoEm(inv), comNota: soma(cobertura(i => i.invoiceId === inv.id))
      }],
      reconhecido: reconhecerReceita(linhas, cobertura(i => i.invoiceId === inv.id || (!!i.taskId && ids.has(i.taskId))))
    });
  });

  d.tasks.filter(t => !t.invoiceId || !idsNotas.has(t.invoiceId)).forEach(t => {
    const { data, concluida } = demanda(t, criadoEm(t));
    const linha: LinhaTrabalho = { data, centavos: paraCentavos(t.value), concluida };
    origens.push({
      chave: `t:${t.id}`, ref: { taskId: t.id }, titulo: t.title, clienteId: t.clientId || null, servicoPf: false,
      itens: [item(t, criadoEm(t))], reconhecido: reconhecerReceita([linha], cobertura(i => i.taskId === t.id))
    });
  });

  d.transactions.filter(receitaAvulsa).forEach(x => {
    const linha = { data: dataDe(x.date, '1970-01-01'), centavos: paraCentavos(x.value), concluida: true };
    origens.push({
      chave: `x:${x.id}`, ref: { transactionId: x.id }, titulo: x.description, clienteId: x.clientId ?? null,
      servicoPf: x.natureza === 'SERVICO_PF',
      itens: [{
        id: x.id, texto: x.description, categoria: x.category ?? '', centavos: linha.centavos,
        data: linha.data, comNota: soma(cobertura(i => i.transactionId === x.id))
      }],
      reconhecido: reconhecerReceita([linha], cobertura(i => i.transactionId === x.id))
    });
  });
  return origens;
};

/** Parte de cada nota fiscal que não aponta para nenhum trabalho: soma no teto e pode estar repetida. */
export const semVinculo = (notas: NotaFiscal[]) => notas.filter(n => !n.canceladaEm).map(n => ({
  nota: n, data: n.dataEmissao,
  centavos: paraCentavos(n.valor) - n.itens.reduce((s, i) => s + paraCentavos(i.valor), 0)
})).filter(x => x.centavos > 0);

export interface Resumo {
  faturado: number; recebido: number; despesas: number; dedutiveis: number; das: number; retiradas: number; sobra: number;
  servicoPf: number; outroRendimento: number; semVinculo: number;
  irpf: { lucro: number; isento: number; tributavel: number };
}

export const resumoDoAno = (d: Dados, notas: NotaFiscal[], config: MeiConfig, ano: number): Resumo => {
  const noPeriodo = (data: string) => data.startsWith(`${ano}-`) && data >= config.inicioControle;
  const soma = (l: { centavos: number }[]) => l.reduce((s, x) => s + x.centavos, 0);
  const origens = montarOrigens(d, notas);
  const rec = (so?: boolean) => soma(origens.filter(o => so === undefined || o.servicoPf === so)
    .flatMap(o => o.reconhecido).filter(r => noPeriodo(r.data)));
  const solto = soma(semVinculo(notas).filter(x => noPeriodo(x.data)));
  const tx = (f: (t: Transaction) => boolean) => d.transactions
    .filter(t => t.status === 'Pago' && noPeriodo(dataDe(t.date, '')) && f(t))
    .reduce((s, t) => s + paraCentavos(t.value), 0);
  const recebido = tx(t => t.type === 'Entrada' && (!avulsa(t) || t.natureza === 'RECEITA_MEI' || t.natureza === 'SERVICO_PF'));
  const despesas = tx(t => t.type === 'Saída' && t.natureza === 'DESPESA_OPERACIONAL');
  const das = tx(t => t.type === 'Saída' && t.natureza === 'DAS');
  const dedutiveis = tx(t => t.type === 'Saída' && t.natureza === 'DESPESA_OPERACIONAL' && t.dedutivel !== false);
  const faturado = rec() + solto;
  return {
    faturado: faturado / 100, recebido: recebido / 100, despesas: despesas / 100, dedutiveis: (dedutiveis + das) / 100, das: das / 100,
    retiradas: tx(t => t.type === 'Saída' && t.natureza === 'RETIRADA_PJ_PF') / 100,
    sobra: (recebido - despesas - das) / 100,
    servicoPf: rec(true) / 100,
    outroRendimento: tx(t => t.type === 'Entrada' && t.natureza === 'OUTRO_RENDIMENTO_PF') / 100,
    semVinculo: solto / 100,
    irpf: estimativaIrpf((faturado - rec(true)) / 100, (dedutiveis + das) / 100, config.percentualIsencao)
  };
};

export interface Pendencia { origem: Origem; mes: string; data: string; centavos: number; tipo: 'PF' | 'PJ' | null }

/** Trabalhos que ainda precisam de documento fiscal, do mais antigo ao mais novo. */
export const pendenciasDeDocumento = (d: Dados, notas: NotaFiscal[], config: MeiConfig): Pendencia[] => {
  const tipos = new Map(d.clients.map(c => [c.id, c.tipo ?? null]));
  const saida: Pendencia[] = [];
  montarOrigens(d, notas).forEach(origem => {
    const tipo = (origem.clienteId ? tipos.get(origem.clienteId) : null) ?? null;
    const porMes = new Map<string, Pendencia>();
    origem.reconhecido.filter(r => !r.documentado && r.centavos > 0 && r.data >= config.inicioControle).forEach(r => {
      if (tipo === 'PF' && r.data < '2027-01-01') return;
      const mes = r.data.slice(0, 7);
      const p = porMes.get(mes);
      if (p) p.centavos += r.centavos;
      else porMes.set(mes, { origem, mes, data: r.data, centavos: r.centavos, tipo });
    });
    saida.push(...porMes.values());
  });
  return saida.sort((a, b) => a.data.localeCompare(b.data));
};

/** O que ainda falta documentar de um trabalho naquele mês, demanda a demanda. */
export const itensSemNota = (p: Pendencia): ItemTrabalho[] => {
  const falta = p.origem.itens.map(i => ({ ...i, centavos: i.centavos - i.comNota })).filter(i => i.centavos > 0);
  const doMes = falta.filter(i => i.data.startsWith(p.mes));
  return doMes.length ? doMes : falta.length ? falta : p.origem.itens;
};

/** Alvo de um item da nota: a demanda, quando o trabalho é uma nota do Briffy com demandas. */
export const alvoDoItem = (o: Origem, itemId: string): Ref =>
  o.ref.invoiceId && itemId !== o.ref.invoiceId ? { taskId: itemId } : o.ref;

/** Reparte o valor da nota fiscal entre os alvos, na ordem. A sobra fica sem vínculo. */
export const itensDaNota = (alvos: { ref: Ref; centavos: number }[], valor: number): ItemNF[] => {
  let resto = paraCentavos(valor);
  const itens = new Map<string, ItemNF & { c: number }>();
  for (const a of alvos) {
    const c = Math.min(resto, a.centavos);
    if (c <= 0) continue;
    resto -= c;
    const chave = a.ref.invoiceId ?? a.ref.taskId ?? a.ref.transactionId!;
    const atual = itens.get(chave);
    if (atual) atual.c += c;
    else itens.set(chave, { ...a.ref, valor: 0, c });
  }
  return [...itens.values()].map(({ c, ...i }) => ({ ...i, valor: c / 100 }));
};

export interface ParteDescrita extends DescricaoTecnica { itemId: string; texto: string; centavos: number }

/** Descreve cada entregável do trabalho e reparte `centavos` na proporção dos valores. */
export const descreverOrigem = (
  o: Origem, centavos: number, competencia: string, cliente: string,
  config: MeiConfig, modelos: ModeloServico[], respostas: Record<string, Respostas> = {}
): ParteDescrita[] => {
  const total = o.itens.reduce((s, i) => s + i.centavos, 0);
  let usado = 0;
  return o.itens.map((i, n) => {
    const parte = n === o.itens.length - 1 ? centavos - usado : total ? Math.round(i.centavos * centavos / total) : 0;
    usado += parte;
    const r = respostas[i.id] ?? {};
    const texto = escolherModelo(i.texto, modelos) || r.modeloId ? i.texto : `${i.texto} ${i.categoria}`.trim();
    const d = descreverServico({
      texto, projeto: o.ref.invoiceId ? o.titulo : undefined, cliente, competencia, modelos, modeloId: r.modeloId,
      ocupacoes: config.ocupacoes, modelosConfirmados: config.modelosConfirmados,
      criouArte: r.criouArte, captacaoConfirmada: r.captacaoConfirmada
    });
    return { ...d, itemId: i.id, texto: i.texto, centavos: parte };
  });
};

const DEFINITIVOS = ['CRIACAO_AUTORAL', 'SEM_OCUPACAO', 'FORA_DO_ESCOPO'];
export const situacaoDaParte = (p: DescricaoTecnica) =>
  p.cnae ? 'dentro' as const : p.motivos.some(m => DEFINITIVOS.includes(m)) ? 'fora' as const : 'conferir' as const;

/** Faturado do ano dividido entre dentro, fora do MEI e a conferir. */
export const divisaoDoMei = (
  d: Dados, notas: NotaFiscal[], config: MeiConfig, modelos: ModeloServico[], salvas: DescricaoSalva[], ano: number
) => {
  const total = { dentro: 0, fora: 0, conferir: 0 };
  const respostas = respostasSalvas(salvas);
  montarOrigens(d, notas).forEach(o => {
    const c = o.reconhecido.filter(r => r.data.startsWith(`${ano}-`) && r.data >= config.inicioControle).reduce((s, r) => s + r.centavos, 0);
    if (c) descreverOrigem(o, c, `${ano}-01`, '', config, modelos, respostas).forEach(p => { total[situacaoDaParte(p)] += p.centavos; });
  });
  return { dentro: total.dentro / 100, fora: total.fora / 100, conferir: total.conferir / 100 };
};

export const respostasSalvas = (salvas: DescricaoSalva[]): Record<string, Respostas> =>
  Object.assign({}, ...salvas.map(s => s.respostas));
