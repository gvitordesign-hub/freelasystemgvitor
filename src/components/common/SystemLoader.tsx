import React from 'react';
import BriffyLogo from '@/components/brand/BriffyLogo';

interface SystemLoaderProps {
  message?: string;
  submessage?: string;
  fullScreen?: boolean;
  compact?: boolean;
}

// Carregamento calmo, sem brilho: logo + barra fina em terracota (Manual Briffy)
export const SystemLoader: React.FC<SystemLoaderProps> = ({
  message = 'Carregando...',
  submessage,
  fullScreen = true,
  compact = false,
}) => {
  if (compact) {
    return (
      <div className="flex flex-col items-center justify-center p-8 select-none" role="status" aria-label={message}>
        <BriffyLogo symbolOnly className="w-9 h-9 mb-3 animate-pulse" />
        <p className="text-xs font-medium text-slate-400">{message}</p>
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center justify-center gap-5 select-none ${
        fullScreen ? 'fixed inset-0 min-h-screen z-[9999] bg-[#141312]' : 'w-full py-16'
      }`}
      aria-label={message}
      role="status"
    >
      <BriffyLogo className="w-40 h-auto" />

      <div className="w-36 h-[3px] bg-slate-800 rounded-sm overflow-hidden relative">
        <div className="absolute inset-y-0 w-2/5 bg-terracotta-500 rounded-sm animate-loader-bar" />
      </div>

      <div className="text-center">
        <p className="text-xs font-medium text-slate-400">{message}</p>
        {submessage && <p className="text-[11px] text-slate-500 mt-1">{submessage}</p>}
      </div>
    </div>
  );
};

export default SystemLoader;
