import React, { useState } from 'react';
import { errorMessage, notify } from '@/context/ToastContext';
import { meiApi } from '@/lib/mei/api';
import { cnpjValido, limparDocumento } from '@/lib/mei/documento';
import { CONFIG_PADRAO, CONTAS, OCUPACOES_CONHECIDAS, type MeiConfig } from '@/lib/mei/tipos';
import { publicarMeiConfig } from './useMeiConfig';
import { campo, cartao, primario, rotulo } from './ui';

const Configurar: React.FC<{ config: MeiConfig | null; onSalvo: () => void }> = ({ config, onSalvo }) => {
  const [f, setF] = useState<MeiConfig>(config ?? CONFIG_PADRAO);
  const [salvando, setSalvando] = useState(false);
  const set = <K extends keyof MeiConfig>(k: K, v: MeiConfig[K]) => setF(a => ({ ...a, [k]: v }));

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    const cnpj = f.cnpj ? limparDocumento(f.cnpj) : null;
    if (cnpj && !cnpjValido(cnpj)) return notify.error('CNPJ inválido. Confira os dígitos.');
    setSalvando(true);
    try {
      const { modelosConfirmados, avisosVistos, ...dados } = f; // respostas do caixa não são sobrescritas aqui
      publicarMeiConfig(await meiApi.salvarConfig({ ...dados, cnpj }));
      notify.success('Configuração do MEI salva.');
      onSalvo();
    } catch (err) {
      notify.error(errorMessage(err));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <form onSubmit={salvar} className={`${cartao} space-y-5 max-w-2xl`}>
      <div>
        <h2 className="text-base font-bold text-white">{config ? 'Dados do MEI' : 'Primeiro uso'}</h2>
        <p className="text-xs text-slate-400 mt-1">Use os dados do seu certificado do MEI (CCMEI).</p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <label><span className={rotulo}>CNPJ</span>
          <input className={campo} value={f.cnpj ?? ''} onChange={e => set('cnpj', e.target.value || null)} placeholder="00.000.000/0001-00" /></label>
        <label><span className={rotulo}>Data de abertura</span>
          <input type="date" className={campo} value={f.dataAbertura ?? ''} onChange={e => set('dataAbertura', e.target.value || null)} /></label>
        <label><span className={rotulo}>Conta que recebe os trabalhos</span>
          <select className={campo} value={f.contaPadrao ?? ''} onChange={e => set('contaPadrao', (e.target.value || null) as MeiConfig['contaPadrao'])}>
            <option value="">Não preencher</option>
            {CONTAS.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select></label>
        <label><span className={rotulo}>Valor mensal do DAS (R$)</span>
          <input type="number" step="0.01" min="0" className={campo} value={f.dasValor ?? ''} onChange={e => set('dasValor', e.target.value ? Number(e.target.value) : null)} /></label>
        <label><span className={rotulo}>Clientes pessoa física (a partir de 2027)</span>
          <select className={campo} value={f.documentoPf} onChange={e => set('documentoPf', e.target.value as MeiConfig['documentoPf'])}>
            <option value="consolidada">Uma nota por mês, somando todos</option>
            <option value="individual">Uma nota por cliente</option>
            <option value="dasn">Usar a declaração anual (DASN)</option>
          </select></label>
        <label><span className={rotulo}>Controlar a partir de</span>
          <input type="date" required className={campo} value={f.inicioControle} onChange={e => set('inicioControle', e.target.value)} /></label>
      </div>
      <fieldset>
        <legend className={rotulo}>Ocupações que aparecem no seu CCMEI</legend>
        <div className="grid sm:grid-cols-2 gap-2">
          {OCUPACOES_CONHECIDAS.map(o => (
            <label key={o.cnae} className="flex items-start gap-2 text-xs text-slate-300 bg-slate-800 border border-slate-700 rounded-xl p-2.5 cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={f.ocupacoes.some(x => x.cnae === o.cnae)}
                onChange={e => set('ocupacoes', e.target.checked ? [...f.ocupacoes, o] : f.ocupacoes.filter(x => x.cnae !== o.cnae))} />
              <span><strong className="text-white">{o.nome}</strong><br />{o.cnae}</span>
            </label>
          ))}
        </div>
        <p className="text-xs text-slate-500 mt-2">Marque só o que está no certificado. Criação de design não é coberta por nenhuma delas.</p>
      </fieldset>
      <button disabled={salvando} className={primario}>{salvando ? 'Salvando...' : 'Salvar'}</button>
    </form>
  );
};

export default Configurar;
