-- Ao excluir a conta (auth.users), todos os dados dela são apagados junto.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients','services','invoices','tasks','transactions','budgets','reminders','albums','portfolio_assets'] LOOP
    EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', t, t || '_user_id_fkey');
    EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE', t, t || '_user_id_fkey');
  END LOOP;
END $$;
