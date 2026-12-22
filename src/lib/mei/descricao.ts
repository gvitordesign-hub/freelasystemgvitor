/** tecnico: cabe na ocupação. perguntar: depende de ter criado ou só preparado. autoral e sem_ocupacao: nunca têm CNAE do MEI. */
export type NaturezaServico = 'tecnico' | 'perguntar' | 'autoral' | 'sem_ocupacao';
export interface ModeloServico {
  id: string; nome: string; descricao: string; descricaoPreparo: string | null; cnae: string | null; motivo: string;
  natureza: NaturezaServico; termos: string[]; contexto: string[];
  verificarOcupacao: boolean; confirmarSempre: boolean; ativo: boolean;
}
export type AuditStatus = 'OK' | 'REESCRITO_AUTO' | 'ATENCAO_ESCOPO';
export type MotivoAtencao =
  | 'CRIACAO_AUTORAL' | 'SEM_OCUPACAO' | 'FORA_DO_ESCOPO'                       // definitivos: aceite não remove
  | 'CRIOU_OU_PREPAROU' | 'SEM_MODELO' | 'CNAE_FORA_DO_CCMEI' | 'CNAE_A_CONFIRMAR' | 'CAPTACAO_A_CONFIRMAR';
export interface EntradaDescricao {
  texto: string;                               // título da demanda, da nota ou fala do usuário
  projeto?: string;
  cliente?: string;
  competencia: string;                         // AAAA-MM
  modelos: ModeloServico[];
  modeloId?: string;                           // escolha manual vence a automática
  ocupacoes: { nome: string; cnae: string }[]; // do CCMEI
  modelosConfirmados: string[];                // aceite por serviço, não por CNAE
  criouArte?: boolean;                         // resposta de "criou a arte ou só preparou o arquivo?"
  captacaoConfirmada?: boolean;
}
export interface DescricaoTecnica {
  modeloId: string | null;
  cnaeSugerido: string | null;                 // vazio quando o serviço não cabe no MEI
  ocupacao: string | null;                     // nome no CCMEI
  cnae: string | null;                         // só este vai para a nota fiscal
  motivoCnae: string;
  descricaoNota: string;
  observacaoInterna: string;
  status: AuditStatus;
  motivos: MotivoAtencao[];
}

const GENERICO = 'Prestação de serviço referente a {projeto}, competência {competencia}.';
const ESCOPO = ['site', 'website', 'landing page', 'loja virtual', 'cms', 'wordpress', 'sistema', 'software', 'saas', 'mrr', 'app', 'aplicativo', 'hospedagem', 'dominio', 'assinatura', 'mensalidade', 'epk music recorrente'];
const SINAIS_PREPARO = ['fechamento', 'cmyk', 'pantone', 'separacao de cores', 'prova de cor', 'gabarito', 'digitacao', 'formatacao'];
const SINAIS_CRIACAO = ['criacao', 'criar', 'criei', 'arte', 'layout', 'desenvolvimento', 'design'];
const BORDA_I = '(?<![\\p{L}\\p{N}_])';
const BORDA_F = '(?![\\p{L}\\p{N}_])';
const jargao = () => new RegExp(`${BORDA_I}(?:fl[yi]ers?|artes?\\s+(?:(?:para|pra|pro|do|de|no)\\s+)?insta(?:gram)?|cards?|logomarcas?\\s+soltas?)${BORDA_F}`, 'giu');

export const simplificar = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** Aceita plural simples. */
const contem = (texto: string, termo: string) =>
  new RegExp(BORDA_I + termo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + 's?' + BORDA_F, 'u').test(texto);
const digitos = (c: string | null | undefined) => (c ?? '').replace(/\D/g, '');

export const temJargao = (t: string) => jargao().test(t);

/** Tira o jargão do nome do projeto e arruma os separadores que sobram. */
export const limparProjeto = (t: string) =>
  t.replace(jargao(), ' ').replace(/\s+/g, ' ').replace(/^(?:[\s\-–—:|/,.]+|(?:de|do|da|para|pra|pro)\s+)+/iu, '').replace(/[\s\-–—:|/,.]+$/u, '');

/** Entregável vale 2, assunto vale 1. No empate, vence o que NÃO cabe no MEI: na dúvida, avisar. */
export const escolherModelo = (texto: string, modelos: ModeloServico[]): ModeloServico | null => {
  const alvo = simplificar(texto);
  const cautela = (m: ModeloServico) => (m.natureza === 'tecnico' ? 0 : m.natureza === 'perguntar' ? 1 : 2);
  return modelos.filter(m => m.ativo).flatMap(m => {
    const fortes = m.termos.filter(t => contem(alvo, simplificar(t)));
    if (!fortes.length) return [];
    const fracos = m.contexto.filter(t => contem(alvo, simplificar(t)));
    return [{ m, pontos: fortes.length * 2 + fracos.length, maior: Math.max(...fortes.map(t => t.length)) }];
  }).sort((a, b) => b.pontos - a.pontos || cautela(b.m) - cautela(a.m) || b.maior - a.maior)[0]?.m ?? null;
};

/** Só responde sozinho quando o texto é claro; senão devolve undefined e a tela pergunta. */
const inferirCriacao = (texto: string): boolean | undefined => {
  const alvo = simplificar(texto);
  if (SINAIS_CRIACAO.some(t => contem(alvo, t))) return true;
  return SINAIS_PREPARO.some(t => contem(alvo, t)) ? false : undefined;
};

