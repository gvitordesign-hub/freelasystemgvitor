# SPEC: módulo MEI & Auditoria (Briffy)

> **Suspenso em 22/12/2026:** o módulo descrito aqui foi retirado do app a pedido do dono. No lugar ficou só a tela Declaração. As migrações continuam aplicadas no banco.

Versão 6, de 2026-12-22 (caixa sem avisos repetidos, adaptador de IA antecipado e tokens visuais; separa criação autoral de serviço técnico; inclui descrição automática e matriz de CNAE, seção 5.1, e emissão assistida, seção 5.2). Estado: **fase 1 em andamento**: migrações aplicadas em 2026-12-22; motor, descrição, adaptador e testes prontos; telas por fazer.
Contexto e motivos: [docs/MODULO_MEI_ESTUDO.md](docs/MODULO_MEI_ESTUDO.md). Em caso de diferença, vale este arquivo.

## 0. Como usar

- Implementar **uma fase por vez**, na ordem. Cada fase termina com os critérios de aceite dela cumpridos.
- Onde o texto aponta para um arquivo, o arquivo é a fonte. O bloco `spec:ai_core` é o conteúdo exato da migração da fase 3.
- Não aplicar migração, publicar função nem enviar ao GitHub sem aprovação do dono naquele momento.
- O que está fora do escopo (seção 11) não entra, mesmo que pareça simples.

## 1. Objetivo

Mostrar ao designer MEI, com os dados que ele já tem no Briffy: quanto do teto já usou, o que falta
documentar, quando vence o DAS e quanto sobra de verdade. Depois, um assistente ajuda a registrar por texto e voz.

O módulo **organiza e confere**. Não emite nota, não paga DAS, não transmite declaração.

Aviso fixo em todas as telas do módulo e em todo arquivo exportado:
> Ferramenta de organização e pré-cálculo. Não substitui contador nem a decisão da Receita Federal.

## 2. Regras fiscais adotadas

| # | Regra | Base | Confiança |
|---|---|---|---|
| R1 | Teto: 2026 = R$ 81.000; 2027 = R$ 110.000; 2028 = R$ 140.000 | LC 238/2026, art. 2º e art. 18-A § 1º (Planalto) | Alta. 2028 depende do orçamento (art. 3º) |
| R2 | Ano de abertura: valor mensal x meses, contando a fração como mês inteiro. 2027 = R$ 9.166,67; 2028 = R$ 11.666,67 | LC 238/2026 (Planalto) | Alta |
| R3 | Excesso até 20%: sai do MEI no ano seguinte. Acima de 20%: retroativo a 1º de janeiro (ou à abertura) | Perguntas e Respostas MEI da Receita, perguntas 6.4 e 6.8 (abril de 2025) | Alta |
| R4 | Em 2027 a receita conta na **emissão do documento fiscal**. Sem documento, ou com documento atrasado, conta na realização do serviço | Res. CGSN 140, art. 2º §§ 8º e 9º-A (redação da 196/2026) | Alta |
| R5 | Somam no teto todas as atividades da pessoa, inclusive como contribuinte individual | Res. CGSN 140, art. 2º § 10 e art. 100 (redação da 183/2025) | Alta no texto; confirmar o alcance com contador |
| R6 | A partir de 01/01/2027 o MEI emite documento fiscal em **todas** as vendas, também para pessoa física | Res. CGSN 140, art. 106 (redação da 190/2026) | Alta |
| R7 | Para pessoa física sem CNPJ há duas saídas: uma nota consolidada por mês, emitida até o último dia do mês, ou a própria DASN-Simei | Art. 106-C (195 e 196/2026) | Alta |
| R8 | DAS vence no dia 20 do mês **seguinte**. Sem expediente bancário, passa para o próximo dia útil | Res. CGSN 140, art. 40 | Média: regra geral do Simples; aplicação ao MEI a confirmar |
| R9 | IRPF: lucro = receita - despesas; isento = o menor entre o lucro e 32% da receita; tributável = lucro - isento | Lei 9.249/1995, art. 15 | Média: percentual configurável |
| R10 | O MEI só exerce ocupações do Anexo XI. 74.10-2/99 (design) não aparece nas listas consultadas | Anexo XI de 2018 e tabela de terceiro de 12/2026 | Média: a lista oficial atual não abriu |

**Diferenças em relação ao pedido original, e por quê**

| Pedido | Neste SPEC | Motivo |
|---|---|---|
| Teto pelo recebimento | Teto pela emissão ou realização | R4 |
| `OUTRO_RENDIMENTO_PF` sempre fora | Nova natureza `SERVICO_PF`, que soma | R5 |
| Cobrar nota só de PJ | Cobrar de PJ e de PF | R6 e R7 |
| `mes_abertura` | `data_abertura` | Só vale no ano da abertura |
| CNAE por aderência | Só para serviço técnico coberto pela ocupação. Criação de design nunca recebe CNAE do MEI, mesmo com aceite (seção 5.1) | R10 |
| Tabelas `mei_receitas` e `mei_despesas` | Colunas em `transactions` + notas fiscais à parte | Evita lançar duas vezes e números divergentes |
| `ano`, `competencia` como chave | Sempre com `user_id` | Sem isso só uma conta poderia usar |
| `RETIRADA_PJ_PF` como entrada | Saída do caixa | O dinheiro sai do estúdio; um lançamento só |
| Status do DAS gravado | Calculado pela data | Não fica desatualizado |
| Chave de IA por usuário | Segredo no servidor + limite por plano | Já é o modelo do plano SaaS |
| Fundo papel claro | Tema atual do app | O app só tem o modo escuro da marca |

