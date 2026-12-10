# Contas, convites e planos (Briffy – Fase 1)

## Ordem para publicar
1. Rodar as migrações `supabase/migrations/20261208*.sql`, em ordem (já aplicadas no projeto atual).
2. Só depois fazer o deploy na VPS. (Sem a migration, a tela de primeiros passos não consegue salvar.)

## Ajustes no painel do Supabase (Authentication)
- **Sign In / Providers → Email**: "Allow new users to sign up" ligado.
  "Confirm email" ligado é o recomendado (o app mostra "Confirme seu e-mail").
- **URL Configuration**:
  - Site URL: `https://sistema.gvitor.com.br` (depois `https://briffy.com.br`)
  - Redirect URLs: `https://sistema.gvitor.com.br/**` e `http://localhost:3000/**`
- E-mails (confirmação e senha): o envio padrão do Supabase tem limite baixo por hora.
  Para vender, configurar um SMTP próprio (ex.: Resend, Brevo) em Authentication → Emails.

## Modo de cadastro
```sql
-- 'invite' = só com convite (padrão) | 'open' = qualquer um entra no plano free | 'closed' = ninguém
UPDATE app_config SET value = 'invite' WHERE key = 'signup_mode';
```

## Criar convites
```sql
-- 1 convite de uso único, plano beta, vale 30 dias
INSERT INTO invites (code, plan_id, max_uses, expires_at, note)
VALUES ('BRIFFY-' || upper(substr(md5(random()::text), 1, 6)), 'beta', 1, now() + interval '30 days', 'Designer: Fulano')
RETURNING code;

-- Ver convites e quantas vezes foram usados
SELECT code, plan_id, used_count, max_uses, expires_at, note FROM invites ORDER BY created_at DESC;
```
Link pronto para mandar: `https://sistema.gvitor.com.br/cadastro?convite=CODIGO`

## Planos
```sql
-- Catálogo (limites usados nas próximas fases: espaço do portfólio, projetos, IA)
SELECT * FROM plans;

-- Ver o plano de cada conta
SELECT u.email, a.plan_id, a.status, a.created_at
FROM account_plans a JOIN auth.users u ON u.id = a.user_id ORDER BY a.created_at;

-- Trocar o plano de alguém
UPDATE account_plans SET plan_id = 'pro', updated_at = now()
WHERE user_id = (SELECT id FROM auth.users WHERE email = 'fulano@email.com');
```
O usuário só consegue **ler** o próprio plano; não há como mudar pelo app.
Contas que já existiam quando a migration rodou ficaram no plano `owner` (Dono).
