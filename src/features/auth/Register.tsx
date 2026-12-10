import React, { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import AuthLayout from '@/features/auth/AuthLayout';
import { User, Mail, Lock, Info, ArrowRight, Loader2, CheckCircle2, ShieldAlert, ShieldCheck, Shield, Ticket, MailCheck } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '@/lib/supabase';
import { calculatePasswordStrength, StrengthResult } from '@/utils/passwordStrength';

const Register: React.FC = () => {
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [confirmEmail, setConfirmEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [error, setError] = useState('');
    const [agreedToTerms, setAgreedToTerms] = useState(false);
    const [passwordStrength, setPasswordStrength] = useState<StrengthResult | null>(null);
    const [searchParams] = useSearchParams();
    const [inviteCode, setInviteCode] = useState(searchParams.get('convite') || '');
    const [signupMode, setSignupMode] = useState<'invite' | 'open' | 'closed'>('invite');
    const [isLoading, setIsLoading] = useState(false);
    const [sentToEmail, setSentToEmail] = useState('');
    const { register } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        supabase.rpc('signup_mode').then(({ data }) => {
            if (data === 'open' || data === 'closed' || data === 'invite') setSignupMode(data);
        });
    }, []);

    useEffect(() => {
        if (password) {
            setPasswordStrength(calculatePasswordStrength(password));
        } else {
            setPasswordStrength(null);
        }
    }, [password]);

    const getErrorMessage = (err: any) => {
        if (typeof err === 'string') return err;
        if (err?.message) {
            if (err.message.includes('User already registered')) return 'Este e-mail já está cadastrado.';
            if (err.message.includes('Database error saving new user')) return 'Não foi possível criar a conta: confira o código de convite.';
            if (err.message.toLowerCase().includes('signups not allowed')) return 'Os cadastros estão fechados no momento.';
            if (err.message.includes('rate limit')) return 'Muitas tentativas. Aguarde alguns minutos e tente de novo.';
            if (err.message.includes('Password should be')) return 'A senha não atende aos requisitos de segurança.';
            if (err.message.includes('invalid format')) return 'Formato de e-mail inválido.';
            return err.message;
        }
        return 'Falha no cadastro. Tente novamente.';
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');

        if (email !== confirmEmail) {
            setError('Os e-mails não coincidem.');
            return;
        }

        if (password !== confirmPassword) {
            setError('As senhas não coincidem.');
            return;
        }

        if (password.length < 8) {
            setError('A senha deve ter no mínimo 8 caracteres.');
            return;
        }

        if (!agreedToTerms) {
            setError('Você precisa concordar com os termos para continuar.');
            return;
        }

        setIsLoading(true);
        try {
            if (signupMode === 'closed') {
                setError('Os cadastros estão fechados no momento.');
                return;
            }
            if (signupMode === 'invite') {
                if (!inviteCode.trim()) {
                    setError('Informe o código de convite.');
                    return;
                }
                const { data: ok } = await supabase.rpc('check_invite', { p_code: inviteCode });
                if (!ok) {
                    setError('Código de convite inválido, expirado ou já utilizado.');
                    return;
                }
            }
            const { needsConfirmation } = await register(name, email, password, inviteCode);
            if (needsConfirmation) {
                setSentToEmail(email.trim().toLowerCase());
            } else {
                navigate('/dashboard');
            }
        } catch (err) {
            setError(getErrorMessage(err));
        } finally {
            setIsLoading(false);
        }
    };

    if (sentToEmail) {
        return (
            <AuthLayout title="Confirme seu e-mail" subtitle="Falta só um passo para ativar sua conta.">
                <div className="text-center space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                        <MailCheck size={26} />
                    </div>
                    <p className="text-sm text-slate-300 leading-relaxed">
                        Enviamos um link de confirmação para <strong className="text-white">{sentToEmail}</strong>.
                        Abra o e-mail e toque no link para entrar.
                    </p>
                    <p className="text-xs text-slate-500">Não chegou? Confira a caixa de spam.</p>
                    <Link to="/login" className="inline-block text-xs font-bold text-purple-400 hover:text-purple-300">Voltar para o login</Link>
                </div>
            </AuthLayout>
        );
    }

    return (
        <AuthLayout
            title="Criar sua conta"
            subtitle="Organize demandas, notas e recebimentos em um só lugar."
        >
            <form onSubmit={handleSubmit} className="space-y-4">
                {error && (
                    <div className="bg-red-500/10 border border-red-500/20 text-red-400 p-3 rounded-xl text-xs flex items-center gap-2 animate-shake">
                        <ShieldAlert size={16} />
                        {error}
                    </div>
                )}

                {signupMode === 'invite' && (
                    <div className="space-y-1">
                        <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">Código de convite</label>
                        <div className="relative group">
                            <Ticket className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                            <input
                                type="text"
                                value={inviteCode}
                                onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                                placeholder="Ex.: BRIFFY-AB12"
                                autoCapitalize="characters"
                                className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 uppercase tracking-wider focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all placeholder:text-slate-600 placeholder:normal-case placeholder:tracking-normal"
                                required
                            />
                        </div>
                        <p className="text-[11px] text-slate-500 mt-1 ml-1">Estamos em fase de testes: o acesso é por convite.</p>
                    </div>
                )}

                <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">Nome Completo</label>
                    <div className="relative group">
                        <User className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                        <input
                            type="text"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Como deseja ser chamado?"
                            className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all placeholder:text-slate-600"
                            required
                        />
                    </div>
                </div>

                <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">E-mail Profissional</label>
                    <div className="relative group">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="seu@email.com"
                            className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all placeholder:text-slate-600"
                            required
                        />
                    </div>
                </div>

                <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">Confirmar E-mail</label>
                    <div className="relative group">
                        <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                        <input
                            type="email"
                            value={confirmEmail}
                            onChange={(e) => setConfirmEmail(e.target.value)}
                            placeholder="Confirme seu e-mail"
                            className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all placeholder:text-slate-600"
                            required
                        />
                    </div>
                </div>

                <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">Senha</label>
                    <div className="relative group">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                        <input
                            type="password"
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all"
                            placeholder="••••••••"
                            required
                        />
                    </div>

                    {/* Password Strength Indicator */}
                    {password && passwordStrength && (
                        <div className="mt-2 space-y-1.5 px-1">
                            <div className="flex justify-between items-center text-[11px] font-bold uppercase tracking-wider">
                                <span className="text-slate-500 flex items-center gap-1">
                                    {passwordStrength.label === 'Forte' ? <ShieldCheck size={12} className="text-green-500" /> : <Shield size={12} />}
                                    Segurança: <span className={passwordStrength.label === 'Forte' ? 'text-green-500' : passwordStrength.label === 'Média' ? 'text-yellow-500' : 'text-red-500'}>{passwordStrength.label}</span>
                                </span>
                                <span className="text-slate-600">{Math.round((passwordStrength.score / 4) * 100)}%</span>
                            </div>
                            <div className="h-1 w-full bg-slate-800/50 rounded-full overflow-hidden flex gap-0.5">
                                {[1, 2, 3, 4].map((step) => (
                                    <div
                                        key={step}
                                        className={`h-full flex-1 transition-all duration-500 ${step <= passwordStrength.score ? passwordStrength.color : 'bg-slate-800'}`}
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                </div>

                <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-400 uppercase tracking-wide ml-1">Confirmar Senha</label>
                    <div className="relative group">
                        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 group-focus-within:text-purple-400 transition-colors" size={18} />
                        <input
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            className="w-full bg-slate-950/50 border border-slate-700/50 rounded-xl py-3 pl-10 pr-4 text-sm text-slate-200 focus:outline-none focus:border-purple-500/50 focus:ring-1 focus:ring-purple-500/50 transition-all"
                            placeholder="••••••••"
                            required
                        />
                    </div>
                    {password !== confirmPassword && confirmPassword.length > 0 && (
                        <p className="text-[11px] text-red-500 mt-1 ml-1 flex items-center gap-1">
                            <ShieldAlert size={10} /> As senhas não coincidem
                        </p>
                    )}
                    <p className="text-[11px] text-slate-500 mt-1 ml-1 flex items-center gap-1"><Info size={10} /> Mínimo de 8 caracteres com letras e números</p>
                </div>

                <div
                    className="flex items-start gap-2 ml-1 pt-2 cursor-pointer group"
                    onClick={() => setAgreedToTerms(!agreedToTerms)}
                >
                    <div className={`w-4 h-4 rounded border flex items-center justify-center transition-all mt-0.5 ${agreedToTerms ? 'bg-purple-500 border-purple-500' : 'border-slate-700 bg-slate-800/50 group-hover:border-purple-500/50'}`}>
                        {agreedToTerms && <CheckCircle2 size={10} className="text-white" />}
                    </div>
                    <span className="text-[11px] text-slate-400 select-none leading-tight">Eu concordo com os <a href="#" className="text-purple-400 hover:underline">Termos de Serviço</a> e <a href="#" className="text-purple-400 hover:underline">Políticas</a>.</span>
                </div>

                <button
                    type="submit"
                    disabled={isLoading}
                    className="w-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-3.5 rounded-xl transition-all shadow-lg shadow-purple-900/20 active:scale-[0.98] flex items-center justify-center gap-2 mt-4 disabled:opacity-70 disabled:cursor-not-allowed uppercase tracking-wide text-xs"
                >
                    {isLoading ? (
                        <Loader2 size={18} className="animate-spin" />
                    ) : (
                        <>
                            CRIAR CONTA <ArrowRight size={18} />
                        </>
                    )}
                </button>
            </form>

            <div className="mt-8 text-center">
                <p className="text-xs text-slate-500">
                    Já possui uma conta? <Link to="/login" className="text-purple-400 font-bold hover:text-purple-300 transition-colors">Fazer Login</Link>
                </p>
            </div>
        </AuthLayout>
    );
};

export default Register;
