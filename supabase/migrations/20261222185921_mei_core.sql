-- Parâmetros por ano: iguais para todas as contas, mantidos pelo Briffy
CREATE TABLE public.mei_parametros_ano (
  ano INTEGER PRIMARY KEY,
  teto_anual NUMERIC(12,2) NOT NULL,
  teto_mensal_abertura NUMERIC(12,2) NOT NULL,
  tolerancia_pct NUMERIC(5,2) NOT NULL DEFAULT 20,
  das_servicos NUMERIC(8,2),
  confirmado BOOLEAN NOT NULL DEFAULT true,
  fonte TEXT
);
ALTER TABLE public.mei_parametros_ano ENABLE ROW LEVEL SECURITY;
CREATE POLICY mei_parametros_read ON public.mei_parametros_ano FOR SELECT TO authenticated USING (true);
INSERT INTO public.mei_parametros_ano (ano, teto_anual, teto_mensal_abertura, das_servicos, confirmado, fonte) VALUES
  (2026,  81000,  6750.00, 86.05, true,  'LC 123/2006'),
  (2027, 110000,  9166.67, NULL,  true,  'LC 238/2026, art. 2'),
  (2028, 140000, 11666.67, NULL,  false, 'LC 238/2026, art. 3: depende do orcamento');

-- Configuração da conta
CREATE TABLE public.mei_config (
  user_id UUID PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  cnpj TEXT CHECK (cnpj IS NULL OR cnpj ~ '^[0-9A-Z]{12}[0-9]{2}$'),
  data_abertura DATE,
  ocupacoes JSONB NOT NULL DEFAULT '[]'::jsonb,          -- [{ "nome": "...", "cnae": "5912-0/99" }] do CCMEI
  conta_padrao TEXT CHECK (conta_padrao IN ('CONTA_PJ','CONTA_PF','CAIXA_ESPECIE','CARTAO_ESTUDIO')),
  percentual_isencao NUMERIC(5,2) NOT NULL DEFAULT 32 CHECK (percentual_isencao BETWEEN 0 AND 100),
  modelos_confirmados UUID[] NOT NULL DEFAULT '{}',      -- serviços técnicos aceitos uma vez; um não libera outro
  avisos_vistos TEXT[] NOT NULL DEFAULT '{}',            -- avisos já respondidos: não reaparecem no caixa
  documento_pf TEXT NOT NULL DEFAULT 'consolidada' CHECK (documento_pf IN ('individual','consolidada','dasn')),
  das_valor NUMERIC(8,2) CHECK (das_valor >= 0),
  inicio_controle DATE NOT NULL DEFAULT DATE '2027-01-01',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.clients
  ADD COLUMN tipo TEXT CHECK (tipo IN ('PF','PJ')),
  ADD COLUMN documento TEXT;

ALTER TABLE public.transactions
  ADD COLUMN natureza TEXT,
  ADD COLUMN conta_origem TEXT CHECK (conta_origem IN ('CONTA_PJ','CONTA_PF','CAIXA_ESPECIE','CARTAO_ESTUDIO')),
  ADD COLUMN dedutivel BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN comprovante_path TEXT,
  ADD CONSTRAINT transactions_natureza_check CHECK (
    natureza IS NULL
    OR (type = 'Entrada' AND natureza IN ('RECEITA_MEI','SERVICO_PF','APORTE_FAMILIA_REEMBOLSO','OUTRO_RENDIMENTO_PF'))
    OR (type = 'Saída' AND natureza IN ('DESPESA_OPERACIONAL','RETIRADA_PJ_PF','DAS'))
  );

-- Pagamento sem conta informada recebe a conta padrão (vale também para pay_invoice)
CREATE FUNCTION public.mei_preencher_conta() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.conta_origem IS NULL AND NEW.status = 'Pago' THEN
    NEW.conta_origem := (SELECT conta_padrao FROM mei_config WHERE user_id = NEW.user_id);
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.mei_preencher_conta() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER mei_conta_padrao BEFORE INSERT OR UPDATE OF status ON public.transactions
  FOR EACH ROW EXECUTE FUNCTION public.mei_preencher_conta();

-- Modelos de descrição: user_id vazio = padrão do Briffy
CREATE TABLE public.mei_service_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  descricao TEXT NOT NULL CHECK (descricao !~* '\mfl[yi]ers?\M'),
  descricao_preparo TEXT CHECK (descricao_preparo !~* '\mfl[yi]ers?\M'),
  natureza TEXT NOT NULL DEFAULT 'autoral' CHECK (natureza IN ('tecnico','perguntar','autoral','sem_ocupacao')),
  cnae TEXT,
  motivo TEXT NOT NULL DEFAULT '',                       -- por que este CNAE, em uma linha
  termos TEXT[] NOT NULL DEFAULT '{}',                   -- entregável (peso 2); minúsculas, sem acento
  contexto TEXT[] NOT NULL DEFAULT '{}',                 -- assunto (peso 1)
  verificar_ocupacao BOOLEAN NOT NULL DEFAULT true,      -- pede um aceite na primeira vez
  confirmar_sempre BOOLEAN NOT NULL DEFAULT false,       -- foto e filmagem: exige captação real
  ativo BOOLEAN NOT NULL DEFAULT true,
  CHECK (natureza IN ('tecnico','perguntar') OR cnae IS NULL)   -- criação autoral nunca guarda CNAE do MEI
);
CREATE INDEX idx_mei_templates_user ON public.mei_service_templates (user_id);
INSERT INTO public.mei_service_templates
  (user_id, nome, descricao, descricao_preparo, natureza, cnae, motivo, termos, contexto, verificar_ocupacao, confirmar_sempre) VALUES
  (NULL, 'Campanha de evento', 'Criação de peças gráficas digitais para divulgação do evento {projeto}, competência {competencia}.',
   NULL, 'autoral', NULL, '',
   '{flyer,flier,card,insta,instagram,campanha,post,feed,story,stories,convite,pacote de pecas}', '{evento,festa,show,divulgacao,atracao,lote,ingresso}', false, false),
  (NULL, 'Agenda mensal', 'Criação e atualização mensal de peças gráficas de agenda para {projeto}, competência {competencia}.',
   NULL, 'autoral', NULL, '',
   '{agenda,agenda de shows}', '{data,show}', false, false),
  (NULL, 'Identidade visual e marca', 'Desenvolvimento de identidade visual para {projeto}, competência {competencia}.',
   NULL, 'autoral', NULL, '',
   '{identidade visual,logo,logotipo,logomarca,branding,manual de aplicacao}', '{marca,evento,festa}', false, false),
  (NULL, 'Áudio publicitário', 'Produção de áudio publicitário para {projeto}, competência {competencia}.',
   NULL, 'sem_ocupacao', NULL, '',
   '{spot,jingle,audio,locucao,chamada de radio}', '{evento,festa,show}', false, false),
  (NULL, 'Motion design e edição de vídeo', 'Edição e pós-produção de vídeo para {projeto}, competência {competencia}.',
   NULL, 'tecnico', '5912-0/99', 'a entrega é vídeo editado ou animado',
   '{motion,video,animado,animada,animacao,animacoes,led,telao,vinheta,loop,teaser,render,reels}', '{corte,finalizacao,locucao,campanha,evento,festa,show}', false, false),
  (NULL, 'Preparação para impressão', 'Preparação técnica de arquivos para impressão de {projeto}, competência {competencia}.',
   NULL, 'tecnico', '1821-1/00', 'o arquivo já existia e foi só preparado para a gráfica',
   '{fechamento,cmyk,pantone,separacao de cores,prova de cor,gabarito}', '{grafica}', true, false),
  (NULL, 'Materiais impressos', 'Criação de arte para material impresso de {projeto}, competência {competencia}.',
   'Preparação técnica de arquivos para impressão de {projeto}, competência {competencia}.', 'perguntar', '1821-1/00', 'o arquivo já existia e foi só preparado para a gráfica',
   '{lona,faixa,banner,camisa,uniforme,impresso,impressao,outdoor,cartaz,panfleto,adesivo,cartao de visita,cardapio}', '{grafica}', true, false),
  (NULL, 'Capas e lançamentos musicais', 'Criação de arte de capa para {projeto}, competência {competencia}.',
   'Preparação técnica dos arquivos de capa de {projeto}, competência {competencia}.', 'perguntar', '1821-1/00', 'o arquivo já existia e foi só preparado para a gráfica',
   '{capa}', '{single,ep,album,dvd,lancamento,spotify}', true, false),
  (NULL, 'Press kit e dossiê', 'Criação e diagramação de material de apresentação para {projeto}, competência {competencia}.',
   'Digitação e formatação de documentos de {projeto}, competência {competencia}.', 'perguntar', '8219-9/99', 'o conteúdo já existia e foi só digitado e formatado',
   '{press kit,presskit,epk,dossie,rider,portfolio tecnico,documento}', '{apresentacao}', true, false),
  (NULL, 'Fotografia', 'Produção fotográfica de {projeto}, competência {competencia}.',
   NULL, 'tecnico', '7420-0/01', 'houve captação de fotos no local',
   '{ensaio fotografico,sessao de fotos,cobertura fotografica,fotografia}', '{}', false, true),
  (NULL, 'Filmagem de evento', 'Filmagem de {projeto}, competência {competencia}.',
   NULL, 'tecnico', '7420-0/04', 'houve captação de vídeo no local',
   '{filmagem,captacao de video,cobertura em video}', '{}', false, true);

