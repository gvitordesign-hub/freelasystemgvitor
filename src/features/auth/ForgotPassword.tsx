import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, ArrowRight, Loader2, MailCheck, AlertCircle } from 'lucide-react';
import AuthLayout from '@/features/auth/AuthLayout';
import { useAuth } from '@/context/AuthContext';

const inputCls = 'w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all placeholder:text-slate-600';

const ForgotPassword: React.FC = () => {
    const { requestPasswordReset } = useAuth();
    const [email, setEmail] = useState('');
    const [sent, setSent] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        if (!email.trim()) { setError('Informe seu e-mail.'); return; }
        setLoading(true);
        try {
            await requestPasswordReset(email);
            setSent(true);
        } catch (err: any) {
            setError(err?.message?.includes('rate limit')
                ? 'Muitas tentativas. Aguarde alguns minutos e tente de novo.'
                : 'Não foi possível enviar o e-mail agora. Tente de novo.');
        } finally {
            setLoading(false);
        }
    };

    if (sent) {
        return (
            <AuthLayout title="Confira seu e-mail" subtitle="Enviamos o link para criar uma nova senha.">
                <div className="text-center space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                        <MailCheck size={26} />
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed">
                        Se existir uma conta com <strong className="text-white">{email.trim().toLowerCase()}</strong>, você vai receber um link em instantes.
                    </p>
                    <p className="text-xs text-slate-500">Não chegou? Confira a caixa de spam.</p>
                    <Link to="/login" className="inline-block text-xs font-bold text-purple-400 hover:text-purple-300">Voltar para o login</Link>
                </div>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout title="Esqueceu a senha?" subtitle="Informe seu e-mail e enviaremos um link para criar outra.">
            <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                    <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-xs flex items-center gap-2">
                        <AlertCircle size={16} /> {error}
                    </div>
                )}
                <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">E-mail</label>
                    <div className="relative group">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                        <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="seu@email.com" className={inputCls} required />
                    </div>
                </div>
                <button type="submit" disabled={loading} className="w-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-3.5 rounded-xl transition-all active:scale-[0.98] flex items-center justify-center gap-2 disabled:opacity-70 uppercase tracking-wide text-xs">
                    {loading ? <Loader2 size={18} className="animate-spin" /> : <>Enviar link <ArrowRight size={18} /></>}
                </button>
            </form>
            <div className="mt-8 text-center">
                <Link to="/login" className="text-xs font-bold text-purple-400 hover:text-purple-300">Voltar para o login</Link>
            </div>
        </AuthLayout>
    );
};

export default ForgotPassword;