export const descreverServico = (e: EntradaDescricao): DescricaoTecnica => {
  const fora = ESCOPO.some(t => contem(simplificar(e.texto), t));
  const modelo = e.modelos.find(m => m.id === e.modeloId) ?? (fora ? null : escolherModelo(e.texto, e.modelos));
  const criou = e.criouArte ?? inferirCriacao(e.texto);
  const autoral = modelo?.natureza === 'autoral' || (modelo?.natureza === 'perguntar' && criou === true);
  const semOcupacao = modelo?.natureza === 'sem_ocupacao';

  const projeto = limparProjeto(e.projeto || e.texto) || limparProjeto(e.cliente || '') || 'projeto do cliente';
  const texto = modelo?.natureza === 'perguntar' && criou === false ? modelo.descricaoPreparo ?? modelo.descricao : modelo?.descricao ?? GENERICO;
  const descricaoNota = texto.replaceAll('{projeto}', () => projeto).replaceAll('{competencia}', () => e.competencia);

  const cnaeSugerido = fora || autoral || semOcupacao ? null : modelo?.cnae ?? null;
  const ocupacao = cnaeSugerido ? e.ocupacoes.find(o => digitos(o.cnae) === digitos(cnaeSugerido)) : undefined;

  const motivos: MotivoAtencao[] = [];
  if (fora) motivos.push('FORA_DO_ESCOPO');
  else if (autoral) motivos.push('CRIACAO_AUTORAL');
  else if (semOcupacao) motivos.push('SEM_OCUPACAO');
  else if (!modelo || !cnaeSugerido) motivos.push('SEM_MODELO');
  else {
    if (modelo.natureza === 'perguntar' && criou === undefined) motivos.push('CRIOU_OU_PREPAROU');
    if (!ocupacao) motivos.push('CNAE_FORA_DO_CCMEI');
    else if (modelo.verificarOcupacao && !e.modelosConfirmados.includes(modelo.id)) motivos.push('CNAE_A_CONFIRMAR');
    if (modelo.confirmarSempre && !e.captacaoConfirmada) motivos.push('CAPTACAO_A_CONFIRMAR');
  }
  const motivoCnae =
    fora ? 'Site, sistema e assinatura não são cobertos pelas ocupações do estúdio no MEI; consulte o contador antes de emitir a nota fiscal.'
    : autoral ? 'Criação de design não é coberta pelo MEI; consulte o contador antes de emitir a nota fiscal.'
    : semOcupacao ? 'Não encontramos ocupação do MEI para este serviço; consulte o contador antes de emitir a nota fiscal.'
    : modelo && cnaeSugerido ? `${cnaeSugerido}: ${modelo.motivo}.`
    : 'Nenhum modelo descreve este serviço; escolha um ou marque para revisão contábil.';
  return {
    modeloId: modelo?.id ?? null, cnaeSugerido, ocupacao: ocupacao?.nome ?? null, cnae: motivos.length ? null : cnaeSugerido,
    motivoCnae, descricaoNota, observacaoInterna: e.texto, motivos,
    status: motivos.length ? 'ATENCAO_ESCOPO' : temJargao(e.texto) || temJargao(e.projeto || '') ? 'REESCRITO_AUTO' : 'OK'
  };
};

export interface PartePacote extends DescricaoTecnica { valor: number }
export interface Pacote { partes: PartePacote[]; dentroDoMei: number; foraDoMei: number; aConferir: number }
const DEFINITIVOS: MotivoAtencao[] = ['CRIACAO_AUTORAL', 'SEM_OCUPACAO', 'FORA_DO_ESCOPO'];

/** Cada entregável com o seu valor. Itens do mesmo serviço e situação viram uma parte só. */
export const descreverPacote = (e: Omit<EntradaDescricao, 'texto' | 'modeloId'>, itens: { texto: string; valor: number; modeloId?: string; criouArte?: boolean }[]): Pacote => {
  const partes = new Map<string, PartePacote>();
  const centavos = { dentroDoMei: 0, foraDoMei: 0, aConferir: 0 };
  itens.forEach(i => {
    const d = descreverServico({ ...e, texto: i.texto, modeloId: i.modeloId, criouArte: i.criouArte });
    const valor = Math.round(i.valor * 100);
    centavos[d.cnae ? 'dentroDoMei' : d.motivos.some(m => DEFINITIVOS.includes(m)) ? 'foraDoMei' : 'aConferir'] += valor;
    const chave = [d.modeloId, d.motivos.join()].join('|');
    const p = partes.get(chave);
    if (p) { p.valor = (Math.round(p.valor * 100) + valor) / 100; p.observacaoInterna += ` | ${i.texto}`; }
    else partes.set(chave, { ...d, valor: valor / 100 });
  });
  return { partes: [...partes.values()], dentroDoMei: centavos.dentroDoMei / 100, foraDoMei: centavos.foraDoMei / 100, aConferir: centavos.aConferir / 100 };
};

/** Identifica um aviso: mesmo serviço com o mesmo motivo. Motivo novo gera aviso novo. */
export const chaveAviso = (d: DescricaoTecnica): string | null =>
  d.status === 'OK' || d.motivos.includes('SEM_MODELO') ? null : `${d.modeloId ?? '-'}:${d.motivos.join('+') || d.status}`;

/** No caixa, cada aviso aparece uma vez por conta. Não altera status nem CNAE. */
export const deveAvisar = (d: DescricaoTecnica, avisosVistos: string[]): boolean => {
  const chave = chaveAviso(d);
  return chave !== null && !avisosVistos.includes(chave);
};
