# Briefing de identidade visual: Briffy

## 1. O projeto
**Briffy** é um sistema para designers freelancers organizarem o trabalho do pedido ao pagamento:
clientes, demandas (Kanban), notas, cobrança por PIX e WhatsApp, fluxo de caixa, orçamentos e
um **portfólio** público com modelos prontos. Funciona no navegador, Android e Windows.
Nasceu do sistema interno do GVITOR DESIGN e passa a ser vendido por assinatura (SaaS), primeiro no Brasil.

Nome: vem de *brief*, o pedido do cliente, o começo de todo job. Domínio: briffy.com.br.

## 2. Público
- Designers freelancers e pequenos estúdios (1 a 3 pessoas), 20 a 40 anos.
- Social media, identidade visual, motion, eventos e flyers.
- Usam muito o celular e o WhatsApp; têm olho treinado: percebem na hora quando algo é genérico.
- Dor: trabalho espalhado em WhatsApp, planilha e bloco de notas; cobrança esquecida; portfólio desatualizado.

## 3. Problema da identidade atual (o que mudar)
A interface atual tem a "cara de IA" típica de SaaS gerado:
- Roxo neon + azul em degradê, brilhos (glow) e manchas desfocadas no fundo
  (hoje: 76 sombras de brilho, 63 efeitos de vidro desfocado, 34 degradês no código).
- Tudo em negrito pesado e rótulos minúsculos em CAIXA ALTA espaçada (mais de 250 ocorrências).
- Cantos muito arredondados, cartões de vidro, ícone genérico de "painel".
- Inter como única fonte, sem personalidade.

## 4. Personalidade desejada
**Estúdio de verdade, não robô.** Feito por designer, para designer.
- Humano, prático, confiável com dinheiro.
- Com assinatura gráfica: lembrar papel, prancheta, prova de impressão, marcações de corte, carimbo de "aprovado".
- Calmo no dia a dia (é ferramenta de trabalho de horas), com um toque de cor forte nos pontos de ação.
- Palavras-chave: **artesanal, editorial, direto, quente, organizado.**
- Não é: futurista, "tech", neon, gamer, corporativo frio.

## 5. Cor (sem roxo)
Pedido: sair do roxo. Direções para explorar (escolher uma):

| Direção | Principal | Apoio | Sensação |
|---|---|---|---|
| **A. Terracota (recomendada)** | laranja-tijolo / terracota | papel off-white, grafite, verde-oliva para "pago" | Quente, de estúdio, papelaria, foge dos SaaS azuis e roxos |
| B. Musgo + limão | verde-musgo escuro | amarelo-limão como destaque | Editorial, revista, natureza |
| C. Cobalto + creme | azul-cobalto vivo | creme, preto | Gráfico suíço, impressão; risco: azul é comum em SaaS |

Regras para a paleta:
- 1 cor principal de ação + neutros quentes (papel, grafite) + cores de estado: pago, pendente, atrasado.
  As cores de estado precisam ser diferentes da principal.
- Funcionar em **modo escuro e modo claro** (hoje o app é escuro; o claro é desejável).
- Contraste mínimo **WCAG AA** (4,5:1 em texto) nos dois modos.
- Sem degradês como base da marca; cor chapada.

## 6. Tipografia
- Uma fonte de títulos com personalidade + uma de texto muito legível em telas pequenas e números (valores em R$).
- Números tabulares obrigatórios (tabelas de valores alinhadas).
- Gratuita para web (Google Fonts ou licença livre), com acentos do português.
- Sugestões para testar: Bricolage Grotesque, Instrument Sans, General Sans, Satoshi (títulos);
  Inter, Manrope ou IBM Plex Sans (texto).
- Menos CAIXA ALTA: só em rótulos curtos, e com peso médio, não preto.

## 7. Logo
- Logotipo "Briffy" + símbolo que funcione sozinho em **ícone de app (Android/Windows) e favicon 16 px**.
- Ideias de partida (não obrigatórias): o "ff" como ligadura; uma folha/brief com canto dobrado;
  marca de corte de impressão; balão de conversa (o pedido do cliente) virando página.
- Versões: horizontal, vertical, só símbolo, monocromática (preto e branco), negativa.
- Ícone Android: símbolo dentro da área segura central (~66% do quadrado), fundo de cor chapada.

## 8. Onde a identidade aparece
1. App: login, menu lateral, painel, Kanban, financeiro, modais, barra de navegação do celular.
2. Documentos para o cliente final: nota/comprovante em PDF, orçamento, mensagem de WhatsApp.
   Neles, a marca que aparece é **a do designer que usa o Briffy**; o Briffy aparece só discreto
   ("emitido via Briffy"). A identidade precisa ser neutra o suficiente para não brigar com a marca do usuário.
3. Portfólio público (5 a 6 modelos): o protagonista é o trabalho do designer; Briffy só no rodapé.
4. Site de vendas, Instagram do Briffy, ícone na loja/instalador, e-mails (confirmação de conta, senha).

## 9. Entregáveis
- Logo (versões acima) em SVG e PNG; ícone de app 1024 px e favicon.
- Paleta com códigos HEX para modo claro e escuro + cores de estado.
- Tipografia (fontes, pesos, tamanhos de título/texto/rótulo).
- Mini guia de interface: botão principal e secundário, campo de texto, cartão, etiqueta de status,
  raio de canto, sombra (pouca ou nenhuma), espaçamentos.
- 3 telas de referência aplicadas: **login, painel (celular) e nota em PDF**.
- Opcional: estilo de ícones e de ilustração/fotos.

## 10. Restrições técnicas
- O app usa Tailwind: as cores viram variáveis (`--primary-color` etc.), então a paleta precisa ter
  tons de 50 a 900 da cor principal.
- Tem que ficar bom em celular Android com tela de 360 px de largura.
- Evitar efeitos caros (desfoque, brilho): pesam em celular simples.

## 11. Referências de clima (pesquisar)
Papelaria e provas de gráfica, revistas editoriais, cadernos de croqui, etiquetas de arquivo,
carimbos. Interfaces calmas e de cor chapada (ex.: Linear em modo claro, Are.na, Notion Calendar),
sem copiar.
