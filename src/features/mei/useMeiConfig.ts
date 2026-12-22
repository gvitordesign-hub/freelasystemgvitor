import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { meiApi } from '@/lib/mei/api';
import type { MeiConfig } from '@/lib/mei/tipos';

// Uma busca só para o app todo; `null` = conta sem o módulo configurado
let cache: MeiConfig | null = null;
let pedido: Promise<MeiConfig | null> | null = null;
let dono: string | undefined;
const ouvintes = new Set<(c: MeiConfig | null) => void>();

export const publicarMeiConfig = (c: MeiConfig | null) => {
  cache = c;
  pedido = Promise.resolve(c);
  ouvintes.forEach(f => f(c));
};

export const obterMeiConfig = (): Promise<MeiConfig | null> => {
  pedido ??= meiApi.config().then(c => { publicarMeiConfig(c); return c; }).catch(e => { pedido = null; throw e; });
  return pedido;
};

// Trocou de conta: esquece a configuração da anterior
supabase.auth.onAuthStateChange((_e, sessao) => {
  if (sessao?.user.id === dono) return;
  const primeira = dono === undefined;
  dono = sessao?.user.id;
  if (primeira) return;
  cache = null;
  pedido = null;
  ouvintes.forEach(f => f(null));
});

export const useMeiConfig = () => {
  const [config, setConfig] = useState(cache);
  useEffect(() => {
    ouvintes.add(setConfig);
    obterMeiConfig().then(setConfig).catch(e => console.error('MEI config:', e));
    return () => { ouvintes.delete(setConfig); };
  }, []);
  return config;
};
