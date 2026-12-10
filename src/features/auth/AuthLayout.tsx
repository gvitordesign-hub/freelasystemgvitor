
import React, { ReactNode } from 'react';
import { APP_NAME } from '@/config/brand';
import BriffyLogo from '@/components/brand/BriffyLogo';

interface AuthLayoutProps {
    children: ReactNode;
    title: string;
    subtitle: string;
}

const AuthLayout: React.FC<AuthLayoutProps> = ({ children, title, subtitle }) => {
    return (
        <div className="min-h-screen bg-[#141312] text-slate-50 flex items-center justify-center p-4 relative overflow-hidden">
            {/* Background Effects */}
            <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none z-0">
                <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-600/10 rounded-full blur-[120px]" />
                <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-600/10 rounded-full blur-[120px]" />
                <div className="absolute top-[20%] right-[10%] w-[20%] h-[20%] bg-emerald-500/5 rounded-full blur-[80px]" />
            </div>

            <div className="w-full max-w-md relative z-10 animate-reveal">
                <div className="text-center mb-8">
                    <div className="flex items-center justify-center mb-6">
                        <BriffyLogo className="h-11 w-auto" title={APP_NAME} />
                    </div>
                    <h1 className="text-2xl font-bold text-white tracking-tight">{title}</h1>
                    <p className="text-sm text-slate-500 mt-2">{subtitle}</p>
                </div>

                <div className="bg-slate-900/50 backdrop-blur-xl border border-slate-800/60 p-6 md:p-8 rounded-[2rem] shadow-2xl relative group hover:border-purple-500/20 transition-all duration-300">
                    {children}
                </div>

                <div className="mt-8 flex justify-center gap-6 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
                    <span className="text-purple-400/80">{APP_NAME}</span>
                </div>
            </div>
        </div>
    );
};

export default AuthLayout;
