import React, { useState } from 'react';
import { errorMessage, notify } from '@/context/ToastContext';
import { meiApi } from '@/lib/mei/api';
import { situacaoDas, situacaoTeto, tetoDoAno, projecaoAno, vencimentoDas } from '@/lib/mei/motor';
import { divisaoDoMei, resumoDoAno, type Dados } from '@/lib/mei/montar';
import type { DasMes, DescricaoSalva, MeiConfig, ModeloServico, NotaFiscal, ParametrosAnoBanco } from '@/lib/mei/tipos';
import { formatDateBR, getLocalDateString } from '@/utils/dateUtils';
import { brl, campo, cartao, mesBR, primario, secundario } from './ui';

interface Props {
  dados: Dados; config: MeiConfig; notas: NotaFiscal[]; modelos: ModeloServico[]; descricoes: DescricaoSalva[];
  parametros: ParametrosAnoBanco[]; das: DasMes[]; feriados: string[]; aClassificar: number;
  onIrClassificar: () => void; onRecarregar: () => void;
}

const Numero: React.FC<{ nome: string; valor: string; nota?: string; cor?: string }> = ({ nome, valor, nota, cor = 'text-white' }) => (
  <div>
    <p className="text-xs text-slate-400">{nome}</p>
    <p className={`text-xl sm:text-2xl font-bold tabular-nums ${cor}`}>{valor}</p>
    {nota && <p className="text-xs text-slate-500">{nota}</p>}
  </div>
);

const SITUACAO = {
  ok: ['Dentro do teto', 'text-emerald-400', 'bg-emerald-500'],
  atencao: ['Atenção: passou de 80% do teto', 'text-amber-400', 'bg-amber-500'],
  excedeu_ate_tolerancia: ['Teto excedido em até 20%: fale com o contador', 'text-rose-400', 'bg-rose-500'],
  excedeu_acima: ['Teto excedido em mais de 20%: fale com o contador agora', 'text-rose-400', 'bg-rose-500']
} as const;