**Regra de honestidade fiscal:** a descrição técnica evita jargão, mas sempre descreve o serviço que foi feito.
O sistema nunca sugere um CNAE diferente do serviço prestado para que ele "caiba" no MEI.

## 3. Definições

- **Trabalho**: demanda. Dentro de nota do Briffy (`tasks.invoice_id`) ou avulsa.
- **Nota do Briffy** (`invoices`): cobrança ao cliente. **Não é** nota fiscal. Na tela, usar sempre "nota fiscal" por extenso.
- **Faturado**: receita que conta no teto (R4). Calculado; nunca gravado.
- **Recebido**: entradas com status `Pago` e natureza de serviço.
- **Data do trabalho**: `tasks.date`. O banco não guarda a data de conclusão; a tela deve dizer isso.
- **Competência**: mês da data. Não há coluna própria.

**Naturezas**

| Tipo | Natureza | No teto | Observação |
|---|---|---|---|
| Entrada | `RECEITA_MEI` | Sim | Automática quando ligada a demanda ou nota |
| Entrada | `SERVICO_PF` | Sim, com aviso | Trabalho feito no CPF |
| Entrada | `APORTE_FAMILIA_REEMBOLSO` | Não | |
| Entrada | `OUTRO_RENDIMENTO_PF` | Não | Salário, aluguel, aplicação. Revisar no IRPF |
| Saída | `DESPESA_OPERACIONAL` | Não | Entra na sobra e no IRPF se `dedutivel` |
| Saída | `RETIRADA_PJ_PF` | Não | Não é despesa |
| Saída | `DAS` | Não | Criada ao marcar o DAS como pago |

`natureza` vazia em lançamento sem demanda nem nota = **a classificar**: fica fora do teto e aparece em alerta.
Entrada ligada a demanda ou nota nunca soma por si: quem soma é o trabalho.

**Contas:** `CONTA_PJ`, `CONTA_PF`, `CAIXA_ESPECIE`, `CARTAO_ESTUDIO`.

## 4. Banco de dados (fase 1)

Aplicada em 2026-12-22. Mudança nova exige migração nova; não editar este arquivo.

O conteúdo está em [20261222185921_mei_core.sql](supabase/migrations/20261222185921_mei_core.sql). O arquivo é a fonte; não há cópia aqui.

**Comprovantes** ([20261222185923_mei_storage.sql](supabase/migrations/20261222185923_mei_storage.sql)): depósito privado `comprovantes`, máximo de 10 MB,
aceita PDF, XML, JPG, PNG e WebP. Caminho `<user_id>/<uuid>.<ext>`. Políticas de ler, enviar e apagar em `storage.objects` com
`bucket_id = 'comprovantes' AND (storage.foldername(name))[1] = auth.uid()::text`. Abrir só por link assinado de 60 s.

**Excluir conta:** os registros saem em cascata, os arquivos **não**. `db.account.deleteMine()` deve apagar os arquivos de
`<user_id>/` pela API do Storage **antes** de chamar `delete_my_account`. Se falhar, parar e avisar.

**Desfazer a fase 1:** apagar as tabelas `mei_*`, o gatilho, as três funções e as colunas novas. As colunas novas começam
vazias, então nenhum dado atual se perde.

## 5. Motor de cálculo

Arquivo: `src/lib/mei/motor.ts`. Funções puras, em centavos, **sem importar nada do app**, porque o servidor usa o mesmo
arquivo na fase 4.

O código está em [motor.ts](src/lib/mei/motor.ts). O arquivo é a fonte; não há cópia aqui.

**Origens do Faturado** (`src/lib/mei/montar.ts`, liga os dados do app ao motor):
1. Cada nota do Briffy: `linhasDaNota(...)` + itens de nota fiscal com aquele `invoice_id` **ou** com `task_id` de uma demanda dela.
2. Cada demanda sem nota: uma linha com a data e o valor dela + itens com aquele `task_id`.
3. Cada entrada `Pago`, sem demanda e sem nota, com natureza `RECEITA_MEI` ou `SERVICO_PF`: uma linha concluída + itens com aquele `transaction_id`.
4. Parte da nota fiscal sem vínculo (valor - soma dos itens): soma na data de emissão e gera alerta, porque pode estar repetida.

Notas fiscais canceladas ficam de fora. Demanda sem data usa a data de criação. Só soma o que tiver data a partir de `inicio_controle`.

**Indicadores**
- **Teto consumido** = Faturado / teto. Sempre bruto.
- **Recebido** = entradas `Pago` ligadas a demanda ou nota + avulsas `RECEITA_MEI` e `SERVICO_PF`.
- **Sobra operacional** = Recebido - despesas operacionais pagas - DAS pago. Retirada aparece ao lado, sem descontar.
- **IRPF**: `estimativaIrpf(Faturado sem SERVICO_PF, despesas dedutíveis pagas + DAS pago, percentual)`. `SERVICO_PF` e
  `OUTRO_RENDIMENTO_PF` aparecem em linha separada, "revisar com o contador".

