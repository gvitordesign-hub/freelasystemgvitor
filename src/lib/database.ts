
import { CONFIG_PADRAO, type ConfigMei, type DasPago } from '@/lib/mei';
import { supabase } from './supabase';
import { getLocalDateString } from '../utils/dateUtils';
import { Client, Task, Transaction, Album, Service, Budget, Invoice, Reminder, UserStats, AppState, Holiday, AccountPlan } from '../types';

const getUserId = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user?.id) {
        throw new Error('Usuário não autenticado. Faça login para continuar.');
    }
    return user.id;
};

// ---------------------------------------------------------------
// Legado: antes das colunas existirem no Supabase, alguns valores
// ficavam apenas no localStorage / dentro do briefing. Estes helpers
// existem SOMENTE para enviar esses dados ao banco uma vez
// (Configurações → "Enviar dados locais para o banco").
// ---------------------------------------------------------------
const DELIVERABLES_REGEX = /\n?<!--GV_DELIVERABLES:[\s\S]*?-->/g;

export const extractDeliverablesFromBriefing = (briefing?: string): any[] | null => {
    if (!briefing) return null;
    const match = briefing.match(/<!--GV_DELIVERABLES:([\s\S]*?)-->/);
    if (!match) return null;
    try {
        const parsed = JSON.parse(match[1]);
        return Array.isArray(parsed) ? parsed : null;
    } catch {
        return null;
    }
};

export const cleanBriefing = (briefing?: string): string => {
    if (!briefing) return '';
    return briefing.replace(DELIVERABLES_REGEX, '').trim();
};

const readLocalJson = (key: string): Record<string, any> => {
    try {
        return JSON.parse(localStorage.getItem(key) || '{}');
    } catch {
        return {};
    }
};

export const getLegacyLocalData = () => ({
    customValues: readLocalJson('invoice_custom_values_cache') as Record<string, number | null>,
    deliverables: readLocalJson('task_deliverables_cache') as Record<string, any[]>
});

export const clearLegacyLocalData = () => {
    try {
        localStorage.removeItem('invoice_custom_values_cache');
        localStorage.removeItem('task_deliverables_cache');
    } catch { /* ignore */ }
};

// ---------------------------------------------------------------
// Mappers banco (snake_case) -> app (camelCase)
// ---------------------------------------------------------------
const mapTask = (t: any): Task => {
    const fromBriefing = extractDeliverablesFromBriefing(t.briefing);
    const deliverables = Array.isArray(t.deliverables) && t.deliverables.length > 0
        ? t.deliverables
        : (fromBriefing || []);
    return {
        ...t,
        clientId: t.client_id,
        invoiceId: t.invoice_id,
        addToPortfolio: t.add_to_portfolio,
        value: Number(t.value) || 0,
        position: t.position || 0,
        briefing: cleanBriefing(t.briefing),
        deliverables
    } as Task;
};

const mapTransaction = (t: any): Transaction => ({
    ...t,
    value: Number(t.value) || 0,
    taskId: t.task_id,
    invoiceId: t.invoice_id,
    clientId: t.client_id ?? null,
    abatement: !!t.abatement
}) as Transaction;

const mapInvoice = (i: any): Invoice => ({
    ...i,
    clientId: i.client_id,
    createdAt: i.created_at,
    paidAt: i.paid_at ?? null,
    customValue: i.custom_value !== undefined && i.custom_value !== null ? Number(i.custom_value) : null
}) as Invoice;

