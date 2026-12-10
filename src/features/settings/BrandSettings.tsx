import React, { useEffect, useState } from 'react';
import { Store, Crown } from 'lucide-react';
import { UserStats, AccountPlan } from '@/types';
import { db } from '@/lib/database';

interface BrandSettingsProps {
  stats: UserStats;
  onUpdateStats: (stats: Partial<UserStats>) => void;
}

const inputCls = 'w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-3 text-white focus:border-purple-500 outline-none';
const labelCls = 'block text-[11px] font-bold text-slate-500 uppercase tracking-wide mb-2';

/** Marca da conta (vai para notas, orçamentos e relatórios) e plano atual. Salva ao sair do campo. */
const BrandSettings: React.FC<BrandSettingsProps> = ({ stats, onUpdateStats }) => {
  const [form, setForm] = useState({
    businessName: stats.businessName || '',
    name: stats.name || '',
    whatsapp: stats.whatsapp || '',
    pixKey: stats.pixKey || '',
  });
  const [plan, setPlan] = useState<AccountPlan | null>(null);

  useEffect(() => {
    setForm({ businessName: stats.businessName || '', name: stats.name || '', whatsapp: stats.whatsapp || '', pixKey: stats.pixKey || '' });
  }, [stats.businessName, stats.name, stats.whatsapp, stats.pixKey]);

  useEffect(() => {
    db.account.plan().then(setPlan).catch(() => setPlan(null));
  }, []);

  const save = (key: keyof typeof form) => () => {
    const value = form[key].trim();
    if (value === ((stats[key] as string) || '')) return;
    if (key === 'businessName' && !value) {
      setForm(f => ({ ...f, businessName: stats.businessName || '' }));
      return;
    }
    onUpdateStats({ [key]: value } as Partial<UserStats>);
  };

  const field = (key: keyof typeof form, label: string, placeholder: string) => (
    <div>
      <label className={labelCls} htmlFor={`brand-${key}`}>{label}</label>
      <input
        id={`brand-${key}`}
        className={inputCls}
        value={form[key]}
        placeholder={placeholder}
        onChange={e => setForm(f => ({ ...f, [key]: e.target.value }))}
        onBlur={save(key)}
      />
    </div>
  );

  return (
    <section className="bg-slate-900/50 border border-slate-800 p-6 sm:p-8 rounded-3xl space-y-6 lg:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-bold text-white flex items-center gap-3">
          <Store className="text-purple-400" size={20} />
          Sua marca
        </h3>
        {plan && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-300 text-[11px] font-black uppercase tracking-wide">
            <Crown size={12} /> Plano {plan.planName}
          </span>
        )}
      </div>
      <p className="text-xs text-slate-500 -mt-3">Aparece nas notas, orçamentos e relatórios enviados aos seus clientes.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {field('businessName', 'Nome da marca / estúdio', 'Ex.: Studio Aurora')}
        {field('name', 'Seu nome', 'Como quer ser chamado')}
        {field('whatsapp', 'WhatsApp', '(11) 99999-9999')}
        {field('pixKey', 'Chave PIX', 'Usada nas cobranças')}
      </div>
    </section>
  );
};

export default BrandSettings;
