-- =================================================================
-- Briffy - Fase 1: contas de clientes (multi-conta)
--
-- 1. Marca de cada conta em user_settings (nome do negócio) + data em que
--    terminou os primeiros passos.
-- 2. Planos e limites (catálogo) e o plano de cada conta. O usuário só LÊ o
--    próprio plano; quem muda é o dono do sistema (SQL / painel futuro).
-- 3. Convites: enquanto não há cobrança, só entra quem tem um código.
-- 4. Ao criar a conta (auth.users) o banco valida o convite e já cria o plano
--    e as configurações da conta nova.
--
-- Idempotente: pode rodar mais de uma vez.
-- =================================================================

BEGIN;

-- 1. Marca por conta ------------------------------------------------
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS business_name TEXT;
ALTER TABLE public.user_settings ADD COLUMN IF NOT EXISTS onboarded_at TIMESTAMPTZ;

-- 2. Planos ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.plans (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  price_monthly NUMERIC(10,2) NOT NULL DEFAULT 0,
  storage_mb INTEGER NOT NULL DEFAULT 0,          -- espaço no R2 (portfólio)
  max_portfolio_projects INTEGER NOT NULL DEFAULT 0,
  ai_requests_month INTEGER NOT NULL DEFAULT 0,   -- uso do assistente de IA
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.plans (id, name, price_monthly, storage_mb, max_portfolio_projects, ai_requests_month) VALUES
  ('owner', 'Dono',  0, 102400, 1000, 10000),
  ('beta',  'Beta',  0,   2048,   30,   200),
  ('free',  'Grátis', 0,   500,    5,    20),
  ('pro',   'Pro',  49,  10240,  200,  1000)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "plans_read" ON public.plans;
CREATE POLICY "plans_read" ON public.plans FOR SELECT TO authenticated USING (active);

CREATE TABLE IF NOT EXISTS public.account_plans (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan_id TEXT NOT NULL REFERENCES public.plans(id),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','trialing','past_due','canceled')),
  trial_ends_at TIMESTAMPTZ,
  invite_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.account_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "account_plans_read_own" ON public.account_plans;
CREATE POLICY "account_plans_read_own" ON public.account_plans FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
-- Sem policy de INSERT/UPDATE/DELETE: o usuário não consegue trocar o próprio plano.

-- 3. Convites e modo de cadastro ------------------------------------
CREATE TABLE IF NOT EXISTS public.invites (
  code TEXT PRIMARY KEY,
  plan_id TEXT NOT NULL DEFAULT 'beta' REFERENCES public.plans(id),
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
-- Sem policies: ninguém lê convites pelo app (só via funções abaixo / SQL do dono).

CREATE TABLE IF NOT EXISTS public.app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
ALTER TABLE public.app_config ENABLE ROW LEVEL SECURITY;
-- 'invite' = só com convite | 'open' = qualquer um (plano free) | 'closed' = ninguém
INSERT INTO public.app_config (key, value) VALUES ('signup_mode', 'invite')
ON CONFLICT (key) DO NOTHING;

-- Confere um convite antes de enviar o cadastro (para mostrar o erro na hora).
CREATE OR REPLACE FUNCTION public.check_invite(p_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN (SELECT value FROM app_config WHERE key = 'signup_mode') = 'open' THEN TRUE
    WHEN (SELECT value FROM app_config WHERE key = 'signup_mode') = 'closed' THEN FALSE
    ELSE EXISTS (
      SELECT 1 FROM invites
      WHERE code = upper(trim(p_code))
        AND used_count < max_uses
        AND (expires_at IS NULL OR expires_at > NOW())
    )
  END;
$$;

CREATE OR REPLACE FUNCTION public.signup_mode()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT value FROM app_config WHERE key = 'signup_mode'), 'invite');
$$;

REVOKE ALL ON FUNCTION public.check_invite(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.signup_mode() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.check_invite(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.signup_mode() TO anon, authenticated;

-- 4. Conta nova -----------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_mode TEXT := COALESCE((SELECT value FROM app_config WHERE key = 'signup_mode'), 'invite');
  v_code TEXT := upper(trim(COALESCE(NEW.raw_user_meta_data->>'invite_code', '')));
  v_plan TEXT := 'free';
  v_invite invites%ROWTYPE;
BEGIN
  IF v_mode = 'closed' THEN
    RAISE EXCEPTION 'SIGNUP_CLOSED';
  END IF;

  IF v_code <> '' THEN
    SELECT * INTO v_invite FROM invites WHERE code = v_code FOR UPDATE;
    IF FOUND AND v_invite.used_count < v_invite.max_uses
       AND (v_invite.expires_at IS NULL OR v_invite.expires_at > NOW()) THEN
      UPDATE invites SET used_count = used_count + 1 WHERE code = v_code;
      v_plan := v_invite.plan_id;
    ELSIF v_mode = 'invite' THEN
      RAISE EXCEPTION 'INVITE_INVALID';
    END IF;
  ELSIF v_mode = 'invite' THEN
    RAISE EXCEPTION 'INVITE_REQUIRED';
  END IF;

  INSERT INTO account_plans (user_id, plan_id, invite_code)
  VALUES (NEW.id, v_plan, NULLIF(v_code, ''))
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO user_settings (user_id, name, business_name)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'name', NEW.raw_user_meta_data->>'name')
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Função de trigger: ninguém chama pela API.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 5. Contas que já existem viram "Dono" ------------------------------
INSERT INTO public.account_plans (user_id, plan_id)
SELECT u.id, 'owner' FROM auth.users u
ON CONFLICT (user_id) DO NOTHING;

COMMIT;