const VisaoGeral: React.FC<Props> = p => {
  const hoje = getLocalDateString();
  const anoAtual = Number(hoje.slice(0, 4));
  const anos = p.parametros.map(x => x.ano);
  const [ano, setAno] = useState(anos.includes(anoAtual) ? anoAtual : anos[0]);
  const [pagando, setPagando] = useState<string | null>(null);
  const par = p.parametros.find(x => x.ano === ano);
  if (!par) return null;

  const r = resumoDoAno(p.dados, p.notas, p.config, ano);
  const div = divisaoDoMei(p.dados, p.notas, p.config, p.modelos, p.descricoes, ano);
  const teto = tetoDoAno(par, p.config.dataAbertura);
  const situacao = situacaoTeto(r.faturado, teto, par.toleranciaPct);
  const [texto, cor, barra] = SITUACAO[situacao];
  const escala = teto * (1 + par.toleranciaPct / 100) || 1;
  const projecao = ano === anoAtual ? projecaoAno(r.faturado, ano, hoje, p.config.dataAbertura) : null;

  // Competências do ano escolhido até o mês passado
  const feriados = new Set(p.feriados);
  const meses = Array.from({ length: 12 }, (_, i) => `${ano}-${String(i + 1).padStart(2, '0')}`)
    .filter(m => m < hoje.slice(0, 7) && m >= p.config.inicioControle.slice(0, 7)).reverse();
  const valorDas = p.config.dasValor ?? par.dasServicos;

  const pagar = async (competencia: string, vencimento: string) => {
    if (!valorDas) return notify.error('Informe o valor do DAS em Configurar.');
    setPagando(competencia);
    try {
      await meiApi.pagarDas(competencia, vencimento, valorDas, hoje, p.config.contaPadrao);
      notify.success('DAS marcado como pago e lançado no caixa.');
      p.onRecarregar();
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setPagando(null);
    }
  };

  const anexar = async (competencia: string, arquivo?: File) => {
    if (!arquivo) return;
    try {
      await meiApi.anexarDas(competencia, await meiApi.enviarArquivo(arquivo));
      p.onRecarregar();
    } catch (e) {
      notify.error(errorMessage(e, 'Não foi possível anexar.'));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <select aria-label="Ano" className={`${campo} !w-auto`} value={ano} onChange={e => setAno(Number(e.target.value))}>
          {anos.map(a => <option key={a} value={a}>{a}</option>)}
        </select>
        <span className="text-xs text-slate-500">Controle a partir de {formatDateBR(p.config.inicioControle)}</span>
      </div>

      {!p.config.dataAbertura && <p className="text-xs text-amber-400">Sem data de abertura: usando o teto cheio. Informe em Configurar.</p>}
      {!par.confirmado && <p className="text-xs text-amber-400">O teto de {ano} ainda depende do orçamento.</p>}

      <section className={`${cartao} space-y-4`}>
        <div className="grid sm:grid-cols-2 gap-4">
          <Numero nome="Teto consumido (bruto)" valor={brl(r.faturado)} nota={`de ${brl(teto)} (${teto ? Math.round(r.faturado / teto * 100) : 0}%)`} />
          <Numero nome="Sobra operacional" valor={brl(r.sobra)} nota="Recebido menos despesas e DAS" cor={r.sobra < 0 ? 'text-rose-400' : 'text-white'} />
        </div>
        <div>
          <div className="relative h-3 bg-slate-800 rounded-full overflow-hidden" role="img" aria-label={texto}>
            <div className={`h-full ${barra}`} style={{ width: `${Math.min(r.faturado / escala * 100, 100)}%` }} />
            <div className="absolute inset-y-0 w-px bg-slate-300" style={{ left: `${teto / escala * 100}%` }} />
          </div>
          <p className={`text-xs font-semibold mt-1.5 ${cor}`}>{texto}</p>
          {projecao !== null && <p className="text-xs text-slate-500">No ritmo atual, o ano fecha em {brl(projecao)}.</p>}
        </div>
        <p className="text-xs text-slate-500">O teto conta o trabalho entregue ou com nota fiscal, pago ou não. A sobra conta só o dinheiro que entrou.</p>
      </section>

      {p.aClassificar > 0 && (
        <button onClick={p.onIrClassificar} className={secundario}>{p.aClassificar} item(ns) para classificar</button>
      )}

      <section className={`${cartao} space-y-3`}>
        <h2 className="text-sm font-bold text-white">Dentro e fora do MEI em {ano}</h2>
        <div className="grid grid-cols-3 gap-3">
          <Numero nome="Dentro" valor={brl(div.dentro)} cor="text-emerald-400" />
          <Numero nome="A conferir" valor={brl(div.conferir)} cor="text-amber-400" />
          <Numero nome="Fora" valor={brl(div.fora)} cor="text-rose-400" />
        </div>
        <p className="text-xs text-slate-500">
          Os três somam no faturado e na declaração anual.{div.fora > 0 ? ' Há serviço fora das ocupações do MEI: leve este valor ao contador.' : ''}
        </p>
      </section>

      <section className={`${cartao} space-y-3`}>
        <h2 className="text-sm font-bold text-white">IRPF estimado</h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <Numero nome="Receita do MEI" valor={brl(r.faturado - r.servicoPf)} />
          <Numero nome="Despesas dedutíveis e DAS" valor={brl(r.dedutiveis)} />
          <Numero nome="Parcela isenta" valor={brl(r.irpf.isento)} />
          <Numero nome="Base tributável" valor={brl(r.irpf.tributavel)} />
        </div>
        {(r.servicoPf > 0 || r.outroRendimento > 0) && (
          <p className="text-xs text-amber-400">Revisar com o contador: serviço no CPF {brl(r.servicoPf)} e outros rendimentos {brl(r.outroRendimento)}.</p>
        )}
        {r.retiradas > 0 && <p className="text-xs text-slate-500">Retiradas para você no ano: {brl(r.retiradas)}.</p>}
        {r.semVinculo > 0 && <p className="text-xs text-amber-400">{brl(r.semVinculo)} em notas fiscais sem trabalho vinculado: confira se não está repetido.</p>}
      </section>

      <section className={`${cartao} space-y-2`}>
        <h2 className="text-sm font-bold text-white">DAS</h2>
        {!meses.length && <p className="text-xs text-slate-500">Nenhum mês vencido neste período.</p>}
        {meses.map(m => {
          const pago = p.das.find(d => d.competencia === m);
          const venc = pago?.vencimento ?? vencimentoDas(m, feriados);
          const s = situacaoDas(venc, pago?.pagoEm ?? null, hoje);
          return (
            <div key={m} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2 text-xs">
              <span className="text-slate-300">{mesBR(m)} · vence {formatDateBR(venc)} · {pago ? brl(pago.valor) : valorDas ? brl(valorDas) : 'valor não informado'}</span>
              <span className="flex items-center gap-2">
                <span className={s === 'PAGO' ? 'text-emerald-400' : s === 'ATRASADO' ? 'text-rose-400' : 'text-amber-400'}>
                  {s === 'PAGO' ? 'Pago' : s === 'ATRASADO' ? 'Atrasado' : 'Pendente'}
                </span>
                {s !== 'PAGO' && <button disabled={pagando === m} onClick={() => pagar(m, venc)} className={primario}>Marcar como pago</button>}
                {pago?.comprovantePath && <button onClick={() => meiApi.abrirArquivo(pago.comprovantePath!).catch(e => notify.error(errorMessage(e)))} className={secundario}>Comprovante</button>}
                {pago && !pago.comprovantePath && (
                  <label className={secundario}>Anexar<input type="file" accept="application/pdf,image/*" className="sr-only" onChange={e => anexar(m, e.target.files?.[0])} /></label>
                )}
              </span>
            </div>
          );
        })}
      </section>
    </div>
  );
};

export default VisaoGeral;
