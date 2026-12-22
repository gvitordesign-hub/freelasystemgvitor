import type { ModeloServico, AuditStatus } from './descricao';

export type Conta = 'CONTA_PJ' | 'CONTA_PF' | 'CAIXA_ESPECIE' | 'CARTAO_ESTUDIO';
export type Natureza =
  | 'RECEITA_MEI' | 'SERVICO_PF' | 'APORTE_FAMILIA_REEMBOLSO' | 'OUTRO_RENDIMENTO_PF'
  | 'DESPESA_OPERACIONAL' | 'RETIRADA_PJ_PF' | 'DAS';

export const CONTAS: { id: Conta; nome: string }[] = [
  { id: 'CONTA_PJ', nome: 'Conta PJ' },
  { id: 'CONTA_PF', nome: 'Conta pessoal' },
  { id: 'CAIXA_ESPECIE', nome: 'Dinheiro' },
  { id: 'CARTAO_ESTUDIO', nome: 'Cartão do estúdio' }
];

export const NATUREZAS: Record<'Entrada' | 'Saída', { id: Natureza; nome: string }[]> = {
  Entrada: [
    { id: 'RECEITA_MEI', nome: 'Serviço prestado' },
    { id: 'SERVICO_PF', nome: 'Serviço no meu CPF' },
    { id: 'APORTE_FAMILIA_REEMBOLSO', nome: 'Ajuda da família ou reembolso' },
    { id: 'OUTRO_RENDIMENTO_PF', nome: 'Outro rendimento pessoal' }
  ],
  'Saída': [
    { id: 'DESPESA_OPERACIONAL', nome: 'Despesa do estúdio' },
    { id: 'RETIRADA_PJ_PF', nome: 'Retirada para mim' },
    { id: 'DAS', nome: 'DAS do MEI' }
  ]
};

/** Ocupações do CNPJ do estúdio, com o nome que cada código tem no MEI. */
export const OCUPACOES_CONHECIDAS = [
  { cnae: '5912-0/99', nome: 'Editor(a) de vídeo' },
  { cnae: '7420-0/04', nome: 'Filmador(a)' },
  { cnae: '7420-0/01', nome: 'Fotógrafo(a)' },
  { cnae: '1821-1/00', nome: 'Clicherista' },
  { cnae: '8219-9/99', nome: 'Digitador(a)' },
  { cnae: '7319-0/99', nome: 'Bike propagandista ou carro de som' },
  { cnae: '9001-9/06', nome: 'DJ/VJ ou técnico(a) de som e luz' },
  { cnae: '9511-8/00', nome: 'Técnico(a) de manutenção de computador' },
  { cnae: '9609-2/99', nome: 'Outros serviços pessoais' }
];

export interface MeiConfig {
  cnpj: string | null;
  dataAbertura: string | null;
  ocupacoes: { nome: string; cnae: string }[];
  contaPadrao: Conta | null;
  percentualIsencao: number;
  modelosConfirmados: string[];
  avisosVistos: string[];
  documentoPf: 'individual' | 'consolidada' | 'dasn';
  dasValor: number | null;
  inicioControle: string;
}

export const CONFIG_PADRAO: MeiConfig = {
  cnpj: null, dataAbertura: null, ocupacoes: [], contaPadrao: null, percentualIsencao: 32,
  modelosConfirmados: [], avisosVistos: [], documentoPf: 'consolidada', dasValor: null, inicioControle: '2027-01-01'
};

export interface ParametrosAnoBanco {
  ano: number; tetoAnual: number; tetoMensalAbertura: number; toleranciaPct: number;
  dasServicos: number | null; confirmado: boolean;
}

export interface ItemNF { invoiceId?: string | null; taskId?: string | null; transactionId?: string | null; valor: number }
export interface NotaFiscal {
  id: string; numero: string; chave: string | null; dataEmissao: string; valor: number; tomadorTipo: 'PF' | 'PJ';
  consolidada: boolean; descricao: string; cnae: string | null; pdfPath: string | null; canceladaEm: string | null;
  itens: ItemNF[];
}
export interface DasMes { competencia: string; vencimento: string; valor: number; pagoEm: string | null; comprovantePath: string | null }

/** Referência do trabalho: nota do Briffy, demanda avulsa ou lançamento. */
export interface Ref { invoiceId?: string; taskId?: string; transactionId?: string }
export interface Respostas { criouArte?: boolean; captacaoConfirmada?: boolean; modeloId?: string }
export interface DescricaoSalva extends Ref {
  descricaoNota: string; observacaoInterna: string | null; cnae: string | null; templateId: string | null;
  auditStatus: AuditStatus; decisao: 'pendente' | 'aceita' | 'revisao_contabil';
  respostas: Record<string, Respostas>;
}
export type { ModeloServico };