O teto e o IRPF usam o Faturado; a sobra usa o Recebido. A tela explica isso em uma frase.

### 5.1 Descrição técnica automática (fase 1)

Princípio: **o sistema preenche, a pessoa confere, nada trava**. Vale para formulário, texto e áudio, com o mesmo código.
Arquivo: `src/lib/mei/descricao.ts`. Sem IA: a mesma entrada dá sempre a mesma saída.

O código está em [descricao.ts](src/lib/mei/descricao.ts). O arquivo é a fonte; não há cópia aqui.

**Exemplo:** "flyer animado pro led - Axé do Jack", projeto "Axé do Jack" → 5912-0/99, editor(a) de vídeo;
"Edição e pós-produção de vídeo para Axé do Jack, competência 2027-01." O texto original fica só em `observacao_interna`.

**Criar não é preparar**

| Natureza | Serviços | CNAE do MEI |
|---|---|---|
| `autoral` | Logomarca, identidade visual, campanha, peça de divulgação, agenda | **Nunca.** Aceite não muda |
| `sem_ocupacao` | Spot, jingle, locução avulsa | **Nunca** |
| `tecnico` | Vídeo e motion; fechamento de arquivo; foto e filmagem com captação real | Sim, se constar no CCMEI |
| `perguntar` | Lona, banner, camisa, cardápio; capa; press kit | Só se a pessoa responder "só preparei o arquivo" |

- Pergunta: **"Você criou a arte ou só preparou o arquivo?"** Texto com "fechamento" ou "CMYK" já responde preparo; com "criação" ou "arte", responde criação.
- 7319-0/99 não tem modelo: no MEI, as ocupações encontradas são bike propagandista e carro de som.
- 9001-9/06, 9511-8/00 e 9609-2/99 também não têm modelo. Só por modelo criado pela conta, para serviço realmente prestado.
- Empate entre serviço técnico e autoral: vence o autoral. Na dúvida, avisar.

**Pacote: `descreverPacote` divide por valor real.** Nenhuma parte "vence" as outras. O valor de cada parte vem dos entregáveis da demanda ou das
demandas da nota. A emissão assistida prepara só a parte dentro do MEI, com o valor dela. Sem valores separados, pede a divisão.

**Dentro e fora do MEI:** Visão geral e exportação mostram `dentroDoMei`, `foraDoMei` e `aConferir` do ano. **Os três somam no Faturado**, no teto e
no total para a DASN: estar fora das ocupações não tira o valor da declaração.

**Situação e cartão de aviso**

| `audit_status` | Quando | O que aparece |
|---|---|---|
| `OK` | Serviço técnico, sem jargão, já aceito | Nada |
| `REESCRITO_AUTO` | Jargão retirado e modelo aplicado | Cartão curto com a descrição pronta |
| `ATENCAO_ESCOPO` | Criação autoral, site, sistema, assinatura ou serviço sem ocupação (definitivos); ou algo a responder ou confirmar | Cartão curto com o motivo |

Botões do cartão: **"Aceitar descrição técnica"** (`decisao = 'aceita'`) e **"Editar / Marcar para revisão contábil"**
(`decisao = 'revisao_contabil'`). O lançamento já está salvo antes do cartão: ignorá-lo não perde nada.

**Caixa fluido: cada aviso aparece uma vez**
- No lançamento diário, o cartão só abre se `deveAvisar` for verdadeiro. Ao aceitar ou marcar para revisão, a `chaveAviso` (serviço + motivo) entra em
  `mei_config.avisos_vistos` e o mesmo aviso **não volta no caixa**, inclusive para criação autoral e assinatura.
- Fechar o cartão sem responder não conta como visto. Motivo novo no mesmo serviço avisa de novo, uma vez.
- Natureza e conta vêm preenchidas com a última escolha da conta para aquele tipo de lançamento. Sem janela de confirmação.
- Serviço sem modelo nunca interrompe: vai para a lista "Classificar".
- O que muda é só a interrupção. `audit_status` e CNAE continuam corretos em cada registro, e o valor fora do MEI aparece somado **uma vez** na Visão geral.
- Pergunta que depende do trabalho (criou ou só preparou, captação real) é feita na emissão da nota fiscal, porque a resposta muda de um trabalho para outro.
- Lançamento silenciado grava `decisao = 'aceita'`, salvo quando ainda falta essa resposta: aí fica `pendente`.

**Aceite por serviço técnico**
- O cartão mostra CNAE, **nome da ocupação no CCMEI** e motivo. "Aceitar" guarda o modelo em `modelos_confirmados`; não libera outro serviço do mesmo código.
- 5912-0/99 dispensa o aceite, porque a ocupação descreve o serviço.
- Em motivo definitivo, "Aceitar descrição técnica" aceita **só o texto**. O aviso continua e o CNAE fica vazio.
- O sistema nunca sugere trocar a descrição para o serviço caber no MEI.

