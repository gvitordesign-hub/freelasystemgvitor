import React, { useState } from 'react';
import { Copy, ExternalLink, X } from 'lucide-react';
import { errorMessage, notify } from '@/context/ToastContext';
import { meiApi } from '@/lib/mei/api';
import { limparProjeto, temJargao } from '@/lib/mei/descricao';
import { alvoDoItem, descreverOrigem, itensDaNota, itensSemNota, pendenciasDeDocumento, respostasSalvas, situacaoDaParte, type Dados, type Pendencia } from '@/lib/mei/montar';
import type { DescricaoSalva, MeiConfig, ModeloServico, NotaFiscal, Respostas } from '@/lib/mei/tipos';
import { formatDateBR, getLocalDateString } from '@/utils/dateUtils';
import { brl, campo, cartao, mesBR, primario, rotulo, secundario } from './ui';

const EMISSOR = 'https://www.gov.br/pt-br/servicos/emitir-nota-fiscal-de-servico-eletronica';
interface Props { dados: Dados; config: MeiConfig; notas: NotaFiscal[]; modelos: ModeloServico[]; descricoes: DescricaoSalva[]; onRecarregar: () => void }
interface Grupo { chave: string; nome: string; documento: string; tipo: 'PF' | 'PJ' | null; mes: string; consolidada: boolean; pendencias: Pendencia[] }

const copiar = (texto: string) => navigator.clipboard.writeText(texto).then(() => notify.success('Copiado.'), () => notify.error('Não foi possível copiar.'));

