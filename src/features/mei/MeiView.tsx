import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { db } from '@/lib/database';
import type { Dados } from '@/lib/mei/montar';
import type { DasMes, DescricaoSalva, MeiConfig, ModeloServico, NotaFiscal, ParametrosAnoBanco } from '@/lib/mei/tipos';
import type { Holiday } from '@/types';
import { publicarMeiConfig } from './useMeiConfig';
import VisaoGeral from './VisaoGeral';
import Classificar from './Classificar';
import NotasFiscais from './NotasFiscais';
import Configurar from './Configurar';
import { primario, secundario } from './ui';

interface Props { dados: Dados; feriados: Holiday[]; onRecarregar: () => void }
interface Modulo {
  config: MeiConfig | null; parametros: ParametrosAnoBanco[]; modelos: ModeloServico[];
  notas: NotaFiscal[]; das: DasMes[]; descricoes: DescricaoSalva[];
}
type Secao = 'geral' | 'classificar' | 'notas' | 'configurar';

const MeiView: React.FC<Props> = ({ dados, feriados, onRecarregar }) => {
  const [modulo, setModulo] = useState<Modulo | null>(null);
  const [erro, setErro] = useState(false);
  const [secao, setSecao] = useState<Secao>('geral');

  const carregar = useCallback(async () => {
    try {
      const [config, parametros, modelos, notas, das, descricoes] = await Promise.all([
        db.mei.config(), db.mei.parametros(), db.mei.modelos(), db.mei.notas(), db.mei.das(), db.mei.descricoes()
      ]);
      publicarMeiConfig(config);
      setModulo({ config, parametros, modelos, notas, das, descricoes });
      setErro(false);
    } catch (e) {
      console.error('MEI:', e);
      setErro(true);
    }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const recarregar = () => { carregar(); onRecarregar(); };

  if (erro && !modulo) return (
    <div className="p-6 space-y-3">
      <p className="text-sm text-rose-400">Não foi possível carregar o módulo MEI.</p>
      <button onClick={carregar} className={secundario}>Tentar de novo</button>
    </div>
  );
  if (!modulo) return <div className="p-10 flex justify-center text-slate-400"><Loader2 className="animate-spin" /></div>;

  const { config } = modulo;
  const desde = config?.inicioControle ?? '';
  const soltas = dados.transactions.filter(t => !t.taskId && !t.invoiceId && !t.natureza && t.date.slice(0, 10) >= desde);
  const comTrabalho = new Set([
    ...dados.tasks.filter(t => (t.date ?? '') >= desde).map(t => t.clientId),
    ...dados.invoices.filter(i => dados.tasks.some(t => t.invoiceId === i.id && (t.date ?? '') >= desde)).map(i => i.clientId)
  ]);
  const semTipo = dados.clients.filter(c => !c.tipo && comTrabalho.has(c.id)).sort((a, b) => a.name.localeCompare(b.name));
  const aClassificar = soltas.length + semTipo.length;

  const abas: [Secao, string][] = [
    ['geral', 'Visão geral'], ['classificar', `Classificar${aClassificar ? ` (${aClassificar})` : ''}`],
    ['notas', 'Notas fiscais'], ['configurar', 'Configurar']
  ];

  return (
    <div className="p-4 sm:p-6 space-y-4 max-w-5xl mx-auto">
      <header>
        <h1 className="text-xl font-bold text-white font-display">MEI</h1>
        <p className="text-xs text-slate-500">Ferramenta de organização e pré-cálculo. Não substitui contador nem a decisão da Receita Federal.</p>
      </header>

      {!config ? <Configurar config={null} onSalvo={recarregar} /> : (<>
        <nav className="flex flex-wrap gap-2" aria-label="Seções do MEI">
          {abas.map(([id, nome]) => <button key={id} onClick={() => setSecao(id)} aria-current={secao === id} className={secao === id ? primario : secundario}>{nome}</button>)}
        </nav>
        {secao === 'geral' && <VisaoGeral dados={dados} {...modulo} config={config} feriados={feriados.map(h => h.date)} aClassificar={aClassificar}
          onIrClassificar={() => setSecao('classificar')} onRecarregar={recarregar} />}
        {secao === 'classificar' && <Classificar transacoes={soltas} clientes={semTipo} onRecarregar={onRecarregar} />}
        {secao === 'notas' && <NotasFiscais dados={dados} {...modulo} config={config} onRecarregar={recarregar} />}
        {secao === 'configurar' && <Configurar config={config} onSalvo={recarregar} />}
      </>)}
    </div>
  );
};

export default MeiView;
