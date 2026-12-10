-- Endurece segurança apontada pelo linter do Supabase.
-- handle_new_user é função de trigger: não deve ser chamável pela API.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- search_path fixo nas funções de fatura.
ALTER FUNCTION public.pay_invoice(uuid, date, text) SET search_path = public;
ALTER FUNCTION public.reopen_invoice(uuid) SET search_path = public;
