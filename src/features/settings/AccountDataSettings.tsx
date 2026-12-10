import React, { useEffect, useState } from 'react';
import { Download, Trash2, Loader2, ShieldAlert, X } from 'lucide-react';
import { db } from '@/lib/database';
import { useAuth } from '@/context/AuthContext';
import { notify } from '@/context/ToastContext';

const CONFIRM_WORD = 'EXCLUIR';

/** Exportar os dados da conta e excluir a conta (LGPD). */
const AccountDataSettings: React.FC = () => {
  const { user, logout } = useAuth();
  const [isOwner, setIsOwner] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmText, setConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    db.account.plan().then(p => setIsOwner(p?.planId === 'owner')).catch(() => setIsOwner(false));
  }, []);

  const handleExport = async () => {
    setExporting(true);
    try {
      const data = await db.account.exportData();
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `briffy-meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify.success('Seus dados foram exportados.');
    } catch (e: any) {
      console.error('Export failed:', e);
      notify.error('Não foi possível exportar os dados. Tente novamente.');
    } finally {
      setExporting(false);
    }
  };

  const handleDelete = async () => {
    if (confirmText.trim().toUpperCase() !== CONFIRM_WORD) return;
    setDeleting(true);
    try {
      await db.account.deleteMine();
      notify.success('Sua conta foi excluída.');
      await logout();
    } catch (e: any) {
      console.error('Delete account failed:', e);
      notify.error(e?.message?.includes('OWNER_ACCOUNT_PROTECTED')
        ? 'A conta do dono do sistema não pode ser excluída por aqui.'
        : 'Não foi possível excluir a conta. Tente novamente.');
      setDeleting(false);
    }
  };

  return (
    <section className="bg-slate-900/50 border border-slate-800 p-8 rounded-3xl space-y-6 lg:col-span-2">
      <div>
        <h3 className="text-lg font-bold text-white flex items-center gap-3">
          <ShieldAlert className="text-rose-400" size={20} />
          Seus dados e sua conta
        </h3>
        <p className="text-xs text-slate-400 mt-1">Baixe uma cópia de tudo que está na sua conta ou exclua a conta de vez.</p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <button
          onClick={handleExport}
          disabled={exporting}
          className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-60 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
        >
          {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
          Exportar meus dados (.json)
        </button>

        {!isOwner && (
          <button
            onClick={() => { setConfirmOpen(true); setConfirmText(''); }}
            className="px-4 py-2.5 rounded-xl border border-rose-500/30 text-rose-400 hover:bg-rose-500/10 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <Trash2 size={14} />
            Excluir minha conta
          </button>
        )}
      </div>
      {isOwner && (
        <p className="text-[11px] text-slate-500">Esta é a conta do dono do sistema: ela não pode ser excluída por aqui.</p>
      )}

      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => !deleting && setConfirmOpen(false)}>
          <div className="bg-slate-900 border border-rose-500/30 rounded-3xl p-6 max-w-md w-full space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-3">
              <h4 className="text-base font-bold text-white">Excluir sua conta?</h4>
              <button onClick={() => setConfirmOpen(false)} disabled={deleting} className="text-slate-500 hover:text-white cursor-pointer"><X size={18} /></button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              A conta <strong className="text-white">{user?.email}</strong> e todos os dados dela (clientes, demandas, notas,
              lançamentos, orçamentos e configurações) serão apagados <strong className="text-rose-400">para sempre</strong>. Não dá para desfazer.
            </p>
            <button
              onClick={handleExport}
              disabled={exporting || deleting}
              className="text-xs font-bold text-purple-400 hover:text-purple-300 flex items-center gap-1.5 cursor-pointer"
            >
              {exporting ? <Loader2 size={12} className="animate-spin" /> : <Download size={12} />}
              Baixar uma cópia dos dados antes
            </button>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide">Digite {CONFIRM_WORD} para confirmar</label>
              <input
                value={confirmText}
                onChange={e => setConfirmText(e.target.value)}
                autoCapitalize="characters"
                className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-2.5 px-3 text-sm text-slate-200 uppercase focus:outline-none focus:border-rose-500/50"
              />
            </div>
            <button
              onClick={handleDelete}
              disabled={deleting || confirmText.trim().toUpperCase() !== CONFIRM_WORD}
              className="w-full px-4 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              Excluir conta para sempre
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

export default AccountDataSettings;