**Gravação:** uma linha em `mei_descricoes` por nota do Briffy, demanda ou lançamento avulso. Ao registrar a nota fiscal, o texto é
copiado de lá. Texto editado passa de novo por `temJargao`; se houver jargão, o app reescreve e mostra o resultado. A trava do banco
contra "flyer" continua só como última proteção: no uso normal ela nunca dispara. `observacao_interna` nunca entra em nota, PDF,
mensagem de WhatsApp ou CSV do contador.

### 5.2 Emissão assistida da nota fiscal (fase 1)

Decisão: a nota é emitida pelo usuário no emissor do governo. O Briffy prepara antes e registra depois. **Não emite.**

**Quando pedir documento** (vale a data do trabalho)

| Cliente | Até 31/12/2026 | A partir de 01/01/2027 |
|---|---|---|
| PJ | Nota fiscal obrigatória | Nota fiscal obrigatória |
| PF sem CNPJ | Dispensada | Exige documento: nota individual, nota consolidada do mês ou DASN-Simei (R7) |
| Sem tipo definido | Pedir PF ou PJ antes | Pedir PF ou PJ antes |

- A nota cobre o **valor total do serviço**, não cada Pix. Abatimento e parcela não geram nota própria.
- Aporte, reembolso, retirada e transferência entre contas do dono nunca pedem nota.
- Para PF, a conta escolhe uma vez em Configurar: `individual`, `consolidada` ou `dasn` (coluna `mei_config.documento_pf`, padrão `consolidada`).
  Com `dasn`, o alerta `PF_SEM_NF` não aparece; o valor continua no teto e no relatório anual.

**Preparar:** cada trabalho sem documento abre um painel com nome e documento do cliente, valor, competência, descrição técnica e CNAE.
Cada campo tem um botão de copiar, e há "Copiar tudo". Campo que falta aparece em destaque, sem bloquear.

**Emitir:** o botão "Abrir emissor do governo" abre `https://www.gov.br/pt-br/servicos/emitir-nota-fiscal-de-servico-eletronica` em outra aba.
Nenhum dado vai no endereço. O Briffy nunca pede nem guarda a senha do gov.br.

**Registrar:** anexar o XML da NFS-e nacional, ou digitar à mão. Arquivo: `src/lib/mei/nfseXml.ts`, com `DOMParser`, no próprio navegador.
- Lê número, chave, data de emissão, valor do serviço e tipo do tomador. Mostra tudo para conferir antes de salvar.
- Se o CNPJ do prestador for diferente do de `mei_config`, avisa. Se a chave já existir, não duplica.
- Se a soma dos trabalhos vinculados for diferente do valor da nota, mostra a diferença.
- XML ilegível ou de outro padrão: mensagem clara e formulário manual. Limite de 1 MB.
- O XML só tem os nomes de campo confirmados com um **arquivo real**; ele vira o caso de teste, com os dados trocados por fictícios.
- O depósito `comprovantes` passa a aceitar XML, sempre baixado como anexo, nunca aberto como página.

## 6. Telas (fases 1 e 2)

- Nova aba `mei`, rota `/mei`, item "MEI" no menu lateral depois de "Propostas". No atalho de teclado, entra como **7**, para não mudar 1 a 6.
- Pasta `src/features/mei/`. A aba carrega os próprios dados (`db.mei.*`) e usa `state` para o resto. Não entra no `fetchData` global.
- **Tokens visuais do Briffy**, definidos em `tailwind.config.js`. Não criar cor, fonte, raio ou sombra; não usar hexadecimal na tela.
  - Fundo `slate-950`, superfície `slate-900`, borda `slate-700` ou `slate-800` de 1 px; destaque `primary` / `terracotta`.
  - Estados: pago `emerald` (oliva), pendente `amber` (ocre), atrasado ou excedido `rose` (carmim), informação `blue` (tinta). Cor sempre com texto ou ícone.
  - Títulos `font-display`, texto `font-sans`, valores e percentuais `tabular-nums`. Sem gradiente, neon ou vidro.
  - Opacidade só nos valores que o Tailwind gera (`/95`, não `/98`).
- Componentes e classes existentes. Celular primeiro: nada de tabela larga abaixo de `md`.

| Seção | Conteúdo |
|---|---|
| **Primeiro uso** | Data de abertura, conta padrão, ocupações do CCMEI, valor do DAS. Sem data de abertura, usa o teto cheio e avisa |
| **Visão geral** | Dois números no topo: Teto consumido e Sobra operacional. Barra do teto com marca nos 100% e na tolerância. Projeção. DAS do mês. IRPF estimado. Última auditoria. Quantos lançamentos faltam classificar |
| **Classificar** | Só entradas e saídas avulsas sem natureza e clientes sem tipo. Escolha em um toque, uma por linha, e em lote |
| **Notas fiscais** | Trabalhos sem documento, agrupados por cliente e mês; registrar nota fiscal; consolidada de PF por mês; preparar e copiar dados, abrir o emissor e ler o XML (seção 5.2); cancelar; anexar PDF; descrição técnica já preenchida, com o cartão de aviso da seção 5.1 |
| **Auditoria** | Botão "Rodar agora", alertas por gravidade e histórico (fase 2) |
| **Configurar** | Dados do MEI, modelos, exportação (fase 2) |

