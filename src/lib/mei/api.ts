import { supabase } from '@/lib/supabase';
import type { DasMes, DescricaoSalva, ItemNF, MeiConfig, ModeloServico, NotaFiscal, ParametrosAnoBanco, Ref } from './tipos';

const uid = async () => {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user?.id) throw new Error('Usuário não autenticado. Faça login para continuar.');
  return user.id;
};
const falhar = <T,>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw r.error; return r.data; };
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));

const CAMPOS: Record<keyof MeiConfig, string> = {
  cnpj: 'cnpj', dataAbertura: 'data_abertura', ocupacoes: 'ocupacoes', contaPadrao: 'conta_padrao',
  percentualIsencao: 'percentual_isencao', modelosConfirmados: 'modelos_confirmados', avisosVistos: 'avisos_vistos',
  documentoPf: 'documento_pf', dasValor: 'das_valor', inicioControle: 'inicio_controle'
};
const mapConfig = (r: any): MeiConfig => ({
  cnpj: r.cnpj, dataAbertura: r.data_abertura, ocupacoes: r.ocupacoes ?? [], contaPadrao: r.conta_padrao,
  percentualIsencao: Number(r.percentual_isencao), modelosConfirmados: r.modelos_confirmados ?? [],
  avisosVistos: r.avisos_vistos ?? [], documentoPf: r.documento_pf, dasValor: num(r.das_valor), inicioControle: r.inicio_controle
});

export const BALDE = 'comprovantes';