-- Notas fiscais emitidas fora do Briffy
CREATE TABLE public.mei_notas_fiscais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  numero TEXT NOT NULL,
  chave TEXT,
  data_emissao DATE NOT NULL,
  valor NUMERIC(12,2) NOT NULL CHECK (valor > 0),
  tomador_tipo TEXT NOT NULL CHECK (tomador_tipo IN ('PF','PJ')),
  consolidada BOOLEAN NOT NULL DEFAULT false,
  descricao TEXT NOT NULL CHECK (descricao !~* '\mfl[yi]ers?\M'),
  cnae TEXT,
  pdf_path TEXT,
  cancelada_em DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (NOT consolidada OR tomador_tipo = 'PF')
);
CREATE INDEX idx_mei_nf_user_data ON public.mei_notas_fiscais (user_id, data_emissao);
CREATE UNIQUE INDEX uq_mei_nf_chave ON public.mei_notas_fiscais (user_id, chave) WHERE chave IS NOT NULL;

-- O que cada nota fiscal cobre
CREATE TABLE public.mei_nf_itens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  nf_id UUID NOT NULL REFERENCES public.mei_notas_fiscais(id) ON DELETE CASCADE,
  invoice_id UUID REFERENCES public.invoices(id) ON DELETE CASCADE,
  task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE CASCADE,
  valor NUMERIC(12,2) NOT NULL CHECK (valor > 0),
  CHECK (num_nonnulls(invoice_id, task_id, transaction_id) = 1)
);
CREATE INDEX idx_mei_nf_itens_nf ON public.mei_nf_itens (nf_id);
CREATE INDEX idx_mei_nf_itens_user ON public.mei_nf_itens (user_id);
CREATE INDEX idx_mei_nf_itens_invoice ON public.mei_nf_itens (invoice_id);
CREATE INDEX idx_mei_nf_itens_task ON public.mei_nf_itens (task_id);
CREATE INDEX idx_mei_nf_itens_tx ON public.mei_nf_itens (transaction_id);