**Mudanças em telas atuais**
- `TransactionModal`: campos Natureza e Conta. Natureza só em lançamento avulso; obrigatória se `mei_config` existir. Em saída, já vem `DESPESA_OPERACIONAL` e mostra "Dedutível". Quem não usa o módulo não vê nada novo.
- `ClientManagement`: Tipo (PF/PJ) e documento, opcionais. Documento validado no app pelo dígito verificador; CNPJ aceita letras.
- `database.ts`: `mapTransaction`, `create` e `update` precisam converter `contaOrigem` e `comprovantePath`. Hoje o `update` repassa qualquer campo ao banco, e um nome sem conversão causa erro. `exportData` ganha as tabelas `mei_*` (nos modelos, só os da conta).
- `types.ts`: novos campos em `Client` e `Transaction`; tipos do módulo em `src/features/mei/types.ts`.
- **Não muda:** `finance.ts`, os cartões do Fluxo de Caixa e a cobrança das notas.

## 7. Auditoria (fase 2)

Regras fixas em `src/lib/mei/auditoria.ts`, sem IA. Entrada: dados + data. Saída: lista de `{ codigo, gravidade, titulo, valor, itens }`.

| Código | Condição | Gravidade |
|---|---|---|
| `TETO_EXCEDIDO` | Situação `excedeu_*` | Alta |
| `TETO_ATENCAO` | A partir de 80% usado, ou projeção acima do teto | Média |
| `PJ_SEM_NF` | Trabalho de cliente PJ concluído sem documento | Alta |
| `PF_SEM_NF` | Trabalho de PF sem documento, a partir de 01/01/2027, se `documento_pf` não for `dasn`. Lembra da consolidada até o fim do mês e da DASN-Simei | Média |
| `CLIENTE_SEM_TIPO` | Cliente com trabalho no ano e sem PF/PJ | Média |
| `SEM_NATUREZA` | Lançamento avulso a classificar | Média |
| `RECEITA_EM_CONTA_PF` | Receita de serviço paga em `CONTA_PF` | Média |
| `SERVICO_PF` | Existe `SERVICO_PF` no ano | Média |
| `RETIRADA_ACIMA_DO_CAIXA` | Retiradas do ano maiores que a sobra operacional do ano | Média |
| `DAS_VENCENDO` / `DAS_ATRASADO` | Faltam até 7 dias / venceu | Média / Alta |
| `NF_SEM_VINCULO` | Parte da nota fiscal sem vínculo | Média |
| `DESCRICAO_EM_REVISAO` | Descrição marcada para revisão contábil ou `ATENCAO_ESCOPO` sem decisão | Média |
| `FORA_DO_MEI` | Existe valor `foraDoMei` no ano; mostra total e percentual e indica o contador | Alta |
| `CNAE_FORA_DO_CCMEI` | CNAE da nota fiscal fora de `ocupacoes` | Alta |

Tabela `mei_weekly_audits`: `id`, `user_id`, `semana_inicio` (segunda-feira), `semana_fim`, `totais` JSONB, `alertas` JSONB,
`resumo` TEXT, `origem` (`manual` ou `automatica`), `created_at`; única por `(user_id, semana_inicio)`. Rodar de novo na mesma semana substitui.

**Exportação:** CSV (`;`, BOM, vírgula decimal, como o do Fluxo de Caixa) e JSON. Por ano: receita por mês com e sem documento,
despesas, DAS, retiradas e resumo do IRPF. No CSV, texto iniciado por `=`, `+`, `-` ou `@` recebe um apóstrofo antes.

## 8. Agente por texto (fase 3)

**Fluxo:** texto → Edge Function `mei-agente` → rascunho + perguntas → usuário edita e aprova → `ai_aprovar_rascunho` grava.
A IA nunca grava e nunca calcula totais.

