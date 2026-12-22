# Estudo: módulo "MEI & Auditoria" no Briffy

Data: 2026-12-22. É só um estudo: nada foi implementado. **Para implementar, vale o [SPEC.md](../SPEC.md)**,
escrito depois e com mais verificações. As regras fiscais abaixo vêm de pesquisa e
precisam ser confirmadas com um contador antes de o módulo ir para clientes.

## 1. Conclusão

Vale a pena, e o Briffy já tem boa parte da base: clientes, demandas, notas, caixa, contas separadas e
limite de uso de IA por plano. O pedido não deve ser implementado ao pé da letra por três motivos:

1. **Duas regras fiscais do pedido estão erradas ou incompletas** (seção 2). O termômetro mostraria
   folga onde pode não haver.
2. **As tabelas propostas duplicam o caixa** e não separam uma conta da outra (seção 3).
3. **O sistema ainda não tem servidor próprio.** O site é estático e não há nenhuma Edge Function. IA,
   áudio e tarefa semanal dependem disso.

Recomendação: começar pelo motor fiscal sem IA (fase 1), que já é útil sozinho, e deixar o agente depois.

## 2. Regras fiscais: o que conferi

| Ponto do pedido | Situação | O que fazer |
|---|---|---|
| Teto de R$ 110.000 em 2027 | Correto: LC 238/2026, de 21/10/2026, conferida no site do Planalto | Guardar por ano: 2026 = 81.000; 2027 = 110.000; 2028 = 140.000 (a lei condiciona a ampliação ao orçamento) |
| Teto proporcional por mês de abertura | Correto, mas só vale no ano em que o CNPJ foi aberto | Guardar a **data de abertura**. Limite = teto / 12 x meses ativos, contando o mês de abertura inteiro |
| Só um limite | Incompleto | Avisar também na faixa de até 20% acima (R$ 132.000 em 2027). Passando dela, o desenquadramento é retroativo |
| `OUTRO_RENDIMENTO_PF` fora do teto | **Risco alto** | Ver 2.1 |
| Teto pelo valor recebido | **Incorreto** | Ver 2.2 |
| CNAEs dos modelos | **Risco alto** | Ver 2.3 |
| Parcela isenta de 32% | Correto para serviços | Lucro = receita - despesas; isento = o menor entre lucro e 32% da receita; tributável = o resto |
| DAS com vencimento dia 20 | Correto: dia 20 do mês **seguinte** | "Atrasado" deve ser calculado pela data, não gravado |
| Nota fiscal para PJ | **Muda em 01/01/2027:** passa a valer também para pessoa física (Resolução 140, art. 106) | Cobrar de PJ e PF. Para PF, há a nota consolidada do mês ou a DASN-Simei |

### 2.1 Trabalho recebido como pessoa física pode contar para o teto
A Resolução CGSN 183/2025 acrescentou o § 10 ao art. 2º da Resolução 140. Ela manda somar as receitas de
todas as atividades econômicas da pessoa no ano, inclusive como **contribuinte individual**, e cita o
artigo do MEI. Serviço prestado "por fora", no CPF, portanto, pode entrar no teto.

Proposta: dividir a natureza em duas.
- `SERVICO_PF`: trabalho autônomo no CPF. **Soma no teto**, com aviso.
- `OUTRO_RENDIMENTO_PF`: salário, aluguel, aplicação. Não soma.

Apoio de familiar, reembolso e retirada continuam fora, como no pedido.

### 2.2 O teto segue o serviço prestado, não o Pix recebido
Em 2026, a Resolução 140 (art. 2º, § 8º) reconhece a receita no faturamento ou na prestação do serviço, o que
vier primeiro. A partir de 01/01/2027 (Resolução CGSN 196/2026) vale a **emissão do documento fiscal**; sem
documento, ou com documento atrasado, vale a realização do serviço. Nos dois casos, trabalho entregue e não
pago já conta para o teto.

Proposta: mostrar dois números, **Faturado (conta no teto)** e **Recebido (caixa)**. O Briffy já sabe os dois,
porque registra demandas concluídas e pagamentos separadamente.

### 2.3 Os CNAEs não descrevem design gráfico
O MEI só pode exercer as **ocupações** do Anexo XI; não basta o código constar na lista. Na versão de 2018
do anexo, que foi a que consegui ler, os códigos do pedido aparecem assim:

