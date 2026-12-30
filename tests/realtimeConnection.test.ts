import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepConnected } from '@/lib/realtimeConnection';

describe('conexão em tempo real', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  // como no Supabase: fechar um canal avisa CLOSED no próprio canal
  const montar = (aoAbrir: (n: number) => string) => {
    const r = { abertos: 0, recargas: 0, avisos: [] as ((s: string) => void)[], parar: () => {} };
    r.parar = keepConnected<number>({
      open: aviso => { const n = r.abertos++; r.avisos.push(aviso); setTimeout(() => aviso(aoAbrir(n)), 10); return n; },
      close: n => { setTimeout(() => r.avisos[n]('CLOSED'), 10); },
      onUp: () => {}, onDown: () => {}, onRetry: () => { r.recargas++; },
    });
    return r;
  };

  it('uma queda gera uma única reconexão', () => {
    const r = montar(() => 'SUBSCRIBED');
    vi.advanceTimersByTime(1000);
    r.avisos[0]('CHANNEL_ERROR');
    vi.advanceTimersByTime(10 * 60000);
    expect([r.abertos, r.recargas]).toEqual([2, 1]);
  });

  it('se continuar fora do ar, espera cada vez mais', () => {
    const r = montar(() => 'CHANNEL_ERROR');
    vi.advanceTimersByTime(10 * 60000);
    expect(r.recargas).toBeGreaterThan(5);
    expect(r.recargas).toBeLessThan(15);
  });

  it('volta sozinha sem trocar de canal, e para ao sair', () => {
    const r = montar(() => 'SUBSCRIBED');
    vi.advanceTimersByTime(1000);
    r.avisos[0]('CHANNEL_ERROR'); r.avisos[0]('SUBSCRIBED');
    vi.advanceTimersByTime(60000);
    expect(r.recargas).toBe(0);
    r.avisos[0]('TIMED_OUT'); r.parar();
    vi.advanceTimersByTime(60000);
    expect([r.abertos, r.recargas]).toEqual([1, 0]);
  });
});
