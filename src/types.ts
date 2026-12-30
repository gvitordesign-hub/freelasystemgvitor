
export type Status = 'Pendente' | 'Em Andamento' | 'Concluído';
export type DayOfWeek = 'Segunda' | 'Terça' | 'Quarta' | 'Quinta' | 'Sexta' | 'Sábado' | 'Domingo';
export type TransactionType = 'Entrada' | 'Saída';
export type ThemeColor = 'purple' | 'emerald' | 'cyan' | 'rose';
export type AssetType = 'image' | 'video';

export interface Holiday {
  id: string;
  date: string; // 'YYYY-MM-DD'
  description: string;
}

export interface Reminder {
  id: string;
  text: string;
  type: 'finance' | 'task';
  completed: boolean;
  linkedTaskId?: string;
  date?: string;
  time?: string;
  alertBefore?: number; // minutos
}

export interface Service {
  id: string;
  name: string;
  description: string;
  baseValue: number;
}

export interface BudgetItem {
  id: string;
  serviceId?: string;
  description: string;
  quantity: number;
  unitValue: number;
}

export interface Budget {
  id: string;
  clientId: string;
  items: BudgetItem[];
  discount: number;
  discountType: 'percent' | 'fixed';
  downPayment: number;
  validityDays: number;
  terms: string;
  createdAt: string;
  status: 'Draft' | 'Sent' | 'Approved' | 'Rejected';
}

export interface Invoice {
  id: string;
  clientId: string;
  title: string;
  createdAt: string;
  status: 'Pago' | 'Pendente';
  notes?: string;
  customValue?: number | null;
  paidAt?: string | null;
}

export interface Album {
  id: string;
  title: string;
  category: string;
  coverImage: string;
  assets: PortfolioAsset[];
  createdAt: string;
}

export interface PortfolioAsset {
  id: string;
  type: AssetType;
  url: string;
  description: string;
  videoProvider?: 'youtube' | 'vimeo';
}

export interface Client {
  id: string;
  name: string;
  company: string;
  contact?: string;
  notes?: string;
  xp?: number;
  status?: string;
  tipo?: 'PF' | 'PJ' | null; // quem contrata: pessoa física ou empresa
  documento?: string | null; // CPF ou CNPJ, sem pontuação
}

export interface DeliverableItem {
  id: string;
  title: string;
  value: number;
  completed: boolean;
  serviceId?: string;
}

export interface Task {
  id: string;
  title: string;
  clientId?: string;
  invoiceId?: string;
  value: number;
  day: DayOfWeek;
  date: string;
  status: Status;
  category: string;
  briefing?: string;
  addToPortfolio?: boolean;
  position: number;
  deliverables?: DeliverableItem[];
}

export interface Transaction {
  id: string;
  description: string;
  value: number;
  type: TransactionType;
  date: string;
  status: 'Pago' | 'Pendente';
  category: string;
  taskId?: string;
  invoiceId?: string;
  method?: string; // forma de pagamento (PIX, transferência...)
  abatement?: boolean; // pagamento parcial de uma nota (nota segue pendente)
  clientId?: string | null; // cliente de um lançamento manual (sem demanda/nota)
  natureza?: string | null; // entrada: RECEITA_MEI (pelo MEI) ou SERVICO_PF (pelo CPF); saída: DAS
  com_nf?: boolean; // recebimento com nota fiscal emitida
}

export interface SocialLink {
  id: string;
  platform: string;
  url: string;
}

export interface UserStats {
  xp: number;
  level: number;
  weeklyGoal: number;
  monthlyGoal: number;
  annualGoal: number;
  taskGoal: number;
  clientGoal: number;
  streak: number;
  lastActive: string;
  lastBriefingDate?: string; // Data do último briefing matinal
  pixKey?: string;
  objectives?: string;
  themeColor: ThemeColor;
  bio?: string;
  name?: string;
  whatsapp?: string;
  portfolioLogo?: string;
  portfolioFavicon?: string;
  behanceLink?: string;
  instagramLink?: string;
  portfolioCategories?: string[];
  socialLinks?: SocialLink[];
  overdueAlertDays?: number; // dias para alertar inadimplência (padrão 30)
  businessName?: string; // marca da conta: aparece em notas, orçamentos e relatórios
  onboardedAt?: string | null; // quando terminou os primeiros passos
}

export interface AppState {
  clients: Client[];
  tasks: Task[];
  transactions: Transaction[];
  stats: UserStats;
  albums: Album[];
  services: Service[];
  budgets: Budget[];
  invoices: Invoice[];
  reminders: Reminder[];
  holidays: Holiday[];
}

export interface AccountPlan {
  planId: string;
  planName: string;
  status: 'active' | 'trialing' | 'past_due' | 'canceled';
  trialEndsAt?: string | null;
  storageMb: number;
  maxPortfolioProjects: number;
  aiRequestsMonth: number;
}