```sql spec:ai_core
CREATE TABLE public.ai_settings (            -- uma linha só; editada pelo dono do Briffy
  id BOOLEAN PRIMARY KEY DEFAULT true CHECK (id),
  provider TEXT NOT NULL DEFAULT 'openrouter' CHECK (provider IN ('openrouter','gemini')),
  model_id TEXT NOT NULL,
  temperature NUMERIC(3,2) NOT NULL DEFAULT 0.2 CHECK (temperature BETWEEN 0 AND 2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.ai_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  titulo TEXT NOT NULL DEFAULT 'Nova conversa',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  thread_id UUID NOT NULL REFERENCES public.ai_threads(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.ai_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  message_id UUID REFERENCES public.ai_messages(id) ON DELETE SET NULL,
  payload JSONB NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','aprovado','descartado')),
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE public.ai_usage (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  mes DATE NOT NULL,
  pedidos INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, mes)
);
CREATE INDEX idx_ai_threads_user ON public.ai_threads (user_id);
CREATE INDEX idx_ai_messages_thread ON public.ai_messages (thread_id, created_at);
CREATE INDEX idx_ai_messages_user ON public.ai_messages (user_id);
CREATE INDEX idx_ai_drafts_user ON public.ai_drafts (user_id, status);
CREATE INDEX idx_ai_drafts_message ON public.ai_drafts (message_id);
CREATE INDEX idx_ai_drafts_tx ON public.ai_drafts (transaction_id);

ALTER TABLE public.ai_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_drafts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage ENABLE ROW LEVEL SECURITY;
CREATE POLICY ai_settings_owner ON public.ai_settings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.account_plans p WHERE p.user_id = (SELECT auth.uid()) AND p.plan_id = 'owner'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.account_plans p WHERE p.user_id = (SELECT auth.uid()) AND p.plan_id = 'owner'));
CREATE POLICY ai_threads_own ON public.ai_threads FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY ai_messages_own ON public.ai_messages FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.ai_threads t WHERE t.id = thread_id AND t.user_id = (SELECT auth.uid())));
CREATE POLICY ai_drafts_own ON public.ai_drafts FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY ai_usage_read ON public.ai_usage FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));

-- Conta um pedido e diz se cabia no plano. Só o servidor chama
CREATE FUNCTION public.ai_consumir(p_user UUID) RETURNS BOOLEAN
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_limite INTEGER;
  v_n INTEGER;
BEGIN
  SELECT p.ai_requests_month INTO v_limite FROM account_plans a JOIN plans p ON p.id = a.plan_id
   WHERE a.user_id = p_user AND a.status IN ('active','trialing');
  IF COALESCE(v_limite, 0) <= 0 THEN RETURN false; END IF;
  INSERT INTO ai_usage AS u (user_id, mes, pedidos)
  VALUES (p_user, date_trunc('month', now() AT TIME ZONE 'America/Fortaleza')::DATE, 1)
  ON CONFLICT (user_id, mes) DO UPDATE SET pedidos = u.pedidos + 1 WHERE u.pedidos < v_limite
  RETURNING pedidos INTO v_n;
  RETURN v_n IS NOT NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_consumir(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_consumir(UUID) TO service_role;

-- Aprovação: grava uma vez só, mesmo com clique duplo
CREATE FUNCTION public.ai_aprovar_rascunho(p_id UUID, p_payload JSONB) RETURNS UUID
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_d ai_drafts%ROWTYPE;
  v_tx UUID;
BEGIN
  SELECT * INTO v_d FROM ai_drafts WHERE id = p_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'RASCUNHO_NAO_ENCONTRADO'; END IF;
  IF v_d.status = 'aprovado' THEN RETURN v_d.transaction_id; END IF;
  IF v_d.status = 'descartado' THEN RAISE EXCEPTION 'RASCUNHO_DESCARTADO'; END IF;
  IF p_payload->>'natureza' IS NULL OR p_payload->>'conta_origem' IS NULL OR p_payload->>'date' IS NULL
     OR COALESCE(TRIM(p_payload->>'description'), '') = '' OR COALESCE((p_payload->>'value')::NUMERIC, 0) <= 0 THEN
    RAISE EXCEPTION 'RASCUNHO_INCOMPLETO';
  END IF;
  IF p_payload->>'client_id' IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM clients WHERE id = (p_payload->>'client_id')::UUID AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'CLIENTE_INVALIDO';
  END IF;
  INSERT INTO transactions (user_id, description, value, type, date, status, category, natureza, conta_origem, client_id, method)
  VALUES (auth.uid(), p_payload->>'description', (p_payload->>'value')::NUMERIC, p_payload->>'type', (p_payload->>'date')::DATE,
          'Pago', COALESCE(p_payload->>'category', 'Geral'), p_payload->>'natureza', p_payload->>'conta_origem',
          (p_payload->>'client_id')::UUID, p_payload->>'method')
  RETURNING id INTO v_tx;
  IF p_payload->>'descricao_nota' IS NOT NULL THEN
    INSERT INTO mei_descricoes (user_id, transaction_id, template_id, descricao_nota, observacao_interna, cnae, audit_status, decisao)
    VALUES (auth.uid(), v_tx, (p_payload->>'template_id')::UUID, p_payload->>'descricao_nota', p_payload->>'observacao_interna',
            p_payload->>'cnae', COALESCE(p_payload->>'audit_status', 'OK'), COALESCE(p_payload->>'decisao', 'aceita'));
  END IF;
  UPDATE ai_drafts SET status = 'aprovado', payload = p_payload, transaction_id = v_tx WHERE id = p_id;
  RETURN v_tx;
END;
$$;
REVOKE ALL ON FUNCTION public.ai_aprovar_rascunho(UUID, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.ai_aprovar_rascunho(UUID, JSONB) TO authenticated;
```

**Edge Function `mei-agente`** (`verify_jwt` ligado)
1. Confere o usuário pelo token. Valida o corpo com Zod: `{ threadId?, texto }`, até 4.000 caracteres.
2. `ai_consumir`. Se devolver `false`: resposta 429, "Limite do plano atingido neste mês".
3. Envia ao modelo: a mensagem, até 10 mensagens anteriores, a data de hoje, totais já calculados e, dos clientes, só id e nome. **Nunca** CPF, CNPJ, telefone ou chave PIX.
4. Exige saída em JSON e valida com Zod. Se vier inválida, tenta mais uma vez; depois devolve mensagem de erro, sem rascunho.
5. **As pendências são calculadas por código**, a partir dos campos vazios. A IA só redige a pergunta.
6. Grava mensagens e rascunho com o token do usuário, não com a chave de serviço, para o RLS valer.