const Painel: React.FC<Props & { grupo: Grupo; onFechar: () => void }> = ({ grupo, onFechar, ...p }) => {
  const [respostas, setRespostas] = useState<Record<string, Respostas>>(() => respostasSalvas(p.descricoes));
  const partes = grupo.pendencias.flatMap(pen =>
    descreverOrigem({ ...pen.origem, itens: itensSemNota(pen) }, pen.centavos, grupo.mes, grupo.nome, p.config, p.modelos, respostas)
      .map(d => ({ ...d, pen })));
  const dentro = partes.filter(x => situacaoDaParte(x) === 'dentro');
  const resto = partes.filter(x => situacaoDaParte(x) !== 'dentro');
  const total = grupo.pendencias.reduce((s, x) => s + x.centavos, 0) / 100;
  const valorMei = dentro.reduce((s, x) => s + x.centavos, 0) / 100;
  const unicos = (l: string[]) => [...new Set(l)].join(' ');
  const descricaoMei = unicos((dentro.length ? dentro : partes).map(x => x.descricaoNota));
  const cnaes = [...new Set(dentro.map(x => x.cnae!))];

  const [form, setForm] = useState({ numero: '', chave: '', dataEmissao: getLocalDateString(), valor: '', descricao: '' });
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [salvando, setSalvando] = useState(false);
  const valorNota = form.valor ? Number(form.valor) : valorMei || total;
  const descricaoNota = form.descricao || descricaoMei;

  const responder = async (pen: Pendencia, itemId: string, texto: string, r: Respostas) => {
    const novas = { ...respostas, [itemId]: { ...respostas[itemId], ...r } };
    setRespostas(novas);
    try {
      const [d] = descreverOrigem({ ...pen.origem, itens: pen.origem.itens.filter(i => i.id === itemId) }, 0, grupo.mes, grupo.nome, p.config, p.modelos, novas);
      const ids = new Set(pen.origem.itens.map(i => i.id));
      await meiApi.salvarDescricao({
        ...pen.origem.ref, descricaoNota: d.descricaoNota, observacaoInterna: texto, cnae: d.cnae, templateId: d.modeloId,
        auditStatus: d.status, decisao: 'aceita', respostas: Object.fromEntries(Object.entries(novas).filter(([k]) => ids.has(k)))
      });
      p.onRecarregar();
    } catch (e) {
      notify.error(errorMessage(e));
    }
  };

  const registrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grupo.tipo) return notify.error('Marque o cliente como pessoa física ou empresa em Classificar.');
    setSalvando(true);
    try {
      const texto = temJargao(descricaoNota) ? limparProjeto(descricaoNota) : descricaoNota;
      const pdfPath = arquivo ? await meiApi.enviarArquivo(arquivo) : null;
      // A nota cobre primeiro as demandas que estão dentro do MEI
      const alvos = [...dentro, ...resto].map(x => ({ ref: alvoDoItem(x.pen.origem, x.itemId), centavos: x.centavos }));
      await meiApi.salvarNota({
        numero: form.numero.trim(), chave: form.chave.trim() || null, dataEmissao: form.dataEmissao, valor: valorNota,
        tomadorTipo: grupo.tipo, consolidada: grupo.consolidada, descricao: texto, cnae: cnaes.length === 1 ? cnaes[0] : null, pdfPath
      }, itensDaNota(alvos, valorNota));
      notify.success('Nota fiscal registrada.');
      p.onRecarregar();
      onFechar();
    } catch (err) {
      notify.error(errorMessage(err, 'Não foi possível registrar a nota.'));
    } finally {
      setSalvando(false);
    }
  };

  const campos: [string, string][] = [
    ['Cliente', grupo.nome], ['CPF/CNPJ', grupo.documento], ['Valor', (valorMei || total).toFixed(2).replace('.', ',')],
    ['Competência', mesBR(grupo.mes)], ['Descrição', descricaoMei], ['CNAE', cnaes.join(', ')]
  ];

  return (
    <div data-modal className="fixed inset-0 z-[200] bg-slate-950/90 overflow-y-auto p-3 sm:p-6">
      <div className={`${cartao} max-w-2xl mx-auto space-y-5`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-white">{grupo.nome} · {mesBR(grupo.mes)}</h2>
            <p className="text-xs text-slate-400">Total sem nota: {brl(total)} · dentro do MEI: {brl(valorMei)}</p>
          </div>
          <button onClick={onFechar} aria-label="Fechar" className="text-slate-400 hover:text-white cursor-pointer"><X size={20} /></button>
        </div>

        <section className="space-y-2">
          {partes.map((x, n) => {
            const s = situacaoDaParte(x);
            return (
              <div key={`${x.itemId}-${n}`} className="border-t border-slate-800 pt-2 text-xs space-y-1">
                <p className="text-slate-200">{x.texto} · <span className="tabular-nums">{brl(x.centavos / 100)}</span></p>
                <p className={s === 'dentro' ? 'text-emerald-400' : s === 'fora' ? 'text-rose-400' : 'text-amber-400'}>
                  {s === 'dentro' ? 'Dentro do MEI' : s === 'fora' ? 'Fora do MEI' : 'A conferir'}: {x.motivoCnae}{x.ocupacao ? ` (${x.ocupacao})` : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  {x.motivos.includes('CRIOU_OU_PREPAROU') && (<>
                    <span className="text-slate-400 self-center">Você criou a arte ou só preparou o arquivo?</span>
                    <button className={secundario} onClick={() => responder(x.pen, x.itemId, x.texto, { criouArte: true })}>Criei</button>
                    <button className={secundario} onClick={() => responder(x.pen, x.itemId, x.texto, { criouArte: false })}>Só preparei</button>
                  </>)}
                  {x.motivos.includes('CAPTACAO_A_CONFIRMAR') && (
                    <button className={secundario} onClick={() => responder(x.pen, x.itemId, x.texto, { captacaoConfirmada: true })}>Captei no local</button>
                  )}
                  <select aria-label={`Tipo de serviço de ${x.texto}`} className={`${campo} !w-auto`} value={x.modeloId ?? ''}
                    onChange={e => e.target.value && responder(x.pen, x.itemId, x.texto, { modeloId: e.target.value })}>
                    <option value="">Escolher tipo de serviço</option>
                    {p.modelos.filter(m => m.ativo).map(m => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </select>
                </div>
              </div>
            );
          })}
          {resto.length > 0 && <p className="text-xs text-slate-500">O que está fora do MEI ou a conferir não entra na nota preparada. Trate com o contador.</p>}
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-bold text-white">1. Copie e emita no site do governo</h3>
          {campos.map(([nome, valor]) => (
            <div key={nome} className="flex items-start justify-between gap-2 bg-slate-800 border border-slate-700 rounded-xl p-2.5">
              <span className="text-xs text-slate-400 shrink-0 w-24">{nome}</span>
              <span className={`text-xs flex-1 break-words ${valor ? 'text-white' : 'text-amber-400'}`}>{valor || 'falta preencher'}</span>
              {valor && <button type="button" onClick={() => copiar(valor)} aria-label={`Copiar ${nome}`} className="text-slate-400 hover:text-white cursor-pointer"><Copy size={14} /></button>}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={secundario} onClick={() => copiar(campos.map(([n, v]) => `${n}: ${v || '-'}`).join('\n'))}><Copy size={14} />Copiar tudo</button>
            <a className={primario} href={EMISSOR} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />Abrir emissor do governo</a>
          </div>
        </section>

        <form onSubmit={registrar} className="space-y-3">
          <h3 className="text-sm font-bold text-white">2. Registre a nota emitida</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <label><span className={rotulo}>Número</span><input required className={campo} value={form.numero} onChange={e => setForm({ ...form, numero: e.target.value })} /></label>
            <label><span className={rotulo}>Data de emissão</span><input required type="date" className={campo} value={form.dataEmissao} onChange={e => setForm({ ...form, dataEmissao: e.target.value })} /></label>
            <label><span className={rotulo}>Valor da nota (R$)</span><input type="number" step="0.01" min="0.01" className={campo} placeholder={(valorMei || total).toFixed(2)} value={form.valor} onChange={e => setForm({ ...form, valor: e.target.value })} /></label>
            <label><span className={rotulo}>Chave de acesso (opcional)</span><input className={campo} value={form.chave} onChange={e => setForm({ ...form, chave: e.target.value })} /></label>
          </div>
          <label className="block"><span className={rotulo}>Descrição que saiu na nota</span>
            <textarea rows={3} className={campo} value={descricaoNota} onChange={e => setForm({ ...form, descricao: e.target.value })} /></label>
          <label className="block"><span className={rotulo}>PDF ou XML da nota (opcional)</span>
            <input type="file" accept="application/pdf,.xml,image/*" className="text-xs text-slate-300" onChange={e => setArquivo(e.target.files?.[0] ?? null)} /></label>
          <button disabled={salvando} className={primario}>{salvando ? 'Registrando...' : 'Registrar nota fiscal'}</button>
        </form>
      </div>
    </div>
  );
};

const NotasFiscais: React.FC<Props> = p => {
  const [aberto, setAberto] = useState<string | null>(null);
  const clientes = new Map(p.dados.clients.map(c => [c.id, c]));
  const grupos = new Map<string, Grupo>();
  pendenciasDeDocumento(p.dados, p.notas, p.config).forEach(pen => {
    if (pen.tipo === 'PF' && p.config.documentoPf === 'dasn') return;
    const c = pen.origem.clienteId ? clientes.get(pen.origem.clienteId) : undefined;
    const consolidada = pen.tipo === 'PF' && p.config.documentoPf === 'consolidada';
    const chave = `${consolidada ? 'pf' : c?.id ?? pen.origem.chave}:${pen.mes}`;
    const g = grupos.get(chave) ?? {
      chave, mes: pen.mes, tipo: pen.tipo, consolidada, pendencias: [],
      nome: consolidada ? 'Pessoas físicas (nota única)' : c?.company || c?.name || pen.origem.titulo,
      documento: consolidada ? '' : c?.documento ?? ''
    };
    g.pendencias.push(pen);
    grupos.set(chave, g);
  });
  const grupo = aberto ? grupos.get(aberto) : undefined;

  const cancelar = async (n: NotaFiscal) => {
    if (!window.confirm(`Marcar a nota ${n.numero} como cancelada? Cancele também no emissor do governo.`)) return;
    try {
      await meiApi.cancelarNota(n.id, getLocalDateString());
      p.onRecarregar();
    } catch (e) {
      notify.error(errorMessage(e));
    }
  };

  return (
    <div className="space-y-4">
      <section className={`${cartao} space-y-2`}>
        <h2 className="text-sm font-bold text-white">Trabalhos sem nota fiscal ({grupos.size})</h2>
        {!grupos.size && <p className="text-xs text-slate-500">Nenhum trabalho pendente de nota desde {formatDateBR(p.config.inicioControle)}.</p>}
        {[...grupos.values()].map(g => (
          <div key={g.chave} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
            <span className="text-sm text-slate-200">{mesBR(g.mes)} · {g.nome}
              {!g.tipo && <span className="text-xs text-amber-400"> · falta marcar PF ou PJ</span>}</span>
            <span className="flex items-center gap-3">
              <span className="text-sm text-white tabular-nums">{brl(g.pendencias.reduce((s, x) => s + x.centavos, 0) / 100)}</span>
              <button className={secundario} onClick={() => setAberto(g.chave)}>Preparar</button>
            </span>
          </div>
        ))}
      </section>

      <section className={`${cartao} space-y-2`}>
        <h2 className="text-sm font-bold text-white">Notas registradas ({p.notas.length})</h2>
        {p.notas.map(n => (
          <div key={n.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-xs">
            <span className={n.canceladaEm ? 'text-slate-500 line-through' : 'text-slate-200'}>Nº {n.numero} · {formatDateBR(n.dataEmissao)} · {brl(n.valor)}</span>
            <span className="flex gap-2">
              {n.pdfPath && <button className={secundario} onClick={() => meiApi.abrirArquivo(n.pdfPath!).catch(e => notify.error(errorMessage(e)))}>Arquivo</button>}
              {!n.canceladaEm && <button className={secundario} onClick={() => cancelar(n)}>Cancelar</button>}
            </span>
          </div>
        ))}
      </section>

      {grupo && <Painel key={grupo.chave} {...p} grupo={grupo} onFechar={() => setAberto(null)} />}
    </div>
  );
};

export default NotasFiscais;
