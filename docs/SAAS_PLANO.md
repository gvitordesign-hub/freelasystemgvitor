# Plano: Briffy (Freela System como SaaS + Portfólio para designers)

**Nome do produto: Briffy**, domínio `briffy.com.br` (livre no registro.br em 2026-12-08; registrar e conferir marca no INPI, classe 42).

Decisões tomadas (2026-12-07):
- **Supabase**: login, cadastro, banco de dados (já isola os dados por conta com RLS).
- **Cloudflare R2**: guarda fotos e vídeos do portfólio (não cobra pela saída de dados, bom para vídeo).
- **OpenRouter**: assistente de IA (um modelo escolhido lá, trocável sem mexer no app).
- **Portfólio**: 5 a 6 modelos prontos; o designer organiza em **projetos (pastas)** com fotos, vídeos,
  textos, contato e link do Behance, no estilo do Adobe Portfolio.

---

## 1. Arquitetura

```
Navegador / apps Android e Windows
   │  login e dados ──────────────►  Supabase (Auth + Postgres com RLS)
   │  pede "posso enviar este arquivo?"
   ▼
Cloudflare Worker "api"  ── confere o login (JWT do Supabase) e o limite do plano
   │  devolve um link de envio assinado (vale poucos minutos)
   ▼
Navegador envia o arquivo direto para o R2  (o arquivo não passa pela VPS)
   │
   ▼
R2 servido por domínio próprio (ex.: midia.briffy.com.br) com cache da Cloudflare

Site público do portfólio (briffy.com.br/<nome> ou <nome>.briffy.com.br)
   └─ servido por um Worker que já coloca título, descrição e imagem de capa no HTML
      (sem isso, o link enviado no WhatsApp/Instagram aparece sem prévia)

Assistente de IA
   └─ função no servidor (Supabase Edge Function) com a chave da OpenRouter guardada lá
      (a chave nunca vai para o app); lê os dados só da conta logada
```

Por que um Worker na frente do R2: o navegador nunca recebe a chave do R2; o Worker confere quem é o
usuário e quanto espaço o plano dele ainda tem antes de liberar o envio.

## 2. Portfólio

### Estrutura dos dados (novas tabelas, substituindo `albums` e `portfolio_assets`)
- `portfolio_sites`: 1 por conta. `slug` (endereço), `template` (qual dos modelos), cores, fontes, logo,
  foto de perfil, bio, contato (WhatsApp, e-mail), redes (Instagram, Behance, etc.), `published`.
- `portfolio_projects` (as pastas): título, slug, categoria, cliente, data, descrição, capa, ordem,
  `published`, e ligação opcional com o cliente/demanda do sistema.
- `portfolio_media`: arquivos de cada projeto. Tipo (foto, vídeo enviado, vídeo do YouTube/Vimeo),
  chave no R2, largura/altura, legenda, ordem, tamanho em bytes (para o limite do plano).
- Leitura pública só do que está `published`; criar, editar e apagar só pelo dono (RLS).

### Envio de arquivos
- Fotos: o app reduz e converte para WebP antes de enviar (gera também a miniatura), o que economiza espaço
  e deixa o site rápido.
- Vídeos: envio direto com limite de tamanho por plano; vídeos longos podem continuar como link do
  YouTube/Vimeo.
- Apagar projeto/arquivo apaga também no R2 (pelo Worker).

### Modelos (5 a 6)
Todos usam os mesmos dados; muda só o visual. Sugestão inicial:
1. **Grade limpa**: capas em grade, fundo claro.
2. **Escuro cinema**: fundo preto, capas grandes, bom para eventos e vídeo.
3. **Mosaico (masonry)**: fotos de alturas variadas.
4. **Tela cheia**: um projeto por tela, rolagem vertical.
5. **Editorial**: texto e imagens alternados, para estudos de caso.
6. **Cartão de links**: página curta, estilo link na bio, com destaques.

Personalização por conta: cores, fonte, logo, ordem dos projetos, seções (sobre, contato, clientes).

### Behance
O Adobe Portfolio importa do Behance porque é da mesma empresa. A API pública do Behance, até onde sei,
não aceita novos cadastros (confirmar antes de implementar). Plano: botão/link do perfil Behance e de
cada projeto; importação automática só se houver uma forma oficial.

### Depois
- Domínio próprio do designer (Cloudflare for SaaS, hostnames personalizados).
- Link privado de entrega por demanda: o cliente vê a arte, aprova ou pede ajuste.

## 3. Assistente de IA (OpenRouter)
- Primeira função: colar a mensagem do cliente e receber a demanda montada (cliente, título, prazo,
  valor) para conferir e salvar.
- Segunda: perguntas sobre a conta ("quem me deve?", "quanto recebi em novembro?") usando os mesmos
  cálculos de `src/lib/finance.ts`, para não divergir dos cartões.
- O modelo nunca escreve direto no banco: ele propõe, o usuário confirma.
- Limite de uso por plano (custo por uso). Escolher um modelo com saída estruturada (JSON) e testar 2 ou 3
  com mensagens reais antes de fixar.
- LGPD: informar que o texto enviado ao assistente passa por um provedor de IA; preferir provedores que
  não guardam nem treinam com os dados (opção disponível na OpenRouter).

## 4. Para vender (multi-conta)
- Abrir o cadastro (hoje `/register` volta ao login), confirmação de e-mail, "esqueci a senha".
- Tela de primeiros passos: nome, logo, PIX, serviços, endereço do portfólio.
- Tirar marca fixa do código (ex.: "GVITOR DESIGN" em `PublicPortfolioView.tsx`).
- Tabela de planos e limites (espaço no R2, nº de projetos, uso de IA).
- Cobrança por assinatura (Asaas, Mercado Pago, Stripe ou InfinitePay) com aviso de pagamento por webhook.
- Termos de uso, política de privacidade, exportar e excluir conta.
- Painel do dono: contas, planos, uso, erros. Backups do banco.

## 5. Ordem sugerida
1. **Fundação multi-conta**: cadastro, primeiros passos, marca por conta, tabela de planos/limites.
2. **Portfólio**: tabelas novas, Worker + R2, editor de projetos (pastas), 1º modelo e página pública com
   prévia no WhatsApp; depois os outros modelos.
3. **Assistente de IA** (demanda a partir da mensagem do cliente).
4. **Cobrança + LGPD**, e abrir para os primeiros designers.

Antes da cobrança: 3 a 5 designers conhecidos usando de graça por algumas semanas.

## 6. O que o dono precisa providenciar
- ~~Nome e domínio~~: **Briffy / briffy.com.br** (falta registrar).
- **Cloudflare**: criar o bucket R2 e liberar o Worker (ou dar acesso via `wrangler login`).
- **OpenRouter**: criar a chave e cadastrá-la como segredo no servidor (não colar no chat).
- Escolher o meio de cobrança (fase 4).
