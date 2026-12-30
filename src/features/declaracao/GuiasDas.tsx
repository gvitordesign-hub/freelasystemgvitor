import React, { useState } from 'react';
import { PORTAIS, type GuiaDas } from '@/lib/mei';
import { getLocalDateString } from '@/utils/dateUtils';
import { botaoClaro, botaoEscuro, brl, campo, dataBr, escreverValor, lerValor, Portal, Secao } from './ui';

interface Props {
  ano: number;
  guias: GuiaDas[];
  /** atrasadas e a próxima a vencer, de qualquer ano */
  urgentes: GuiaDas[];
  valorPadrao: number | null;
  /** falso até o MEI existir: não há guia a pagar */
  ativo: boolean;
  erro: boolean;
  onPagar: (g: GuiaDas, valor: number, pagoEm: string) => Promise<boolean>;
}

const COR = { PAGO: ['Pago', 'text-emerald-400'], ATRASADO: ['Atrasado', 'text-rose-400'], PENDENTE: ['A vencer', 'text-slate-300'] } as const;

const GuiasDas: React.FC<Props> = ({ ano, guias, urgentes, valorPadrao, ativo, erro, onPagar }) => {
  const [aberta, setAberta] = useState('');
  const [valor, setValor] = useState('');
  const [dia, setDia] = useState('');
  const [salvando, setSalvando] = useState(false);

  const abrir = (g: GuiaDas) => { setAberta(g.competencia); setValor(escreverValor(valorPadrao)); setDia(getLocalDateString()); };
  const confirmar = async (g: GuiaDas) => {
    const v = lerValor(valor);
    if (!v || !dia) return;
    setSalvando(true);
    if (await onPagar(g, v, dia)) setAberta('');
    setSalvando(false);
  };
  const linha = (g: GuiaDas) => (
        <li key={g.competencia} className="border-t border-slate-800 py-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="text-sm text-slate-200 tabular-nums flex-1 min-w-[9rem]">{g.competencia.split('-').reverse().join('/')}
              <span className="block text-xs text-slate-500">{g.pago ? `${brl(g.pago.valor)} em ${dataBr(g.pago.pagoEm)}` : `Vence em ${dataBr(g.vencimento)}`}</span></p>
            <span className={`text-xs font-semibold ${COR[g.situacao][1]}`}>{COR[g.situacao][0]}</span>
            {!g.pago && aberta !== g.competencia && <button type="button" className={botaoEscuro} onClick={() => abrir(g)}>Já paguei</button>}
          </div>
          {aberta === g.competencia && !g.pago && (
            <form className="flex flex-wrap items-end gap-3 pt-2" onSubmit={e => { e.preventDefault(); confirmar(g); }}>
              <label className="text-xs text-slate-400">Valor pago
                <input inputMode="decimal" className={`${campo} block mt-1 w-28`} value={valor} onChange={e => setValor(e.target.value)} autoFocus /></label>
              <label className="text-xs text-slate-400">Pago em
                <input type="date" className={`${campo} block mt-1`} value={dia} onChange={e => setDia(e.target.value)} /></label>
              <button type="submit" className={botaoClaro} disabled={salvando || !lerValor(valor) || !dia}>{salvando ? 'Salvando' : 'Registrar'}</button>
              <button type="button" className={botaoEscuro} onClick={() => setAberta('')}>Cancelar</button>
              <p className="text-xs text-slate-500 w-full">Cria uma saída no Fluxo de Caixa. Para desfazer, exclua essa saída.</p>
            </form>
          )}
        </li>
  );
  const demais = guias.filter(g => !urgentes.some(u => u.competencia === g.competencia));

  return (
    <Secao id="das" titulo="Guia DAS" ajuda="Vence todo dia 20 (ou no próximo dia útil), mesmo sem faturar. O Briffy avisa em todas as telas a partir de 10 dias antes.">
      {!ativo ? <p className="text-sm text-slate-400">Os lembretes começam quando você marcar que é MEI e informar o mês de abertura.</p>
        : erro ? <p role="alert" className="text-sm text-rose-400">Não foi possível ler as guias pagas. Recarregue a página.</p> : (
        <>
          {urgentes.length ? <ul>{urgentes.map(linha)}</ul> : <p className="text-sm text-emerald-400">Nenhuma guia em aberto.</p>}
          {demais.length > 0 && <details><summary className="text-sm text-slate-200 cursor-pointer py-1">Outras guias de {ano} ({demais.length})</summary><ul>{demais.map(linha)}</ul></details>}
          <div className="flex flex-wrap gap-3">
            <Portal href={PORTAIS.das}>Gerar guia no site oficial</Portal>
          </div>
        </>
      )}
    </Secao>
  );
};

export default GuiasDas;