export const meiApi = {
  async config(): Promise<MeiConfig | null> {
    const r = falhar(await supabase.from('mei_config').select('*').eq('user_id', await uid()).maybeSingle());
    return r ? mapConfig(r) : null;
  },
  async salvarConfig(patch: Partial<MeiConfig>): Promise<MeiConfig> {
    const linha: Record<string, unknown> = { user_id: await uid(), updated_at: new Date().toISOString() };
    (Object.keys(patch) as (keyof MeiConfig)[]).forEach(k => { linha[CAMPOS[k]] = patch[k]; });
    return mapConfig(falhar(await supabase.from('mei_config').upsert(linha, { onConflict: 'user_id' }).select().single()));
  },
  async parametros(): Promise<ParametrosAnoBanco[]> {
    return falhar(await supabase.from('mei_parametros_ano').select('*').order('ano'))!.map((p: any) => ({
      ano: p.ano, tetoAnual: Number(p.teto_anual), tetoMensalAbertura: Number(p.teto_mensal_abertura),
      toleranciaPct: Number(p.tolerancia_pct), dasServicos: num(p.das_servicos), confirmado: p.confirmado
    }));
  },
  async modelos(): Promise<ModeloServico[]> {
    return falhar(await supabase.from('mei_service_templates').select('*'))!.map((m: any) => ({
      id: m.id, nome: m.nome, descricao: m.descricao, descricaoPreparo: m.descricao_preparo, cnae: m.cnae, motivo: m.motivo,
      natureza: m.natureza, termos: m.termos, contexto: m.contexto, verificarOcupacao: m.verificar_ocupacao,
      confirmarSempre: m.confirmar_sempre, ativo: m.ativo
    }));
  },
  async notas(): Promise<NotaFiscal[]> {
    return falhar(await supabase.from('mei_notas_fiscais').select('*, mei_nf_itens(*)').eq('user_id', await uid())
      .order('data_emissao', { ascending: false }))!.map((n: any) => ({
        id: n.id, numero: n.numero, chave: n.chave, dataEmissao: n.data_emissao, valor: Number(n.valor), tomadorTipo: n.tomador_tipo,
        consolidada: n.consolidada, descricao: n.descricao, cnae: n.cnae, pdfPath: n.pdf_path, canceladaEm: n.cancelada_em,
        itens: (n.mei_nf_itens ?? []).map((i: any) => ({ invoiceId: i.invoice_id, taskId: i.task_id, transactionId: i.transaction_id, valor: Number(i.valor) }))
      }));
  },
  async salvarNota(nf: Omit<NotaFiscal, 'id' | 'itens' | 'canceladaEm'>, itens: ItemNF[]) {
    falhar(await supabase.rpc('mei_salvar_nf', {
      p_nf: { numero: nf.numero, chave: nf.chave, data_emissao: nf.dataEmissao, valor: nf.valor, tomador_tipo: nf.tomadorTipo,
        consolidada: nf.consolidada, descricao: nf.descricao, cnae: nf.cnae, pdf_path: nf.pdfPath },
      p_itens: itens.map(i => ({ invoice_id: i.invoiceId, task_id: i.taskId, transaction_id: i.transactionId, valor: i.valor }))
    }));
  },
  async cancelarNota(id: string, data: string) {
    falhar(await supabase.from('mei_notas_fiscais').update({ cancelada_em: data }).eq('id', id).eq('user_id', await uid()));
  },
  async das(): Promise<DasMes[]> {
    return falhar(await supabase.from('mei_das').select('*').eq('user_id', await uid()))!.map((d: any) => ({
      competencia: d.competencia.slice(0, 7), vencimento: d.vencimento, valor: Number(d.valor), pagoEm: d.pago_em, comprovantePath: d.comprovante_path
    }));
  },
  async pagarDas(competencia: string, vencimento: string, valor: number, pagoEm: string, conta: string | null) {
    falhar(await supabase.rpc('mei_pagar_das', {
      p_competencia: `${competencia}-01`, p_vencimento: vencimento, p_valor: valor, p_pago_em: pagoEm, p_conta: conta
    }));
  },
  async anexarDas(competencia: string, path: string) {
    falhar(await supabase.from('mei_das').update({ comprovante_path: path }).eq('competencia', `${competencia}-01`).eq('user_id', await uid()));
  },
  async descricoes(): Promise<DescricaoSalva[]> {
    return falhar(await supabase.from('mei_descricoes').select('*').eq('user_id', await uid()))!.map((d: any) => ({
      invoiceId: d.invoice_id ?? undefined, taskId: d.task_id ?? undefined, transactionId: d.transaction_id ?? undefined,
      descricaoNota: d.descricao_nota, observacaoInterna: d.observacao_interna, cnae: d.cnae, templateId: d.template_id,
      auditStatus: d.audit_status, decisao: d.decisao, respostas: d.partes?.respostas ?? {}
    }));
  },
  async salvarDescricao(d: DescricaoSalva) {
    const [coluna, id] = referencia(d);
    falhar(await supabase.from('mei_descricoes').upsert({
      user_id: await uid(), [coluna]: id, template_id: d.templateId, descricao_nota: d.descricaoNota,
      observacao_interna: d.observacaoInterna, cnae: d.cnae, audit_status: d.auditStatus, decisao: d.decisao,
      partes: { respostas: d.respostas }, updated_at: new Date().toISOString()
    }, { onConflict: coluna }));
  },
  async enviarArquivo(arquivo: File): Promise<string> {
    if (arquivo.size > 10 * 1024 * 1024) throw new Error('O arquivo passa de 10 MB.');
    const ext = (arquivo.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '');
    const path = `${await uid()}/${crypto.randomUUID()}.${ext}`;
    falhar(await supabase.storage.from(BALDE).upload(path, arquivo, { contentType: arquivo.type }));
    return path;
  },
  async abrirArquivo(path: string) {
    const aba = window.open('', '_blank');
    const r = falhar(await supabase.storage.from(BALDE).createSignedUrl(path, 60, { download: path.endsWith('.xml') }));
    if (aba) { aba.opener = null; aba.location.href = r!.signedUrl; }
  },
  /** Apaga todos os arquivos da conta. Os registros saem em cascata; os arquivos não. */
  async apagarArquivos() {
    const pasta = await uid();
    for (;;) {
      const lista = falhar(await supabase.storage.from(BALDE).list(pasta, { limit: 100 }))!;
      if (!lista.length) return;
      const apagados = falhar(await supabase.storage.from(BALDE).remove(lista.map(f => `${pasta}/${f.name}`)))!;
      if (!apagados.length) throw new Error('Não foi possível apagar os arquivos da conta.');
    }
  }
};

export const referencia = (r: Ref): [string, string] =>
  r.invoiceId ? ['invoice_id', r.invoiceId] : r.taskId ? ['task_id', r.taskId] : ['transaction_id', r.transactionId!];