| CNAE do pedido | Ocupação permitida ao MEI | Uso no pedido |
|---|---|---|
| 59.12-0/99 | Editor(a) de vídeo independente | Motion design: **combina** |
| 73.19-0/99 | Bike propagandista; proprietário(a) de carro de som | Campanha de evento, agenda mensal: **não combina** |
| 18.21-1/00 | Clicherista independente | Identidade visual, capas: **não combina** |
| 82.19-9/99 | Digitador(a) independente | Press kit: **duvidoso** |

O CNAE de design (74.10-2/99) não aparece nessa lista, e fontes de contabilidade confirmam que ele não é
permitido ao MEI. Descrever design como pré-impressão para caber em um código permitido pode ser
tratado como nota com descrição incorreta.

Proposta:
- O módulo escreve em linguagem técnica (sem "flyer"), mas descreve **o serviço que foi feito de verdade**.
- Os modelos começam sem CNAE obrigatório. Cada conta escolhe entre as ocupações que constam no
  próprio certificado do MEI (CCMEI).
- Se o serviço não combinar com a ocupação, aparece um aviso para falar com o contador.
- Acrescentar uma tela simples "MEI ou ME?", porque parte dos designers provavelmente não se encaixa no MEI.

## 3. Banco de dados: ajustes necessários

**Problemas do esquema pedido**
- `ano`, `competencia` e `id` como chave única, sem `user_id`: a segunda conta não conseguiria cadastrar
  o próprio ano de 2027. Tudo precisa de `user_id`, RLS e exclusão em cascata.
- `mei_receitas` e `mei_despesas` repetem `transactions`. Cada recebimento teria de ser lançado duas vezes, e
  os números do Fluxo de Caixa e do MEI acabariam divergindo.
- `cliente_nome` e `cliente_documento` repetem `clients`.

**Esquema sugerido**

| Tabela | Papel |
|---|---|
| `mei_parametros_ano` | Teto, DAS e percentuais por ano. Igual para todas as contas, mantida pelo Briffy |
| `mei_config` | Uma por conta: CNPJ, data de abertura, ocupações, percentual isento |
| `clients` (novas colunas) | `tipo` (PF/PJ) e `documento` |
| `transactions` (novas colunas) | `natureza`, `conta_origem`, `competencia`, `comprovante_path`, `dedutivel` |
| `mei_notas_fiscais` | Ligada à nota do Briffy: número, chave, data, valor, descrição, CNAE, PDF |
| `mei_das` | Por conta e mês: valor, data de pagamento, comprovante |
| `mei_service_templates` | Modelos padrão + os da conta |
| `mei_weekly_audits` | Resultado de cada auditoria |
| `ai_threads`, `ai_messages`, `ai_drafts` | Agente. Nome genérico: servem também ao assistente já planejado em `SAAS_PLANO.md` |

Detalhes:
- Recebimento ligado a demanda ou nota já nasce como `RECEITA_MEI`. A pergunta de natureza só aparece em
  lançamento avulso, o que evita interrogar o usuário a cada Pix.
- Retirada PJ -> PF é uma **saída** com natureza própria; não entra como despesa.
- As tabelas novas precisam entrar em "Exportar meus dados" (`database.ts`).
- Comprovantes: depósito privado do Supabase Storage. Hoje não existe nenhum.

## 4. Agente de IA

- **Onde roda:** Supabase Edge Function, com a chave guardada como segredo no servidor. Não criar
  `encrypted_api_key_ref` por usuário: o plano SaaS já prevê chave do Briffy e limite por plano
  (`ai_requests_month`).
- **Provedor:** começar só com OpenRouter, já decidido no plano. Manter a interface `AIProviderAdapter` para
  ligar o Gemini direto depois. A troca de provedor fica só para o dono, não para cada cliente.
- **Quem calcula:** o código. A IA entende o texto, propõe o rascunho e escreve o resumo; nunca soma valores.
- **Quem grava:** o usuário, ao aprovar. O servidor valida o rascunho de novo com Zod antes de gravar.
- **Perguntas pendentes:** definidas por regra (campo obrigatório vazio), não pela IA. Assim ela não "esquece".
- **Áudio:** gravar, transcrever, mostrar o texto editável e **apagar o áudio** em seguida, por privacidade.
  Testar o formato gravado no Android, no iPhone e no app de Windows; pode ser preciso converter.