export const db = {
    // Clients
    clients: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('clients').select('*').eq('user_id', userId).order('created_at');
            if (error) throw error;
            return data as Client[];
        },
        async create(client: Omit<Client, 'id'>) {
            const userId = await getUserId();
            const { data, error } = await supabase.from('clients').insert({ ...client, user_id: userId }).select().single();
            if (error) throw error;
            return data as Client;
        },
        async update(id: string, client: Partial<Client>) {
            const userId = await getUserId();
            const { data, error } = await supabase.from('clients').update(client).eq('id', id).eq('user_id', userId).select().single();
            if (error) throw error;
            return data as Client;
        },
        async delete(id: string) {
            const userId = await getUserId();

            // 1. Unlink related tasks to prevent foreign key constraint violations
            try {
                await supabase.from('tasks').update({ client_id: null }).eq('client_id', id).eq('user_id', userId);
            } catch (err) {
                console.warn('Could not unlink tasks from client:', err);
            }

            // 2. Unlink related invoices to prevent foreign key constraint violations
            try {
                await supabase.from('invoices').update({ client_id: null }).eq('client_id', id).eq('user_id', userId);
            } catch (err) {
                console.warn('Could not unlink invoices from client:', err);
            }

            // 3. Remove budgets associated with this client
            try {
                await supabase.from('budgets').delete().eq('client_id', id).eq('user_id', userId);
            } catch (err) {
                console.warn('Could not delete client budgets:', err);
            }

            // 4. Delete the client itself
            const { error } = await supabase.from('clients').delete().eq('id', id).eq('user_id', userId);
            if (error) {
                // Fallback for legacy records created before strict user isolation
                const fallback = await supabase.from('clients').delete().eq('id', id);
                if (fallback.error) throw fallback.error;
            }
        }
    },

    // Tasks
    tasks: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('tasks').select('*').eq('user_id', userId).order('position', { ascending: true });
            if (error) throw error;
            return data.map(mapTask);
        },
        async create(task: Omit<Task, 'id'>) {
            const userId = await getUserId();
            const dateStr = task.date ? (task.date.includes('T') ? task.date.split('T')[0] : task.date) : undefined;
            const payload: any = {
                title: task.title,
                client_id: task.clientId,
                invoice_id: task.invoiceId,
                value: task.value,
                day: task.day,
                date: dateStr,
                status: task.status,
                category: task.category,
                briefing: task.briefing,
                add_to_portfolio: task.addToPortfolio,
                position: task.position || 0,
                deliverables: task.deliverables ?? [],
                user_id: userId
            };
            const { data, error } = await supabase.from('tasks').insert(payload).select().single();
            if (error) throw error;
            return mapTask(data);
        },
        async update(id: string, task: Partial<Task>) {
            const userId = await getUserId();
            const transformed: any = { ...task };
            delete transformed.id;
            delete transformed.user_id;
            if (task.clientId !== undefined) { transformed.client_id = task.clientId; delete transformed.clientId; }
            if (task.invoiceId !== undefined) { transformed.invoice_id = task.invoiceId; delete transformed.invoiceId; }
            if (task.addToPortfolio !== undefined) { transformed.add_to_portfolio = task.addToPortfolio; delete transformed.addToPortfolio; }
            if (transformed.date && transformed.date.includes('T')) {
                transformed.date = transformed.date.split('T')[0];
            }

            Object.keys(transformed).forEach(k => {
                if (transformed[k] === undefined) delete transformed[k];
            });

            const { data, error } = await supabase.from('tasks').update(transformed).eq('id', id).eq('user_id', userId).select().single();
            if (error) throw error;
            return mapTask(data);
        },
        async delete(id: string) {
            const userId = await getUserId();
            const { error } = await supabase.from('tasks').delete().eq('id', id).eq('user_id', userId);
            if (error) throw error;
        }
    },

    // Transactions
    transactions: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('transactions').select('*').eq('user_id', userId).order('date', { ascending: false });
            if (error) throw error;
            return data.map(mapTransaction);
        },
        async findEntradaByTask(taskId: string) {
            const userId = await getUserId();
            const { data, error } = await supabase.from('transactions').select('*')
                .eq('user_id', userId).eq('task_id', taskId).eq('type', 'Entrada').maybeSingle();
            if (error) throw error;
            return data ? mapTransaction(data) : null;
        },
        async create(tx: Omit<Transaction, 'id'>) {
            const userId = await getUserId();
            const dateStr = tx.date ? (tx.date.includes('T') ? tx.date.split('T')[0] : tx.date) : getLocalDateString();
            const payload: any = {
                description: tx.description,
                value: tx.value,
                type: tx.type,
                date: dateStr,
                status: tx.status,
                category: tx.category,
                task_id: tx.taskId,
                invoice_id: tx.invoiceId,
                method: tx.method,
                abatement: tx.abatement,
                client_id: tx.clientId || undefined,
                user_id: userId
            };
            Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);
            const { data, error } = await supabase.from('transactions').insert(payload).select().single();
            if (error) throw error;
            return mapTransaction(data);
        },
        async update(id: string, tx: Partial<Transaction>) {
            const userId = await getUserId();
            const transformed: any = { ...tx };
            delete transformed.id;
            delete transformed.user_id;
            if (tx.taskId !== undefined) { transformed.task_id = tx.taskId; delete transformed.taskId; }
            if (tx.invoiceId !== undefined) { transformed.invoice_id = tx.invoiceId; delete transformed.invoiceId; }
            if (tx.clientId !== undefined) { transformed.client_id = tx.clientId || null; }
            delete transformed.clientId;
            if (transformed.date && transformed.date.includes('T')) {
                transformed.date = transformed.date.split('T')[0];
            }
            Object.keys(transformed).forEach(k => {
                if (transformed[k] === undefined) delete transformed[k];
            });

            const { data, error } = await supabase.from('transactions').update(transformed).eq('id', id).eq('user_id', userId).select().single();
            if (error) throw error;
            return mapTransaction(data);
        },
        async delete(id: string) {
            const userId = await getUserId();
            const { error } = await supabase.from('transactions').delete().eq('id', id).eq('user_id', userId);
            if (error) throw error;
        }
    },

    // Services
    services: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('services').select('*').eq('user_id', userId).order('name');
            if (error) throw error;
            return data.map(s => ({ ...s, baseValue: s.base_value })) as Service[];
        },
        async create(service: Omit<Service, 'id'>) {
            const userId = await getUserId();
            const { data, error } = await supabase.from('services').insert({
                name: service.name,
                description: service.description,
                base_value: service.baseValue,
                user_id: userId
            }).select().single();
            if (error) throw error;
            return { ...data, baseValue: data.base_value } as Service;
        },
        async update(id: string, service: Partial<Service>) {
            const userId = await getUserId();
            const transformed: any = { ...service };
            if (service.baseValue !== undefined) { transformed.base_value = service.baseValue; delete transformed.baseValue; }
            const { data, error } = await supabase.from('services').update(transformed).eq('id', id).eq('user_id', userId).select().single();
            if (error) throw error;
            return { ...data, baseValue: data.base_value } as Service;
        },
        async delete(id: string) {
            const userId = await getUserId();
            const { error } = await supabase.from('services').delete().eq('id', id).eq('user_id', userId);
            if (error) throw error;
        }
    },

    // Invoices
    invoices: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('invoices').select('*').eq('user_id', userId).order('created_at', { ascending: false });
            if (error) throw error;
            return data.map(mapInvoice);
        },
        async create(invoice: Omit<Invoice, 'id'>) {
            const userId = await getUserId();
            const payload: any = {
                client_id: invoice.clientId,
                title: invoice.title,
                status: invoice.status,
                notes: invoice.notes,
                user_id: userId
            };
            if (invoice.customValue !== undefined && invoice.customValue !== null) payload.custom_value = invoice.customValue;
            if (invoice.paidAt !== undefined) payload.paid_at = invoice.paidAt;

            const { data, error } = await supabase.from('invoices').insert(payload).select().single();
            if (error) throw error;
            return mapInvoice(data);
        },
        /** Atualiza apenas campos de cadastro. Pagamento/reabertura usam pay()/reopen(). */
        async update(id: string, invoice: Partial<Invoice> & Record<string, any>) {
            const userId = await getUserId();
            const transformed: any = {};
            if (invoice.title !== undefined) transformed.title = invoice.title;
            if (invoice.notes !== undefined) transformed.notes = invoice.notes;

            const clientId = invoice.clientId ?? invoice.client_id;
            if (clientId !== undefined) transformed.client_id = clientId;

            const createdAt = invoice.createdAt ?? invoice.created_at;
            if (createdAt !== undefined) transformed.created_at = createdAt;

            const customValue = invoice.customValue !== undefined ? invoice.customValue : invoice.custom_value;
            if (customValue !== undefined) transformed.custom_value = customValue;

            const { data, error } = await supabase.from('invoices').update(transformed).eq('id', id).eq('user_id', userId).select().single();
            if (error) throw error;
            return mapInvoice(data);
        },
        /** Quita a nota, conclui as tarefas e lança no caixa — tudo numa transação no banco. */
        async pay(id: string, paidAt: string = getLocalDateString(), method?: string) {
            const { error } = await supabase.rpc('pay_invoice', {
                p_invoice_id: id,
                p_paid_at: paidAt,
                p_method: method ?? null
            });
            if (error) throw error;
        },
        /** Valor, recebido e restante da nota (consulta fresca ao banco; mesma regra de lib/finance). */
        async balance(id: string) {
            const userId = await getUserId();
            const { data: inv, error: e0 } = await supabase.from('invoices').select('custom_value').eq('id', id).eq('user_id', userId).single();
            if (e0) throw e0;
            const { data: invTasks, error: e1 } = await supabase.from('tasks').select('id,value').eq('invoice_id', id).eq('user_id', userId);
            if (e1) throw e1;
            const taskIds = (invTasks || []).map(t => t.id);
            const calc = (invTasks || []).reduce((s, t) => s + (Number(t.value) || 0), 0);
            const total = inv.custom_value !== null && inv.custom_value !== undefined ? Number(inv.custom_value) : calc;
            let q = supabase.from('transactions').select('id,value').eq('user_id', userId).eq('type', 'Entrada').eq('status', 'Pago');
            q = taskIds.length > 0 ? q.or(`invoice_id.eq.${id},task_id.in.(${taskIds.join(',')})`) : q.eq('invoice_id', id);
            const { data: paid, error: e2 } = await q;
            if (e2) throw e2;
            const received = (paid || []).reduce((s, t) => s + (Number(t.value) || 0), 0);
            return { total, received, remaining: Math.max(Math.round((total - received) * 100) / 100, 0) };
        },
        /** True se o que já entrou cobre o valor da nota. */
        async isFullyReceived(id: string) {
            const b = await this.balance(id);
            return b.total > 0 && b.remaining <= 0.009;
        },
        /** Volta a nota e os lançamentos vinculados para Pendente. */
        async reopen(id: string) {
            const { error } = await supabase.rpc('reopen_invoice', { p_invoice_id: id });
            if (error) throw error;
        },
        async delete(id: string) {
            const userId = await getUserId();
            const { error } = await supabase.from('invoices').delete().eq('id', id).eq('user_id', userId);
            if (error) throw error;
        }
    },

    // Marca de nota fiscal: vale para todos os recebimentos da mesma nota, de uma vez
    async marcarRecebimentos(ids: string[], marca: { natureza?: 'RECEITA_MEI' | 'SERVICO_PF'; com_nf: boolean }): Promise<void> {
        const userId = await getUserId();
        const { data, error } = await supabase.from('transactions').update(marca).in('id', ids).eq('user_id', userId).select('id');
        if (error) throw error;
        if (data.length !== ids.length) throw new Error('Nem todos os recebimentos foram encontrados. Recarregue a página.');
    },

    // Mesma marca, a partir da nota: acha no banco todos os recebimentos dela (diretos ou pelas demandas)
    async marcarNota(invoiceId: string, comNota: boolean): Promise<void> {
        const userId = await getUserId();
        const { data: demandas, error: e1 } = await supabase.from('tasks').select('id').eq('invoice_id', invoiceId).eq('user_id', userId);
        if (e1) throw e1;
        const ids = demandas.map(t => t.id);
        let q = supabase.from('transactions').update(comNota ? { com_nf: true, natureza: 'RECEITA_MEI' } : { com_nf: false })
            .eq('user_id', userId).eq('type', 'Entrada').eq('status', 'Pago');
        q = ids.length ? q.or(`invoice_id.eq.${invoiceId},task_id.in.(${ids.join(',')})`) : q.eq('invoice_id', invoiceId);
        const { error } = await q;
        if (error) throw error;
    },

    // Mês de abertura do MEI (AAAA-MM), ou null se ainda não abriu
    mei: {
        async config(): Promise<ConfigMei> {
            const userId = await getUserId();
            const { data, error } = await supabase.from('mei_config').select('*').eq('user_id', userId).maybeSingle();
            if (error) throw error;
            if (!data) return CONFIG_PADRAO;
            return {
                cnpj: data.cnpj ?? '',
                abertura: data.data_abertura?.slice(0, 7) ?? null,
                dasValor: data.das_valor === null || data.das_valor === undefined ? null : Number(data.das_valor),
                conferidos: (data.avisos_vistos ?? []).filter((a: string) => a.startsWith('conferido:')).map((a: string) => a.slice(10)),
            };
        },
        async salvar(c: Partial<ConfigMei>): Promise<void> {
            const userId = await getUserId();
            const linha: Record<string, unknown> = { user_id: userId };
            if (c.cnpj !== undefined) linha.cnpj = c.cnpj || null;
            if (c.abertura !== undefined) linha.data_abertura = c.abertura ? `${c.abertura}-01` : null;
            if (c.dasValor !== undefined) linha.das_valor = c.dasValor;
            if (c.conferidos !== undefined) linha.avisos_vistos = c.conferidos.map(m => `conferido:${m}`);
            const { error } = await supabase.from('mei_config').upsert(linha, { onConflict: 'user_id' });
            if (error) throw error;
        },
        // Guia sem lançamento (saída excluída no Fluxo) volta a contar como não paga
        async dasPagos(): Promise<DasPago[]> {
            const userId = await getUserId();
            const { data, error } = await supabase.from('mei_das').select('competencia, valor, pago_em')
                .eq('user_id', userId).not('pago_em', 'is', null).not('transaction_id', 'is', null);
            if (error) throw error;
            return data.map(d => ({ competencia: d.competencia.slice(0, 7), valor: Number(d.valor), pagoEm: d.pago_em }));
        },
        /** Marca a guia como paga e cria a saída no caixa. Repetir não duplica. */
        async pagarDas(g: { competencia: string; vencimento: string; valor: number; pagoEm: string }): Promise<void> {
            const { error } = await supabase.rpc('mei_pagar_das', {
                p_competencia: `${g.competencia}-01`, p_vencimento: g.vencimento, p_valor: g.valor, p_pago_em: g.pagoEm
            });
            if (error) throw error;
        }
    },

    // Plano da conta (somente leitura: quem altera é o dono do sistema)
    account: {
        async plan(): Promise<AccountPlan | null> {
            const userId = await getUserId();
            const { data, error } = await supabase.from('account_plans')
                .select('plan_id, status, trial_ends_at, plans(name, storage_mb, max_portfolio_projects, ai_requests_month)')
                .eq('user_id', userId)
                .maybeSingle();
            if (error) throw error;
            if (!data) return null;
            const plan: any = Array.isArray((data as any).plans) ? (data as any).plans[0] : (data as any).plans;
            return {
                planId: data.plan_id,
                planName: plan?.name ?? data.plan_id,
                status: data.status,
                trialEndsAt: data.trial_ends_at,
                storageMb: plan?.storage_mb ?? 0,
                maxPortfolioProjects: plan?.max_portfolio_projects ?? 0,
                aiRequestsMonth: plan?.ai_requests_month ?? 0,
            };
        },

        // Cópia de todos os dados da conta (LGPD). O RLS garante que só vêm os do próprio usuário.
        async exportData(): Promise<Record<string, unknown>> {
            const userId = await getUserId();
            const tables = ['user_settings', 'account_plans', 'clients', 'services', 'tasks', 'invoices',
                'transactions', 'budgets', 'reminders', 'holidays', 'albums', 'portfolio_assets', 'mei_config', 'mei_das'];
            const result: Record<string, unknown> = { exported_at: new Date().toISOString(), user_id: userId };
            for (const table of tables) {
                const { data, error } = await supabase.from(table).select('*').eq('user_id', userId);
                if (error) throw error;
                result[table] = data ?? [];
            }
            return result;
        },

        // Apaga a conta e todos os dados dela. Sem volta. A conta "Dono" é recusada pelo banco.
        async deleteMine(): Promise<void> {
            const { error } = await supabase.rpc('delete_my_account');
            if (error) throw error;
        }
    },

    // User Settings (Stats)
    settings: {
        async get() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('user_settings')
                .select('*')
                .eq('user_id', userId)
                .maybeSingle();

            if (error) throw error;
            if (!data) return null;
            return {
                ...data,
                weeklyGoal: data.weekly_goal,
                monthlyGoal: data.monthly_goal,
                annualGoal: data.annual_goal,
                taskGoal: data.task_goal,
                clientGoal: data.client_goal,
                lastActive: data.last_active,
                lastBriefingDate: data.last_briefing_date,
                pixKey: data.pix_key,
                themeColor: data.theme_color,
                portfolioLogo: data.portfolio_logo,
                portfolioFavicon: data.portfolio_favicon,
                behanceLink: data.behance_link,
                instagramLink: data.instagram_link,
                portfolioCategories: data.portfolio_categories,
                socialLinks: data.social_links,
                overdueAlertDays: data.overdue_alert_days,
                businessName: data.business_name,
                onboardedAt: data.onboarded_at
            } as UserStats;
        },
        async update(stats: Partial<UserStats>) {
            const userId = await getUserId();
            const transformed: any = { ...stats };
            const mapping: Record<string, string> = {
                weeklyGoal: 'weekly_goal',
                monthlyGoal: 'monthly_goal',
                annualGoal: 'annual_goal',
                taskGoal: 'task_goal',
                clientGoal: 'client_goal',
                lastActive: 'last_active',
                lastBriefingDate: 'last_briefing_date',
                pixKey: 'pix_key',
                themeColor: 'theme_color',
                portfolioLogo: 'portfolio_logo',
                portfolioFavicon: 'portfolio_favicon',
                behanceLink: 'behance_link',
                instagramLink: 'instagram_link',
                portfolioCategories: 'portfolio_categories',
                socialLinks: 'social_links',
                overdueAlertDays: 'overdue_alert_days',
                businessName: 'business_name',
                onboardedAt: 'onboarded_at'
            };

            Object.keys(mapping).forEach(key => {
                if (stats[key as keyof UserStats] !== undefined) {
                    transformed[mapping[key]] = stats[key as keyof UserStats];
                    delete transformed[key];
                }
            });

            const { data, error } = await supabase.from('user_settings')
                .upsert({ ...transformed, user_id: userId }, { onConflict: 'user_id' })
                .select()
                .single();

            if (error) throw error;
            return data;
        }
    },

    // Reminders
    reminders: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('reminders').select('*').eq('user_id', userId).order('created_at', { ascending: false });
            if (error) throw error;
            return data.map(r => ({ ...r, linkedTaskId: r.linked_task_id, alertBefore: r.alert_before })) as Reminder[];
        },
        async create(reminder: Omit<Reminder, 'id'>) {
            const userId = await getUserId();
            const { data, error } = await supabase.from('reminders').insert({
                text: reminder.text,
                type: reminder.type,
                completed: reminder.completed,
                linked_task_id: reminder.linkedTaskId,
                date: reminder.date,
                time: reminder.time,
                alert_before: reminder.alertBefore,
                user_id: userId
            }).select().single();
            if (error) throw error;
            return { ...data, linkedTaskId: data.linked_task_id, alertBefore: data.alert_before } as Reminder;
        },
        async update(id: string, reminder: Partial<Reminder>) {
            const userId = await getUserId();
            const transformed: any = { ...reminder };
            if (reminder.linkedTaskId !== undefined) { transformed.linked_task_id = reminder.linkedTaskId; delete transformed.linkedTaskId; }
            if (reminder.alertBefore !== undefined) { transformed.alert_before = reminder.alertBefore; delete transformed.alertBefore; }
            const { data, error } = await supabase.from('reminders').update(transformed).eq('id', id).eq('user_id', userId).select().single();
            if (error) throw error;
            return { ...data, linkedTaskId: data.linked_task_id, alertBefore: data.alert_before } as Reminder;
        },
        async delete(id: string) {
            const userId = await getUserId();
            const { error } = await supabase.from('reminders').delete().eq('id', id).eq('user_id', userId);
            if (error) throw error;
        }
    },

    // Budgets
    budgets: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('budgets').select('*').eq('user_id', userId).order('created_at', { ascending: false });
            if (error) throw error;
            return data.map(b => ({ ...b, clientId: b.client_id, discountType: b.discount_type, downPayment: b.down_payment, validityDays: b.validity_days, createdAt: b.created_at })) as Budget[];
        },
        async create(budget: Omit<Budget, 'id' | 'createdAt'> & { createdAt?: string }) {
            const userId = await getUserId();
            const { data, error } = await supabase.from('budgets').insert({
                client_id: budget.clientId,
                items: budget.items,
                discount: budget.discount,
                discount_type: budget.discountType,
                down_payment: budget.downPayment,
                validity_days: budget.validityDays,
                terms: budget.terms,
                status: budget.status,
                user_id: userId
            }).select().single();
            if (error) throw error;
            return { ...data, clientId: data.client_id, discountType: data.discount_type, downPayment: data.down_payment, validityDays: data.validity_days, createdAt: data.created_at } as Budget;
        },
        async update(id: string, budget: Partial<Budget>) {
            const userId = await getUserId();
            const transformed: any = { ...budget };
            delete transformed.id;
            delete transformed.user_id;
            if (budget.clientId !== undefined) { transformed.client_id = budget.clientId; delete transformed.clientId; }
            if (budget.discountType !== undefined) { transformed.discount_type = budget.discountType; delete transformed.discountType; }
            if (budget.downPayment !== undefined) { transformed.down_payment = budget.downPayment; delete transformed.downPayment; }
            if (budget.validityDays !== undefined) { transformed.validity_days = budget.validityDays; delete transformed.validityDays; }
            const { data, error } = await supabase.from('budgets').update(transformed).eq('id', id).eq('user_id', userId).select().single();
            if (error) throw error;
            return { ...data, clientId: data.client_id, discountType: data.discount_type, downPayment: data.down_payment, validityDays: data.validity_days, createdAt: data.created_at } as Budget;
        },
        async delete(id: string) {
            const userId = await getUserId();
            const { error } = await supabase.from('budgets').delete().eq('id', id).eq('user_id', userId);
            if (error) throw error;
        }
    },

    // Albums/Portfolio
    albums: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('albums').select('*').eq('user_id', userId).order('created_at', { ascending: false });
            if (error) throw error;
            return data.map(a => ({ ...a, coverImage: a.cover_image, createdAt: a.created_at, assets: a.assets || [] })) as Album[];
        },
        async create(album: Omit<Album, 'id'>) {
            const userId = await getUserId();
            const payload: any = {
                title: album.title,
                category: album.category,
                cover_image: album.coverImage,
                user_id: userId
            };
            const { data, error } = await supabase.from('albums').insert(payload).select().single();
            if (error) throw error;
            return { ...data, coverImage: data.cover_image, createdAt: data.created_at, assets: album.assets || [] } as Album;
        }
    },

    // Holidays
    holidays: {
        async list() {
            const userId = await getUserId();
            const { data, error } = await supabase.from('holidays').select('*').eq('user_id', userId).order('date', { ascending: true });
            if (error) throw error;
            return data as Holiday[];
        },
        async create(holiday: Omit<Holiday, 'id'>) {
            const userId = await getUserId();
            const { data, error } = await supabase.from('holidays').insert({
                date: holiday.date,
                description: holiday.description,
                user_id: userId
            }).select().single();
            if (error) throw error;
            return data as Holiday;
        },
        async bulkCreate(holidaysList: Omit<Holiday, 'id'>[]) {
            const userId = await getUserId();
            const rows = holidaysList.map(h => ({
                date: h.date,
                description: h.description,
                user_id: userId
            }));
            const { data, error } = await supabase.from('holidays').upsert(rows, { onConflict: 'date,user_id' }).select();
            if (error) throw error;
            return data as Holiday[];
        },
        async delete(id: string) {
            const userId = await getUserId();
            const { error } = await supabase.from('holidays').delete().eq('id', id).eq('user_id', userId);
            if (error) throw error;
        }
    }
};