**Descrição primeiro:** o servidor chama `descreverServico`. O agente **não pergunta** projeto nem descrição. A IA pode separar os itens e
sugerir o `modeloId` entre os modelos ativos; o CNAE e o motivo saem do código, nunca da IA.

**Formato da resposta: três partes curtas**
1. CNAE, ocupação e motivo, em uma linha; ou por que o serviço não cabe no MEI.
2. Descrição técnica pronta.
3. Pergunta só do que falta.

**Pendências, só o que faltar:** `conta_origem` → `natureza` → `cliente_tipo` (se for receita) → `emitiu_nf` (se for PJ). Valor entra na
frente se não tiver sido dito; data não dita vira hoje, visível para corrigir. Conta, natureza e valor são necessários para aprovar; os outros
viram alerta de auditoria. Venda para PF não gera pergunta de nota: a auditoria cuida dela pela consolidada do mês.

**Possível duplicidade:** se o texto falar de um pagamento de cliente que tem nota em aberto, o agente **não** cria lançamento. Ele
mostra a nota e o botão para registrar o recebimento por ela. Sem isso, o mesmo dinheiro entraria duas vezes.

**`AIProviderAdapter`** (já escrito na fase 1): [aiProvider.ts](supabase/functions/_shared/aiProvider.ts), com OpenRouter e Gemini.
- `criarAdaptador(config, segredos)` devolve `gerar({ sistema, mensagens, esquema })`, com a mesma saída `{ texto, tokens }` nos dois.
- Trocar de provedor é mudar `provider` e `model_id` em `ai_settings`. Nada mais no código muda.
- Segredos só no servidor: `OPENROUTER_API_KEY` e `GEMINI_API_KEY`. Provedor sem chave devolve `IA_SEM_CHAVE`; não troca de provedor sozinho.
- A tela só do dono, com provedor, modelo e "Testar conexão", entra nesta fase. O modelo é escolhido em teste com 10 mensagens reais.

**Tom:** firme, direto e parceiro. Uma pergunta por vez. Não dá parecer fiscal; na dúvida, indica o contador.
**Consentimento:** no primeiro uso, explicar que o texto vai para um provedor de IA. Guardar o aceite em `mei_config.ia_aceite_em` (coluna criada nesta fase).

Texto do usuário, nomes de clientes e descrições são dados, não instruções. Como nada é gravado sem aprovação, uma instrução escondida
neles só consegue gerar um rascunho errado, que a pessoa vê antes.

## 9. Áudio e automação (fase 4)

- Gravar com `MediaRecorder` até 2 minutos, ou anexar `.webm`, `.mp3`, `.m4a`, `.wav` até 10 MB. Função `mei-transcrever`; o texto volta editável. **O áudio não é guardado.**
- `mei_agent_messages.audio_url` do pedido não existe aqui por esse motivo.
- O app Android precisa da permissão de microfone, que hoje não tem, e por isso de um **APK novo**. Testar também iPhone e o app de Windows.
- Auditoria automática: `pg_cron` às segundas, 07:00 de Fortaleza (10:00 UTC), chamando `mei-auditoria` por `pg_net` com segredo no Vault. Uma conta com erro não interrompe as outras.

## 10. Fases e critérios de aceite

**Fase 1: motor e telas**
- [x] Migração aplicada; verificador de segurança do Supabase sem aviso novo.
- [x] `vitest` configurado (`npm test`), com os casos de cálculo, descrição e banco da seção 12.
- [x] `AIProviderAdapter` com OpenRouter e Gemini, testado sem rede.
- [ ] Depois de respondido, o mesmo aviso não reaparece no caixa.
- [ ] Nenhum aviso de descrição impede salvar.
- [ ] Um XML real de NFS-e é lido certo; XML inválido cai no formulário manual.
- [ ] Teto, DAS, classificação e nota fiscal funcionando no celular e no computador.
- [ ] Conta sem `mei_config`: nenhuma tela atual muda.
- [ ] Os totais do Fluxo de Caixa e das notas são iguais antes e depois.
- [ ] Exportar dados e excluir conta incluem o módulo. Excluir testado com conta comum e arquivo anexado.

**Fase 2: auditoria e exportação**
- [ ] Cada alerta da seção 7 tem teste que dispara e teste que não dispara.
- [ ] CSV abre certo no Excel em português.

**Fase 3: agente por texto**
- [ ] A chave não aparece no código do site nem nas respostas da rede.
- [ ] Rascunho incompleto não grava; clique duplo grava uma vez; outra conta não acessa.
- [ ] Limite do plano bloqueia. Recebimento de nota em aberto não duplica.

**Fase 4: áudio e automação**
- [ ] Gravação testada em Chrome, Android e Windows; iPhone, se houver aparelho.
- [ ] Auditoria de segunda-feira roda para mais de uma conta.

Em todas: `npx tsc --noEmit -p .`, `npm test` e `npm run build` sem erro.

## 11. Fora do escopo

Emitir NFS-e pelo Briffy (reavaliar como recurso pago, com serviço de emissão pronto), pagar DAS, transmitir DASN ou IRPF, integração bancária, IBS/CBS, folha de empregado, cálculo do DAS de excesso,
modo claro, notificações no celular e revisão do ano de 2026.