- **LGPD:** o agente envia dados financeiros e de clientes a um terceiro. Pedir consentimento e mandar só o
  necessário, sem CPF ou CNPJ.

A **auditoria semanal** não precisa de IA: são consultas com regras fixas. Roda por botão desde o início e
por agendamento (`pg_cron`, disponível mas não instalado) depois.

## 5. Visual

O pedido exige fundo papel claro, mas o app hoje só tem o modo escuro da marca (grafite + terracota). Os
números alinhados, as cores chapadas e a ausência de vidro e neon já são regra global. Recomendo fazer o
módulo no tema atual: uma tela clara no meio do app escuro ficaria destoante, e o modo claro deve ser
feito para o app inteiro.

## 6. O que seus dados mostram hoje

- Recebido em 2026 (abril a dezembro, lançamentos pagos): **R$ 17.580,00**. O que está em aberto não está
  incluído, e recebimentos fora do Briffy também não.
- **Nenhuma despesa lançada.** Sem isso, Sobra Operacional e IRPF ficam sem sentido.
- 186 das 208 entradas não têm forma de pagamento, e nenhuma tem conta de origem.
- Clientes não têm tipo (PF/PJ) nem documento, então não dá para saber de quem falta nota.
- 12 demandas usam "flyer" no título: a descrição fiscal não pode copiar o título da demanda.

Sugestão: classificar a partir de **01/01/2027**, sem exigir a revisão de todo o ano de 2026.

## 7. Fases

| Fase | Entrega | Depende de |
|---|---|---|
| **1. Motor fiscal** | Tabelas, natureza e conta nos lançamentos, PF/PJ no cliente, termômetro do teto, DAS, nota fiscal por nota, testes (Vitest) | Decisões abaixo |
| **2. Auditoria e exportação** | Botão "Rodar auditoria", descrição técnica, IRPF estimado, CSV/JSON | Fase 1 |
| **3. Agente por texto** | Edge Function, OpenRouter, rascunho com aprovação, limite por plano | Chave da OpenRouter |
| **4. Áudio e automação** | Gravação, transcrição, auditoria às segundas, segundo provedor | Fase 3 |

Fora do escopo: emitir a NFS-e, pagar o DAS ou transmitir a DASN. O módulo organiza e confere.

Todas as telas levam o aviso: *"Ferramenta de organização e pré-cálculo. Não substitui contador nem a
decisão da Receita Federal."*

## 8. Decisões pendentes

1. **Seu CNPJ é MEI hoje? Com quais ocupações no CCMEI?** É a mais importante; leve a seção 2.3 ao contador.
2. Serviço no CPF somando no teto (2.1): confirmar com o contador. Até lá, o padrão deve ser somar.
3. Tema escuro atual ou modo claro no app inteiro?
4. O módulo entra em todos os planos ou só no Pro?

## 9. Fontes

- [Resolução CGSN 183/2025](https://www.legisweb.com.br/legislacao/?id=484849)
- [Resolução CGSN 140/2018](https://www.legisweb.com.br/legislacao/?id=360430)
- [Anexo XI, versão de 2018 (TJSC)](https://tjsc.jus.br/documents/27439/928669/Orienta%C3%A7%C3%A3o+t%C3%A9cnica+de+procedimento+cont%C3%A1bil+n%C2%BA+01-2017+-+Lista+de+atividades+permitidas+ao+MEI/a31abbb3-1782-4c9b-89b0-47f38b41782b)
- [Novo teto sancionado (Fenacon)](https://fenacon.org.br/noticias/sancionada-lei-que-amplia-limite-de-faturamento-do-mei/)
- [Pacote do MEI (gov.br)](https://www.gov.br/memp/pt-br/assuntos/noticias/congresso-aprova-pacote-do-mei-com-teto-de-ate-r-140-mil-dois-empregados-e-perdao-de-dividas-federais)
- [Condição do teto de 2028 (Soubrasília)](https://soubrasilia.com/lc-238-2026-mei-perdao-divida-uniao-teto-110-mil-2027-140-mil-2028/)
- [Limite do MEI e faixa de 20% (Cora)](https://www.cora.com.br/blog/limite-mei-2025/)
- [Designer gráfico pode ser MEI? (Contabilizei)](https://www.contabilizei.com.br/contabilizei-responde/designer-grafico-pode-ser-mei/)
- [Cálculo da parcela isenta](https://valorfinal.com.br/calculadora-imposto-de-renda-mei)
