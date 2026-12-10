-- Excluir a própria conta (LGPD). Apaga auth.users do usuário logado; os dados
-- saem junto pelas chaves com ON DELETE CASCADE. A conta "Dono" é protegida.
CREATE OR REPLACE FUNCTION public.delete_my_account()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'NOT_AUTHENTICATED';
  END IF;
  IF EXISTS (SELECT 1 FROM account_plans WHERE user_id = v_uid AND plan_id = 'owner') THEN
    RAISE EXCEPTION 'OWNER_ACCOUNT_PROTECTED';
  END IF;
  DELETE FROM auth.users WHERE id = v_uid;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_my_account() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_my_account() TO authenticated;
