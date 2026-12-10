import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Lock, ArrowRight, Loader2, AlertCircle } from 'lucide-react';
import AuthLayout from '@/features/auth/AuthLayout';
import { useAuth } from '@/context/AuthContext';
import SystemLoader from '@/components/common/SystemLoader';

const inputCls = 'w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all';

// Aberta pelo link do e-mail "esqueci a senha": o Supabase já entra com uma sessão temporária.
const ResetPassword: React.FC = () => {
    const { user, isLoading, updatePassword } = useAuth();
    const navigate = useNavigate();
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    if (isLoading) return <SystemLoader message="Validando link..." />;

    if (!user) {
        return (
            <AuthLayout title="Link inválido ou expirado" subtitle="Peça um novo link para criar sua senha.">
                <div className="text-center">
                    <Link to="/esqueci-senha" className="text-xs font-bold text-purple-400 hover:text-purple-300">Pedir novo link</Link>
                </div>
            </AuthLayout>
        );
    }

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (password.length < 8) { setError('A senha deve ter no mínimo 8 caracteres.'); return; }
        if (password !== confirm) { setError('As senhas não coincidem.'); return; }
        setLoading(true);
        try {
            await updatePassword(password);
            navigate('/dashboard', { replace: true });
        } catch (err: any) {
            setError(err?.message?.includes('different from the old')
                ? 'A nova senha precisa ser diferente da anterior.'
                : 'Não foi possível salvar a senha. Peça um novo link.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthLayout title="Criar nova senha" subtitle={`Conta: ${user.email}`}>
            <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                    <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-xs flex items-center gap-2">
                        <AlertCircle size={16} /> {error}
                    </div>
                )}
                {[{ label: 'Nova senha', value: password, set: setPassword }, { label: 'Confirmar senha', value: confirm, set: setConfirm }].map(f => (
                    <div key={f.label} className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">{f.label}</label>
                        <div className="relative group">
                            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                            <input type="password" value={f.value} onChange={e => f.set(e.target.value)} placeholder="••••••••" className={inputCls} required autoComplete="new-password" />
                        </div>
                    </div>
                ))}
                <button type="submit" disabled={loading} className="w-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-3.5 rounded-xl transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70 uppercase tracking-wide text-xs">
                    {loading ? <Loader2 size={18} className="animate-spin" /> : <>Salvar senha <ArrowRight size={18} /></>}
                </button>
            </form>
        </AuthLayout>
    );
};

export default ResetPassword;
