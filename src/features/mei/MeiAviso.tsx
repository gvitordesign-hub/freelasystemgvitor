import React, { useEffect, useState } from 'react';
import { Info, X } from 'lucide-react';
import { errorMessage, notify } from '@/context/ToastContext';
import { ouvirAvisos, responderAviso, type Aviso } from './registrar';
import { campo, primario, secundario } from './ui';

/** Cartão curto que aparece depois do lançamento já salvo. Fechar sem responder não perde nada. */
const MeiAviso: React.FC = () => {
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [edicao, setEdicao] = useState<string | null>(null);
  useEffect(() => { ouvirAvisos(a => { setEdicao(null); setAviso(a); }); return () => ouvirAvisos(null); }, []);
  if (!aviso) return null;
  const { descricao: d } = aviso;

  const responder = async (decisao: 'aceita' | 'revisao_contabil') => {
    setSalvando(true);
    try {
      await responderAviso(aviso, decisao, edicao ?? undefined);
      setAviso(null);
    } catch (e) {
      notify.error(errorMessage(e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div role="status" className="fixed z-[205] bottom-20 lg:bottom-6 left-4 right-4 sm:right-auto sm:w-96 bg-slate-900 border border-amber-500/40 rounded-2xl p-4 shadow-2xl space-y-3">
      <div className="flex items-start gap-2">
        <Info size={16} className="text-amber-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-300 flex-1">{d.motivoCnae}{d.ocupacao ? ` (${d.ocupacao})` : ''}</p>
        <button onClick={() => setAviso(null)} aria-label="Fechar aviso" className="text-slate-500 hover:text-white cursor-pointer"><X size={16} /></button>
      </div>
      {edicao === null
        ? <p className="text-sm text-white">{d.descricaoNota}</p>
        : <textarea aria-label="Descrição da nota" rows={3} className={campo} value={edicao} onChange={e => setEdicao(e.target.value)} />}
      <div className="flex flex-col sm:flex-row gap-2">
        {edicao === null && <button disabled={salvando} onClick={() => responder('aceita')} className={primario}>Aceitar descrição técnica</button>}
        {edicao === null
          ? <button onClick={() => setEdicao(d.descricaoNota)} className={secundario}>Editar / marcar para revisão contábil</button>
          : <button disabled={salvando} onClick={() => responder('revisao_contabil')} className={primario}>Salvar para revisão contábil</button>}
      </div>
    </div>
  );
};

export default MeiAviso;
