import { describe, expect, it } from 'vitest';
import { criarAdaptador, type Provedor } from '../../supabase/functions/_shared/aiProvider';

const pedido = { sistema: 'S', mensagens: [{ role: 'user' as const, content: 'oi' }, { role: 'assistant' as const, content: 'olá' }], esquema: { type: 'object' } };
const segredos = { openrouter: 'chave-a', gemini: 'chave-b' };
const respostas = {
  openrouter: { choices: [{ message: { content: '{"ok":1}' } }], usage: { total_tokens: 7 } },
  gemini: { candidates: [{ content: { parts: [{ text: 'pensando', thought: true }, { text: '{"ok"' }, { text: ':1}' }] } }], usageMetadata: { totalTokenCount: 7 } }
};
const preparar = (provider: Provedor, corpo: unknown = respostas[provider], status = 200) => {
  const chamadas: { url: string; headers: Record<string, string>; body: any }[] = [];
  const buscar = (async (url: string, o: any) => {
    chamadas.push({ url, headers: o.headers, body: JSON.parse(o.body) });
    return new Response(JSON.stringify(corpo), { status });
  }) as unknown as typeof fetch;
  return { chamadas, ia: criarAdaptador({ provider, modelId: 'modelo/x', temperature: 0.2 }, segredos, buscar) };
};

describe('AIProviderAdapter', () => {
  it.each(['openrouter', 'gemini'] as const)('%s devolve o mesmo formato', async p => {
    expect(await preparar(p).ia.gerar(pedido)).toEqual({ texto: '{"ok":1}', tokens: 7 });
  });
  it('openrouter monta o pedido', async () => {
    const { ia, chamadas } = preparar('openrouter');
    await ia.gerar(pedido);
    expect(chamadas[0].headers.Authorization).toBe('Bearer chave-a');
    expect(chamadas[0].body.messages[0]).toEqual({ role: 'system', content: 'S' });
    expect(chamadas[0].body.response_format.json_schema.schema).toEqual({ type: 'object' });
  });
  it('gemini monta o pedido, sem chave no endereço', async () => {
    const { ia, chamadas } = preparar('gemini');
    await ia.gerar(pedido);
    expect(chamadas[0].url).toContain('modelo%2Fx:generateContent');
    expect(chamadas[0].url).not.toContain('chave-b');
    expect(chamadas[0].headers['x-goog-api-key']).toBe('chave-b');
    expect(chamadas[0].body.contents.map((c: any) => c.role)).toEqual(['user', 'model']);
    expect(chamadas[0].body.generationConfig.responseJsonSchema).toEqual({ type: 'object' });
  });
  it('sem chave ou provedor inválido: erro, sem trocar sozinho', () => {
    expect(() => criarAdaptador({ provider: 'gemini', modelId: 'x', temperature: 0 }, { openrouter: 'a' })).toThrow('IA_SEM_CHAVE');
    expect(() => criarAdaptador({ provider: 'toString' as Provedor, modelId: 'x', temperature: 0 }, segredos)).toThrow('IA_PROVEDOR_INVALIDO');
  });
  it.each(['openrouter', 'gemini'] as const)('%s: falha e resposta vazia, sem vazar o corpo', async p => {
    await expect(preparar(p, { error: 'segredo do cliente' }, 429).ia.gerar(pedido)).rejects.toMatchObject({ codigo: 'IA_FALHOU', status: 429, message: 'IA_FALHOU (429)' });
    await expect(preparar(p, {}).ia.gerar(pedido)).rejects.toMatchObject({ codigo: 'IA_RESPOSTA_VAZIA' });
  });
});