-- Descrição técnica de cada trabalho. Aviso nunca impede o lançamento
CREATE TABLE public.mei_descricoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  invoice_id UUID UNIQUE REFERENCES public.invoices(id) ON DELETE CASCADE,
  task_id UUID UNIQUE REFERENCES public.tasks(id) ON DELETE CASCADE,
  transaction_id UUID UNIQUE REFERENCES public.transactions(id) ON DELETE CASCADE,
  template_id UUID REFERENCES public.mei_service_templates(id) ON DELETE SET NULL,
  descricao_nota TEXT NOT NULL CHECK (descricao_nota !~* '\mfl[yi]ers?\M'),
  partes JSONB,                                          -- pacote: uma entrada por serviço, com valor e situação
  observacao_interna TEXT,                               -- texto original; nunca sai em nota, PDF ou WhatsApp
  cnae TEXT,
  audit_status TEXT NOT NULL CHECK (audit_status IN ('OK','REESCRITO_AUTO','ATENCAO_ESCOPO')),
  decisao TEXT NOT NULL DEFAULT 'pendente' CHECK (decisao IN ('pendente','aceita','revisao_contabil')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(invoice_id, task_id, transaction_id) = 1)
);
CREATE INDEX idx_mei_descricoes_user ON public.mei_descricoes (user_id);
CREATE INDEX idx_mei_descricoes_template ON public.mei_descricoes (template_id);

-- DAS: a situação (pendente, pago, atrasado) é calculada na tela
CREATE TABLE public.mei_das (
  user_id UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  competencia DATE NOT NULL CHECK (EXTRACT(DAY FROM competencia) = 1),
  vencimento DATE NOT NULL,
  valor NUMERIC(8,2) NOT NULL CHECK (valor >= 0),
  pago_em DATE,
  comprovante_path TEXT,
  transaction_id UUID REFERENCES public.transactions(id) ON DELETE SET NULL,
  PRIMARY KEY (user_id, competencia)
);
CREATE INDEX idx_mei_das_tx ON public.mei_das (transaction_id);

-- RLS: cada conta só vê e grava o que é dela
ALTER TABLE public.mei_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mei_service_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mei_notas_fiscais ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mei_nf_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mei_das ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mei_descricoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY mei_descricoes_own ON public.mei_descricoes FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid())
    AND (invoice_id IS NULL OR EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = (SELECT auth.uid())))
    AND (task_id IS NULL OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.user_id = (SELECT auth.uid())))
    AND (transaction_id IS NULL OR EXISTS (SELECT 1 FROM public.transactions x WHERE x.id = transaction_id AND x.user_id = (SELECT auth.uid())))
    AND (template_id IS NULL OR EXISTS (SELECT 1 FROM public.mei_service_templates m WHERE m.id = template_id AND (m.user_id IS NULL OR m.user_id = (SELECT auth.uid())))));
