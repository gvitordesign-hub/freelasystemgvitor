import React, { useState } from 'react';
import { ArrowRight, ArrowLeft, Check, Loader2, Store, Wallet, Rocket } from 'lucide-react';
import { UserStats } from '@/types';
import { APP_NAME } from '@/config/brand';

interface OnboardingModalProps {
  stats: UserStats;
  accountName?: string;
  onFinish: (data: Partial<UserStats>) => Promise<void>;
  /** Fecha só nesta sessão (volta a aparecer no próximo acesso). */
  onSkip: () => void;
}

const inputCls = 'w-full bg-slate-950/60 border border-slate-700/60 rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:border-purple-500/60 focus:ring-1 focus:ring-purple-500/40 placeholder:text-slate-600';
const labelCls = 'block text-[11px] font-bold text-slate-400 uppercase tracking-wide mb-1.5';

// Valores de exemplo antigos não contam como preenchidos
const cleanName = (n?: string) => (n && !['G-Vitor Admin', 'Administrador'].includes(n.trim()) ? n.trim() : '');

/** Primeiros passos de uma conta nova: marca, recebimento e meta. Tudo pode ser mudado depois em Configurações. */
const OnboardingModal: React.FC<OnboardingModalProps> = ({ stats, accountName, onFinish, onSkip }) => {
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    businessName: stats.businessName || '',
    name: cleanName(stats.name) || cleanName(accountName) || '',
    whatsapp: stats.whatsapp && stats.whatsapp !== '5511999999999' ? stats.whatsapp : '',
    pixKey: stats.pixKey || '',
    monthlyGoal: stats.monthlyGoal ? String(stats.monthlyGoal) : '',
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm(f => ({ ...f, [k]: e.target.value }));

  const steps = [
    { icon: Store, title: 'Sua marca', subtitle: 'Aparece nas notas, orçamentos e relatórios que você envia aos clientes.' },
    { icon: Wallet, title: 'Recebimentos', subtitle: 'Usado nas cobranças por WhatsApp e no PDF da nota.' },
    { icon: Rocket, title: 'Tudo pronto', subtitle: 'Seu painel já está preparado.' },
  ];

  const next = () => {
    setError('');
    if (step === 0 && !form.businessName.trim()) {
      setError('Informe o nome da sua marca ou estúdio.');
      return;
    }
    setStep(s => Math.min(s + 1, steps.length - 1));
  };

  const finish = async () => {
    setSaving(true);
    setError('');
    try {
      const goal = parseFloat(form.monthlyGoal.replace(/\./g, '').replace(',', '.'));
      await onFinish({
        businessName: form.businessName.trim(),
        name: form.name.trim() || undefined,
        whatsapp: form.whatsapp.trim() || undefined,
        pixKey: form.pixKey.trim() || undefined,
        ...(Number.isFinite(goal) && goal > 0 ? { monthlyGoal: goal } : {}),
        onboardedAt: new Date().toISOString(),
      });
    } catch {
      setError('Não foi possível salvar. Verifique a internet e tente de novo.');
      setSaving(false);
    }
  };

  const Current = steps[step];

  return (
    <div className="fixed inset-0 z-[200] bg-slate-950/90 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="w-full sm:max-w-md bg-slate-900 border border-slate-800 rounded-t-3xl sm:rounded-3xl p-6 sm:p-8 shadow-2xl max-h-[92vh] overflow-y-auto">
        <div className="flex items-center gap-2 mb-6" aria-hidden="true">
          {steps.map((_, i) => (
            <div key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${i <= step ? 'bg-purple-500' : 'bg-slate-800'}`} />
          ))}
        </div>

        <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-4">
          <Current.icon size={22} />
        </div>
        {step === 0 && <p className="text-xs font-bold text-purple-400 uppercase tracking-wide mb-1">Bem-vindo ao {APP_NAME}</p>}
        <h2 id="onboarding-title" className="text-xl font-black text-white tracking-tight">{Current.title}</h2>
        <p className="text-sm text-slate-400 mt-1 mb-6">{Current.subtitle}</p>

        {step === 0 && (
          <div className="space-y-4">
            <div>
              <label className={labelCls} htmlFor="ob-business">Nome da marca / estúdio *</label>
              <input id="ob-business" className={inputCls} value={form.businessName} onChange={set('businessName')} placeholder="Ex.: Studio Aurora" autoFocus />
            </div>
            <div>
              <label className={labelCls} htmlFor="ob-name">Seu nome</label>
              <input id="ob-name" className={inputCls} value={form.name} onChange={set('name')} placeholder="Como quer ser chamado" />
            </div>
            <div>
              <label className={labelCls} htmlFor="ob-whats">WhatsApp</label>
              <input id="ob-whats" className={inputCls} value={form.whatsapp} onChange={set('whatsapp')} placeholder="(11) 99999-9999" inputMode="tel" />
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className={labelCls} htmlFor="ob-pix">Chave PIX</label>
              <input id="ob-pix" className={inputCls} value={form.pixKey} onChange={set('pixKey')} placeholder="CPF, CNPJ, e-mail, telefone ou aleatória" />
            </div>
            <div>
              <label className={labelCls} htmlFor="ob-goal">Meta de faturamento mensal (R$)</label>
              <input id="ob-goal" className={inputCls} value={form.monthlyGoal} onChange={set('monthlyGoal')} placeholder="Ex.: 5000" inputMode="decimal" />
            </div>
          </div>
        )}

        {step === 2 && (
          <ul className="space-y-3 text-sm text-slate-300">
            {['Cadastre seu primeiro cliente na aba Clientes.', 'Crie uma demanda e acompanhe no Kanban.', 'Feche a nota do cliente e cobre pelo WhatsApp com o PIX.'].map(t => (
              <li key={t} className="flex gap-3"><Check size={18} className="text-emerald-400 shrink-0 mt-0.5" /> {t}</li>
            ))}
            <li className="text-xs text-slate-500 pt-2">Você pode alterar tudo isso depois em Configurações.</li>
          </ul>
        )}

        {error && <p className="text-xs text-rose-400 mt-4" role="alert">{error}</p>}

        {step === 0 && (
          <button type="button" onClick={onSkip} className="w-full mt-4 py-2 text-[11px] font-bold text-slate-500 hover:text-slate-300 uppercase tracking-wide">
            Fazer depois
          </button>
        )}

        <div className="flex gap-3 mt-8">
          {step > 0 && (
            <button type="button" onClick={() => setStep(s => s - 1)} disabled={saving} className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-black uppercase tracking-wide flex items-center gap-2 disabled:opacity-50">
              <ArrowLeft size={16} /> Voltar
            </button>
          )}
          {step < steps.length - 1 ? (
            <button type="button" onClick={next} className="flex-1 py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-black uppercase tracking-wide flex items-center justify-center gap-2">
              Continuar <ArrowRight size={16} />
            </button>
          ) : (
            <button type="button" onClick={finish} disabled={saving} className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wide flex items-center justify-center gap-2 disabled:opacity-70">
              {saving ? <Loader2 size={16} className="animate-spin" /> : <>Começar <Rocket size={16} /></>}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default OnboardingModal;