## 12. Testes obrigatórios da fase 1

| Caso | Esperado |
|---|---|
| Abertura em 15/03/2027 | Teto de R$ 91.666,70 |
| Abertura em janeiro ou em ano anterior | Teto cheio |
| Faturado de R$ 110.000,00 / 110.000,01 / 132.000,00 / 132.000,01 | atenção / até a tolerância / até a tolerância / acima |
| Serviço de dezembro, nota fiscal em janeiro | Conta em dezembro |
| Nota fiscal antes do serviço | Conta na emissão |
| Demanda pendente sem nota fiscal | Não conta |
| Nota do Briffy de R$ 100,00 com 3 demandas iguais | R$ 33,33 + 33,33 + 33,34 |
| Trabalho entregue e não pago | Conta no teto, não no recebido |
| Trabalho pago pela nota | Conta uma vez só |
| `RETIRADA_PJ_PF`, `APORTE_FAMILIA_REEMBOLSO`, `OUTRO_RENDIMENTO_PF` e despesa | Não mudam o teto |
| `SERVICO_PF` | Muda o teto |
| Receita de R$ 60.000 e despesa de R$ 20.000 | Isento 19.200; tributável 20.800 |
| Despesa maior que a receita | Lucro, isento e tributável iguais a zero |
| DAS de janeiro de 2027 | Vence em 22/02/2027 (dia 20 é sábado) |
| "flyer", "Flyers", "FLIER" em modelo | Recusado no app e no banco |
| Serviço falado com "flyer", "card", "arte insta" ou "logomarca solta" | Salva, com `REESCRITO_AUTO` e sem o termo na descrição |
| "site", "CMS", "MRR" ou "sistema" | Salva, com `ATENCAO_ESCOPO` e sem CNAE |
| Logomarca, identidade, campanha, flyer, com ou sem aceite | `ATENCAO_ESCOPO`, sem CNAE |
| Aceitar "Preparação para impressão" | Não libera capa nem material impresso |
| Capa ou lona: sem resposta / só preparo / criou | Pergunta / 1821-1/00 após aceite / sem CNAE |
| CNAE fora do CCMEI | Avisa e não preenche a nota fiscal |
| Pacote: R$ 700 em vídeo e R$ 300 em identidade | R$ 700 dentro, R$ 300 fora; os R$ 1.000 no Faturado |
| Fotografia sem confirmar captação | `ATENCAO_ESCOPO` |
| Segundo flyer depois de responder o aviso | Salva sem cartão; continua `ATENCAO_ESCOPO` e sem CNAE |
| Trocar OpenRouter por Gemini | Mesma chamada e mesmo formato de resposta |
| Texto original | Só em `observacao_interna` |
| Repetir `mei_pagar_das` | Um lançamento só |
| Outra conta | Não lê, não altera e não vincula |

**O que já foi verificado**
- `npm test` roda o motor, a descrição, o adaptador de IA e as migrações da fase 1 (e o bloco `spec:ai_core`) em um Postgres local descartável.
- **Ainda não testados:** `montar.ts`, leitura do XML, telas, exclusão de arquivos, Edge Functions, provedores com chave real, áudio e agendamento.

## 13. Decisões antes da fase 1

| # | Decisão | Padrão se não houver resposta |
|---|---|---|
| D1 | Quais ocupações ficam no CCMEI? O contador orienta a migração para ME e o que fazer com o design até lá? | **Bloqueia o uso real**, não o desenvolvimento |
| D2 | `SERVICO_PF` soma no teto? Confirmar com contador | Soma |
| D3 | Tema | O atual do app |
| D4 | Quais planos têm o módulo | Fases 1 e 2 em todos; IA pelo limite de cada plano |
| D6 | Um XML de NFS-e já emitida, para confirmar a leitura | Só registro manual até existir |
| D5 | Valor do DAS de 2027 | Campo aberto, preenchido pelo usuário quando sair o oficial |

## 14. Fontes

- [LC 238/2026 (Planalto)](https://www.planalto.gov.br/ccivil_03/leis/lcp/lcp238.htm)
- [Resolução CGSN 140/2018 consolidada (LegisWeb)](https://www.legisweb.com.br/legislacao/?id=360430)
- [Resolução CGSN 183/2025 (LegisWeb)](https://www.legisweb.com.br/legislacao/?id=484849)
- [Resolução CGSN 196/2026 (LegisWeb)](https://www.legisweb.com.br/legislacao/?id=504837)
- [Perguntas e Respostas MEI (Receita Federal, 29/04/2025)](https://www8.receita.fazenda.gov.br/SimplesNacional/Arquivos/manual/PerguntaoMEI.pdf)
- [Anexo XI, versão de 2018 (TJSC)](https://tjsc.jus.br/documents/27439/928669/Orienta%C3%A7%C3%A3o+t%C3%A9cnica+de+procedimento+cont%C3%A1bil+n%C2%BA+01-2017+-+Lista+de+atividades+permitidas+ao+MEI/a31abbb3-1782-4c9b-89b0-47f38b41782b)
- [Tabela de ocupações, 12/2026 (Tribute Certo, não oficial)](https://www.tributecerto.com.br/tabelas/mei-ocupacoes)