CREATE POLICY mei_config_own ON public.mei_config FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY mei_templates_read ON public.mei_service_templates FOR SELECT TO authenticated
  USING (user_id IS NULL OR user_id = (SELECT auth.uid()));
CREATE POLICY mei_templates_insert ON public.mei_service_templates FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY mei_templates_update ON public.mei_service_templates FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY mei_templates_delete ON public.mei_service_templates FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY mei_nf_own ON public.mei_notas_fiscais FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY mei_nf_itens_own ON public.mei_nf_itens FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid())
    AND EXISTS (SELECT 1 FROM public.mei_notas_fiscais n WHERE n.id = nf_id AND n.user_id = (SELECT auth.uid()))
    AND (invoice_id IS NULL OR EXISTS (SELECT 1 FROM public.invoices i WHERE i.id = invoice_id AND i.user_id = (SELECT auth.uid())))
    AND (task_id IS NULL OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id AND t.user_id = (SELECT auth.uid())))
    AND (transaction_id IS NULL OR EXISTS (SELECT 1 FROM public.transactions x WHERE x.id = transaction_id AND x.user_id = (SELECT auth.uid()))));
CREATE POLICY mei_das_own ON public.mei_das FOR ALL TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));

-- Nota fiscal e itens gravados juntos: ou tudo, ou nada
CREATE FUNCTION public.mei_salvar_nf(p_nf JSONB, p_itens JSONB DEFAULT '[]'::jsonb) RETURNS UUID
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_id UUID;
  v_soma NUMERIC;
BEGIN
  SELECT COALESCE(SUM((i->>'valor')::NUMERIC), 0) INTO v_soma FROM jsonb_array_elements(p_itens) i;
  IF v_soma > (p_nf->>'valor')::NUMERIC THEN
    RAISE EXCEPTION 'NF_ITENS_ACIMA_DO_VALOR';
  END IF;
  INSERT INTO mei_notas_fiscais (user_id, numero, chave, data_emissao, valor, tomador_tipo, consolidada, descricao, cnae, pdf_path)
  VALUES (auth.uid(), p_nf->>'numero', NULLIF(p_nf->>'chave', ''), (p_nf->>'data_emissao')::DATE, (p_nf->>'valor')::NUMERIC,
          p_nf->>'tomador_tipo', COALESCE((p_nf->>'consolidada')::BOOLEAN, false), p_nf->>'descricao',
          NULLIF(p_nf->>'cnae', ''), NULLIF(p_nf->>'pdf_path', ''))
  RETURNING id INTO v_id;
  INSERT INTO mei_nf_itens (user_id, nf_id, invoice_id, task_id, transaction_id, valor)
  SELECT auth.uid(), v_id, (i->>'invoice_id')::UUID, (i->>'task_id')::UUID, (i->>'transaction_id')::UUID, (i->>'valor')::NUMERIC
    FROM jsonb_array_elements(p_itens) i;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.mei_salvar_nf(JSONB, JSONB) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mei_salvar_nf(JSONB, JSONB) TO authenticated;

-- Marca o DAS como pago e lança a saída no caixa. Repetir não duplica
CREATE FUNCTION public.mei_pagar_das(p_competencia DATE, p_vencimento DATE, p_valor NUMERIC, p_pago_em DATE, p_conta TEXT DEFAULT NULL)
RETURNS UUID
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE
  v_tx UUID;
BEGIN
  INSERT INTO mei_das (user_id, competencia, vencimento, valor)
  VALUES (auth.uid(), p_competencia, p_vencimento, p_valor)
  ON CONFLICT (user_id, competencia) DO NOTHING;
  SELECT transaction_id INTO v_tx FROM mei_das
   WHERE user_id = auth.uid() AND competencia = p_competencia FOR UPDATE;
  IF v_tx IS NULL THEN
    INSERT INTO transactions (user_id, description, value, type, date, status, category, natureza, conta_origem)
    VALUES (auth.uid(), 'DAS MEI ' || to_char(p_competencia, 'MM/YYYY'), p_valor, 'Saída', p_pago_em, 'Pago', 'Impostos', 'DAS', p_conta)
    RETURNING id INTO v_tx;
  ELSE
    UPDATE transactions SET value = p_valor, date = p_pago_em, conta_origem = COALESCE(p_conta, conta_origem) WHERE id = v_tx;
  END IF;
  UPDATE mei_das SET valor = p_valor, vencimento = p_vencimento, pago_em = p_pago_em, transaction_id = v_tx
   WHERE user_id = auth.uid() AND competencia = p_competencia;
  RETURN v_tx;
END;
$$;
REVOKE ALL ON FUNCTION public.mei_pagar_das(DATE, DATE, NUMERIC, DATE, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.mei_pagar_das(DATE, DATE, NUMERIC, DATE, TEXT) TO authenticated;
