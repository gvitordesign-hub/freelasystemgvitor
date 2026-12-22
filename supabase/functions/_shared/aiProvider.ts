// Só roda no servidor: as chaves nunca vão para o navegador.
export type Provedor = 'openrouter' | 'gemini';
export interface ConfigIA { provider: Provedor; modelId: string; temperature: number }
export interface SegredosIA { openrouter?: string; gemini?: string }
export interface MensagemIA { role: 'user' | 'assistant'; content: string }
export interface PedidoIA { sistema: string; mensagens: MensagemIA[]; esquema?: Record<string, unknown> }
export interface RespostaIA { texto: string; tokens: number }
export interface AIProviderAdapter { gerar(pedido: PedidoIA): Promise<RespostaIA> }

export type CodigoErroIA = 'IA_SEM_CHAVE' | 'IA_PROVEDOR_INVALIDO' | 'IA_FALHOU' | 'IA_RESPOSTA_VAZIA';
export class ErroIA extends Error {
  codigo: CodigoErroIA;
  status?: number;
  constructor(codigo: CodigoErroIA, status?: number) {
    super(status ? `${codigo} (${status})` : codigo);
    this.codigo = codigo;
    this.status = status;
  }
}

type Buscar = typeof fetch;
const TEMPO_LIMITE_MS = 45000;

/** O corpo do erro do provedor não é repassado: pode conter trechos da conversa. */
const postar = async (buscar: Buscar, url: string, cabecalhos: Record<string, string>, corpo: unknown): Promise<any> => {
  let r: Response;
  try {
    r = await buscar(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...cabecalhos },
      body: JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS)
    });
  } catch {
    throw new ErroIA('IA_FALHOU');
  }
  if (!r.ok) throw new ErroIA('IA_FALHOU', r.status);
  return r.json().catch(() => { throw new ErroIA('IA_FALHOU'); });
};

const resposta = (texto: unknown, tokens: unknown): RespostaIA => {
  if (typeof texto !== 'string' || !texto.trim()) throw new ErroIA('IA_RESPOSTA_VAZIA');
  return { texto, tokens: typeof tokens === 'number' ? tokens : 0 };
};

const openrouter = (c: ConfigIA, chave: string, buscar: Buscar): AIProviderAdapter => ({
  async gerar({ sistema, mensagens, esquema }) {
    const j = await postar(buscar, 'https://openrouter.ai/api/v1/chat/completions', { Authorization: `Bearer ${chave}` }, {
      model: c.modelId,
      temperature: c.temperature,
      messages: [{ role: 'system', content: sistema }, ...mensagens],
      ...(esquema && {
        response_format: { type: 'json_schema', json_schema: { name: 'resposta', strict: true, schema: esquema } },
        provider: { require_parameters: true }
      })
    });
    return resposta(j?.choices?.[0]?.message?.content, j?.usage?.total_tokens);
  }
});

const gemini = (c: ConfigIA, chave: string, buscar: Buscar): AIProviderAdapter => ({
  async gerar({ sistema, mensagens, esquema }) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.modelId)}:generateContent`;
    const j = await postar(buscar, url, { 'x-goog-api-key': chave }, {
      systemInstruction: { parts: [{ text: sistema }] },
      contents: mensagens.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
      generationConfig: {
        temperature: c.temperature,
        ...(esquema && { responseMimeType: 'application/json', responseJsonSchema: esquema })
      }
    });
    const partes: { text?: string; thought?: boolean }[] = j?.candidates?.[0]?.content?.parts ?? [];
    return resposta(partes.filter(p => !p.thought).map(p => p.text ?? '').join(''), j?.usageMetadata?.totalTokenCount);
  }
});

/** Provedor sem chave é erro: nunca troca sozinho, para os dados não irem a quem o dono não escolheu. */
export const criarAdaptador = (config: ConfigIA, segredos: SegredosIA, buscar: Buscar = fetch): AIProviderAdapter => {
  const fabricas = { openrouter, gemini };
  if (!Object.hasOwn(fabricas, config.provider)) throw new ErroIA('IA_PROVEDOR_INVALIDO');
  const chave = segredos[config.provider];
  if (!chave) throw new ErroIA('IA_SEM_CHAVE');
  return fabricas[config.provider](config, chave, buscar);
};
