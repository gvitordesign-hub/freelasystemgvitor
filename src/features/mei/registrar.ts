import { meiApi } from '@/lib/mei/api';
import { chaveAviso, descreverServico, deveAvisar, escolherModelo, limparProjeto, temJargao, type DescricaoTecnica } from '@/lib/mei/descricao';
import type { DescricaoSalva, ModeloServico, Ref } from '@/lib/mei/tipos';
import { obterMeiConfig, publicarMeiConfig } from './useMeiConfig';

export interface Trabalho { ref: Ref; texto: string; categoria?: string; data: string; cliente?: string }
export interface Aviso { salva: DescricaoSalva; descricao: DescricaoTecnica }

let mostrar: ((a: Aviso) => void) | null = null;
export const ouvirAvisos = (f: typeof mostrar) => { mostrar = f; };

/** Grava a descrição técnica depois que o lançamento já foi salvo. Falha aqui nunca atrapalha o caixa. */
export const registrarTrabalho = async (t: Trabalho) => {
  try {
    const config = await obterMeiConfig();
    if (!config) return;
    const lista: ModeloServico[] = await meiApi.modelos();
    const texto = escolherModelo(t.texto, lista) ? t.texto : `${t.texto} ${t.categoria ?? ''}`.trim();
    const d = descreverServico({
      texto, cliente: t.cliente, competencia: t.data.slice(0, 7), modelos: lista,
      ocupacoes: config.ocupacoes, modelosConfirmados: config.modelosConfirmados
    });
    const avisar = deveAvisar(d, config.avisosVistos);
    // Silenciado vira "aceita", menos quando ainda falta uma resposta sobre o trabalho
    const falta = d.motivos.some(m => m === 'CRIOU_OU_PREPAROU' || m === 'CAPTACAO_A_CONFIRMAR' || m === 'SEM_MODELO');
    const salva: DescricaoSalva = {
      ...t.ref, descricaoNota: d.descricaoNota, observacaoInterna: t.texto, cnae: d.cnae, templateId: d.modeloId,
      auditStatus: d.status, decisao: avisar || falta ? 'pendente' : 'aceita', respostas: {}
    };
    await meiApi.salvarDescricao(salva);
    if (avisar) mostrar?.({ salva, descricao: d });
  } catch (e) {
    console.error('MEI: descrição não registrada', e);
  }
};

export const responderAviso = async ({ salva, descricao }: Aviso, decisao: 'aceita' | 'revisao_contabil', texto?: string) => {
  const config = await obterMeiConfig();
  if (!config) return;
  const chave = chaveAviso(descricao);
  const liberar = decisao === 'aceita' && !!descricao.modeloId && descricao.motivos.join() === 'CNAE_A_CONFIRMAR';
  publicarMeiConfig(await meiApi.salvarConfig({
    avisosVistos: chave ? [...new Set([...config.avisosVistos, chave])] : config.avisosVistos,
    modelosConfirmados: liberar ? [...new Set([...config.modelosConfirmados, descricao.modeloId!])] : config.modelosConfirmados
  }));
  const editado = texto?.trim();
  await meiApi.salvarDescricao({ ...salva, decisao,
    ...(editado ? { descricaoNota: temJargao(editado) ? limparProjeto(editado) : editado } : {}), ...(liberar ? { cnae: descricao.cnaeSugerido, auditStatus: 'OK' as const } : {}) });
};
