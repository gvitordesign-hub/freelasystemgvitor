import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { APP_NAME } from '@/config/brand';
import { X, Copy, Check, DollarSign, FileText, Share2, CreditCard, PenLine, ChevronRight, ChevronLeft, Archive, CheckCircle2, LayoutPanelLeft, ListFilter, MessageCircle, Trash2, ExternalLink, Printer, Clock } from 'lucide-react';
import { Client, Task, Invoice, Transaction } from '../../types';
import ReceiptModal, { NotaFiscal, ReceiptResult } from './ReceiptModal';
import { buildFinanceIndex, invoiceSummary, clientFinancials, clientOpenItems } from '@/lib/finance';
import { useToast } from '@/context/ToastContext';

interface ProjectNoteModalProps {
   client: Client;
   tasks: Task[];
   invoices: Invoice[];
   transactions: Transaction[];
   /** todas as demandas (o índice financeiro precisa enxergar demandas de outros clientes dentro da nota) */
   allTasks: Task[];
   onAddAbatement: (invoice: Invoice, amount: number, date: string, method: string, comNota: boolean) => void;
   onDeleteAbatement: (id: string) => void;
   /** marca a nota inteira como recebida com ou sem nota fiscal */
   onMarkFiscal: (invoiceId: string, comNota: boolean) => Promise<void>;
   pixKey: string;
  businessName?: string; // marca da conta, no cabeçalho do PDF
   onUpdateInvoice: (invoice: Invoice, opts?: { method?: string; comNota?: boolean }) => void;
   onDeleteInvoice: (id: string) => void;
   onUpdatePix: (pix: string) => void;
   onClose: () => void;
}

// Ordem em que foram feitas (data yyyy-mm-dd), da mais antiga para a mais nova
const byDate = (a: Task, b: Task) => (a.date || '').localeCompare(b.date || '');

const semPrefixo = (descricao: string) => descricao.replace(/^(Serviço|Previsto): /, '').trim();

// Failsafe clipboard copy function
const copyToClipboard = async (text: string): Promise<boolean> => {
   if (navigator && navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
      try {
         await navigator.clipboard.writeText(text);
         return true;
      } catch (err) {
         console.warn('navigator.clipboard failed, using fallback:', err);
      }
   }

   try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.top = '-9999px';
      textarea.setAttribute('readonly', '');
      document.body.appendChild(textarea);
      textarea.select();
      textarea.setSelectionRange(0, 99999);
      const successful = document.execCommand('copy');
      document.body.removeChild(textarea);
      return successful;
   } catch (err) {
      console.error('Fallback copy failed:', err);
      return false;
   }
};

const openWhatsAppWeb = (text: string) => {
   const encoded = encodeURIComponent(text);
   window.open(`https://api.whatsapp.com/send?text=${encoded}`, '_blank');
};

const ProjectNoteModal: React.FC<ProjectNoteModalProps> = ({ 
   client, 
   tasks, 
   invoices,
   transactions,
   allTasks,
   onAddAbatement,
   onDeleteAbatement,
   onMarkFiscal,
   pixKey,
   businessName,
   onUpdateInvoice, 
   onDeleteInvoice, 
   onUpdatePix, 
   onClose 
}) => {
   const toast = useToast();
   const [showReceipt, setShowReceipt] = useState(false);
   const [showAbatement, setShowAbatement] = useState(false);
   const [savingFiscal, setSavingFiscal] = useState(false);
   const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
   // Mesma regra de lib/finance: recebido = todas as entradas pagas da nota (abatimentos + demandas)
   const fidx = useMemo(() => buildFinanceIndex(allTasks, invoices, transactions), [allTasks, invoices, transactions]);
   const abatedOf = (invId: string) => { const inv = invoices.find(i => i.id === invId); return inv ? invoiceSummary(inv, fidx).received : 0; };
   const openItems = useMemo(() => clientOpenItems(client, invoices, transactions, fidx), [client, invoices, transactions, fidx]);
   const [selectedInvoiceId, setSelectedInvoiceId] = useState<string | null>(null);
   const [mobileView, setMobileView] = useState<'list' | 'detail'>('detail');
   const [copied, setCopied] = useState(false);
   const [localPix, setLocalPix] = useState(pixKey);
   const [editingPix, setEditingPix] = useState(false);
   const [editingTotal, setEditingTotal] = useState(false);
   const [localTotal, setLocalTotal] = useState('');
   const [showIndividualPrices, setShowIndividualPrices] = useState(false);
   const [localNotes, setLocalNotes] = useState('');

   const clientInvoices = useMemo(() => invoices.filter(i => i.clientId === client.id), [invoices, client.id]);

   const currentInvoice = useMemo(() =>
      selectedInvoiceId ? clientInvoices.find(i => i.id === selectedInvoiceId) : null
      , [clientInvoices, selectedInvoiceId]);

   useEffect(() => {
      setLocalNotes(currentInvoice?.notes || '');
   }, [currentInvoice?.id]);

   useEffect(() => {
      if (!currentInvoice) return;
      if (localNotes === (currentInvoice.notes || '')) return;

      const timer = setTimeout(() => {
         onUpdateInvoice({ ...currentInvoice, notes: localNotes });
      }, 400);

      return () => clearTimeout(timer);
   }, [localNotes, currentInvoice, onUpdateInvoice]);

   const invoiceTasks = useMemo(() =>
      tasks.filter(t => t.invoiceId === selectedInvoiceId).sort(byDate)
      , [tasks, selectedInvoiceId]);

   const unassignedTasks = useMemo(() =>
      tasks.filter(t => !t.invoiceId && t.clientId === client.id)
      , [tasks, client.id]);

   useEffect(() => {
      setEditingTotal(false);
   }, [selectedInvoiceId]);

   useEffect(() => {
      if (editingTotal) return;

      if (currentInvoice) {
         const calculatedTotal = invoiceTasks.reduce((a, c) => a + (Number(c.value) || 0), 0);
         const totalVal = currentInvoice.customValue !== undefined && currentInvoice.customValue !== null
            ? currentInvoice.customValue
            : calculatedTotal;
         setLocalTotal(totalVal.toString());
      } else {
         setLocalTotal('');
      }
   }, [selectedInvoiceId, currentInvoice, invoiceTasks, editingTotal]);

   const parseCurrency = (val: string): number => {
      if (!val) return NaN;
      const clean = val.trim().replace(/[^0-9.,]/g, '');
      if (!clean) return NaN;
      if (clean.includes('.') && clean.includes(',')) {
         return parseFloat(clean.replace(/\./g, '').replace(',', '.'));
      }
      if (clean.includes(',')) {
         return parseFloat(clean.replace(',', '.'));
      }
      return parseFloat(clean);
   };

   const handleSaveTotal = () => {
      if (!currentInvoice) return;
      const parsed = parseCurrency(localTotal);
      const calculatedTotal = invoiceTasks.reduce((a, c) => a + (Number(c.value) || 0), 0);

      if (isNaN(parsed) || localTotal.trim() === '') {
         setLocalTotal(calculatedTotal.toString());
         onUpdateInvoice({ ...currentInvoice, customValue: null });
      } else if (Math.abs(parsed - calculatedTotal) < 0.001) {
         setLocalTotal(calculatedTotal.toString());
         onUpdateInvoice({ ...currentInvoice, customValue: null });
      } else {
         setLocalTotal(parsed.toString());
         onUpdateInvoice({ ...currentInvoice, customValue: parsed });
      }
      setEditingTotal(false);
   };

   const handleResetToCalculated = () => {
      if (!currentInvoice) return;
      const calculatedTotal = invoiceTasks.reduce((a, c) => a + (Number(c.value) || 0), 0);
      setLocalTotal(calculatedTotal.toString());
      onUpdateInvoice({ ...currentInvoice, customValue: null });
      setEditingTotal(false);
   };

   const buildWhatsAppTextSingle = () => {
      if (!currentInvoice) return '';
      const invTasks = invoiceTasks.filter(t => t.status === 'Concluído');
      const total = currentInvoice.customValue !== undefined && currentInvoice.customValue !== null
         ? currentInvoice.customValue
         : invTasks.reduce((a, c) => a + c.value, 0);

      const companyName = client.company || client.name;

      const taskLines = invTasks.map(t => {
         const isQuick = t.category === 'Demanda Rápida';
         if (isQuick) return `  ⚡ *${t.title}* _(Lembrete)_`;
         
         const mainLine = showIndividualPrices 
            ? `  ▫️ *${t.title}*: _R$ ${t.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}_`
            : `  ▫️ *${t.title}*`;

         if (t.deliverables && t.deliverables.length > 0) {
            const subLines = t.deliverables.map(d => 
               `     ↳ ${d.completed ? '✅' : '⏳'} _${d.title}_${showIndividualPrices ? ` (R$ ${Number(d.value || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })})` : ''}`
            ).join('\n');
            return `${mainLine}\n${subLines}`;
         }

         return mainLine;
      }).join('\n');

      return `
📋 *COBRANÇA DE SERVIÇOS* 📋
👤 *Cliente:* *${companyName}*
📌 *Nota:* _${currentInvoice.title}_

🚀 *Demandas Concluídas:*
${taskLines || '  _(Nenhuma demanda finalizada nesta nota)_'}

${abatedOf(currentInvoice.id) > 0 && currentInvoice.status === 'Pendente'
   ? `💰 *TOTAL DA NOTA:* R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n➖ *Já recebido:* R$ ${abatedOf(currentInvoice.id).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n✅ *RESTANTE A PAGAR:* *R$ ${Math.max(total - abatedOf(currentInvoice.id), 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}*`
   : `💰 *TOTAL A PAGAR:* *R$ ${total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}*`}
${localPix ? `🔑 *CHAVE PIX:* \`${localPix}\`` : ''}
${(localNotes || currentInvoice.notes) ? `\n📝 *Observações:* _${localNotes || currentInvoice.notes}_` : ''}

🙏 _Agradecemos pela parceria! Qualquer dúvida, estamos à disposição._
      `.trim();
   };

   // Só o que falta receber: notas quitadas ficam de fora
   const buildWhatsAppTextMaster = () => {
      const companyName = client.company || client.name;
      const preco = (v: number) => showIndividualPrices ? `: _${brl(Number(v) || 0)}_` : '';

      const notas = openItems.notes.map(({ invoice, tasks: servicos, summary }) => {
         const linhas = servicos.map(t => {
            if (t.category === 'Demanda Rápida') return `  ⚡ *${t.title}* _(Lembrete)_`;
            const itens = (t.deliverables || []).map(d =>
               `\n     ↳ ${d.completed ? '✅' : '⏳'} _${d.title}_${showIndividualPrices ? ` (${brl(Number(d.value) || 0)})` : ''}`
            ).join('');
            return `  ▫️ *${t.title}*${preco(t.value)}${t.status === 'Concluído' ? '' : ' _(em andamento)_'}${itens}`;
         }).join('\n');
         const recebido = summary.received > 0
            ? `\n➖ *Já recebido:* ${brl(summary.received)}\n✅ *Restante:* *${brl(summary.remaining)}*` : '';
         return `📌 *NOTA: ${invoice.title.toUpperCase()}*\n${linhas ? `${linhas}\n` : ''}💵 *Total da nota:* *${brl(summary.total)}*${recebido}`;
      });
      if (openItems.standalone.length > 0) {
         notas.push(`📌 *SERVIÇOS SEM NOTA*\n${openItems.standalone.map(t => `  ▫️ *${semPrefixo(t.description)}*: ${brl(Number(t.value) || 0)}`).join('\n')}`);
      }

      const corpo = notas.length > 0
         ? `${notas.join('\n\n')}\n\n💳 *TOTAL A PAGAR:* *${brl(openItems.total)}*${localPix ? `\n🔑 *CHAVE PIX:* \`${localPix}\`` : ''}`
         : '✅ Nenhum valor em aberto.';
      return `📑 *RELATÓRIO DE COBRANÇA MASTER* 📑\n👤 *Cliente:* *${companyName}*\n\n${corpo}\n\n🙏 _Agradecemos a parceria!_`;
   };

   const handleExportSingle = async () => {
      const text = buildWhatsAppTextSingle();
      const success = await copyToClipboard(text);
      if (success) {
         setCopied(true);
         setTimeout(() => setCopied(false), 2000);
      } else {
         toast.error('Não foi possível copiar automaticamente.');
      }
   };

   const handleExportAll = async () => {
      const text = buildWhatsAppTextMaster();
      const success = await copyToClipboard(text);
      if (success) {
         setCopied(true);
         setTimeout(() => setCopied(false), 2000);
      } else {
         toast.error('Não foi possível copiar automaticamente.');
      }
   };

   const handlePrint = () => {
      window.print();
   };

   const handleDelete = () => {
      if (!currentInvoice) return;
      if (confirm(`Deseja realmente excluir a nota "${currentInvoice.title}"? As demandas vinculadas serão mantidas como avulsas.`)) {
         onDeleteInvoice(currentInvoice.id);
         setSelectedInvoiceId(null);
         setMobileView('list');
      }
   };

   const handleMarkAsPaid = () => {
      if (!currentInvoice) return;
      setShowReceipt(true);
   };

   const confirmPaid = (receipt: ReceiptResult) => {
      if (!currentInvoice) return;
      const targetInvoice: Invoice = { ...currentInvoice };
      if (editingTotal) {
         const parsed = parseCurrency(localTotal);
         const calculatedTotal = invoiceTasks.reduce((a, c) => a + (Number(c.value) || 0), 0);
         if (isNaN(parsed) || localTotal.trim() === '' || Math.abs(parsed - calculatedTotal) < 0.001) {
            targetInvoice.customValue = null;
         } else {
            targetInvoice.customValue = parsed;
         }
         setEditingTotal(false);
      }
      // meio-dia local evita o dia "voltar" ao converter para UTC
      const paidAt = new Date(`${receipt.date}T12:00:00`).toISOString();
      onUpdateInvoice({ ...targetInvoice, status: 'Pago', paidAt }, { method: receipt.method, comNota: receipt.comNota });
      setShowReceipt(false);
   };

   const handleReopenInvoice = () => {
      if (!currentInvoice) return;
      onUpdateInvoice({ ...currentInvoice, status: 'Pendente', paidAt: null });
   };

   const clientFin = useMemo(() => clientFinancials(client, invoices, transactions, fidx), [client, invoices, transactions, fidx]);
   const masterPaidTotal = clientFin.paid;
   const masterPendingTotal = clientFin.pending;

   const masterGrandTotal = masterPaidTotal + masterPendingTotal;

   const invoiceCalculatedTotal = useMemo(() => {
      return invoiceTasks.reduce((a, c) => a + (Number(c.value) || 0), 0);
   }, [invoiceTasks]);

   const isCustomValueActive = currentInvoice && currentInvoice.customValue !== undefined && currentInvoice.customValue !== null;

   const diferencaTotal = invoiceCalculatedTotal - (Number(currentInvoice?.customValue) || 0);

   const receiptAmount = (() => {
      if (editingTotal) {
         const parsed = parseCurrency(localTotal);
         if (!isNaN(parsed) && localTotal.trim() !== '') return parsed;
      }
      return currentInvoice?.customValue ?? invoiceCalculatedTotal;
   })();
   const currentAbated = currentInvoice ? abatedOf(currentInvoice.id) : 0;
   const currentAbatements = currentInvoice ? (fidx.entradasByInvoice.get(currentInvoice.id) || []).filter(a => a.status === 'Pago').sort((a, b) => a.date.localeCompare(b.date)) : [];
   const currentComNota = currentAbatements.some(a => a.com_nf);
   const remainingAmount = Math.max((Number(receiptAmount) || 0) - currentAbated, 0);

   return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-2 sm:p-4 bg-slate-950/95 backdrop-blur-md animate-in fade-in duration-300">
         {showReceipt && currentInvoice && (
            <ReceiptModal
               title={`Nota: ${currentInvoice.title}`}
               amount={remainingAmount}
               comNota={currentComNota}
               detail={currentAbated > 0
                  ? `Já foram recebidos ${brl(currentAbated)}; só o restante entra no caixa.`
                  : invoiceTasks.length > 0 ? `Um lançamento por demanda (${invoiceTasks.length}), somando o total da nota.` : undefined}
               onConfirm={confirmPaid}
               onClose={() => setShowReceipt(false)}
            />
         )}
         {showAbatement && currentInvoice && (
            <ReceiptModal
               heading="Abater valor da nota"
               title={`Nota: ${currentInvoice.title}`}
               amount={remainingAmount}
               comNota={currentComNota}
               editableAmount
               maxAmount={remainingAmount}
               confirmLabel="Registrar abatimento"
               detail="A nota continua pendente com o valor original; o restante a pagar diminui."
               onConfirm={(r) => {
                  onAddAbatement(currentInvoice, r.amount || 0, r.date, r.method, r.comNota);
                  setShowAbatement(false);
               }}
               onClose={() => setShowAbatement(false)}
            />
         )}
         <div className="bg-slate-900 border border-slate-800 w-full max-w-5xl h-[92dvh] max-h-[92dvh] rounded-3xl md:rounded-[2.5rem] shadow-2xl overflow-hidden flex flex-col md:flex-row animate-in zoom-in-95">

            {/* Sidebar: Lista de Notas */}
            <div className={`w-full md:w-80 bg-slate-950/70 border-r border-slate-800 p-4 sm:p-6 flex flex-col gap-4 sm:gap-6 ${mobileView === 'list' ? 'flex flex-1' : 'hidden md:flex'}`}>
               <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-black text-slate-400 uppercase tracking-wide">Faturamento</h3>
                  <button onClick={onClose} className="md:hidden text-slate-500 hover:text-white p-1.5 rounded-lg hover:bg-slate-800" aria-label="Fechar"><X size={20} /></button>
               </div>

               <div className="flex-1 overflow-y-auto space-y-3 custom-scrollbar pr-1">
                  <button
                     onClick={() => {
                        setSelectedInvoiceId(null);
                        setMobileView('detail');
                     }}
                     className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all flex items-center gap-3 cursor-pointer ${!selectedInvoiceId ? 'bg-[var(--primary-color)]/20 border-[var(--primary-color)]/40 text-white shadow-md' : 'bg-slate-800/40 border-slate-700/50 text-slate-400 hover:border-slate-600'}`}
                  >
                     <Archive size={16} className="text-[var(--primary-color)]" />
                     <div className="flex flex-col">
                        <span className="text-xs font-bold uppercase tracking-tight">Resumo Master</span>
                        <span className="text-[11px] opacity-60">O que falta receber</span>
                     </div>
                  </button>

                  <div className="pt-3 space-y-2">
                     <p className="text-[11px] font-black text-slate-500 uppercase tracking-wider mb-2">Notas Individuais ({clientInvoices.length})</p>
                     {clientInvoices.map(inv => {
                        const invTasks = tasks.filter(t => t.invoiceId === inv.id);
                        const invTotal = inv.customValue !== undefined && inv.customValue !== null
                           ? Number(inv.customValue)
                           : invTasks.reduce((sum, t) => sum + (Number(t.value) || 0), 0);
                        return (
                        <button
                           key={inv.id}
                           onClick={() => {
                              setSelectedInvoiceId(inv.id);
                              setMobileView('detail');
                           }}
                           className={`w-full text-left p-3.5 sm:p-4 rounded-2xl border transition-all group cursor-pointer ${selectedInvoiceId === inv.id ? 'bg-slate-800 border-[var(--primary-color)] text-white shadow-md' : 'bg-slate-900/50 border-slate-800/50 text-slate-500 hover:bg-slate-800'}`}
                        >
                           <div className="flex justify-between items-start mb-1">
                              <span className="text-xs font-bold truncate max-w-[130px]">{inv.title}</span>
                              {inv.status === 'Pago' ? <CheckCircle2 size={12} className="text-emerald-500" /> : <div className="w-2 h-2 rounded-full bg-amber-500" />}
                           </div>
                           <div className="flex items-center justify-between text-[11px] uppercase tracking-tight mt-1">
                              <div className="flex flex-col text-left">
                                 <span className="opacity-70">Criada: {new Date(inv.createdAt).toLocaleDateString('pt-BR')}</span>
                                 {inv.status === 'Pago' && inv.paidAt && (
                                    <span className="text-emerald-400 font-bold">Pago: {new Date(inv.paidAt).toLocaleDateString('pt-BR')}</span>
                                 )}
                              </div>
                              <span className={`font-mono font-bold text-right ${inv.status === 'Pago' ? 'text-emerald-400' : 'text-amber-400'}`}>
                                 R$ {invTotal.toLocaleString('pt-BR')}
                                 {inv.status === 'Pendente' && abatedOf(inv.id) > 0 && (
                                    <span className="block text-[11px] font-medium text-slate-400 normal-case">restam {brl(Math.max(invTotal - abatedOf(inv.id), 0))}</span>
                                 )}
                              </span>
                           </div>
                        </button>
                        );
                     })}
                  </div>
               </div>

               <div className="pt-3 border-t border-slate-800 space-y-3">
                  <div className="flex items-center justify-between px-1">
                     <span className="text-[11px] font-bold text-slate-400">Preço nos itens</span>
                     <label className="relative inline-flex items-center cursor-pointer">
                        <input 
                           type="checkbox" 
                           checked={showIndividualPrices} 
                           onChange={e => setShowIndividualPrices(e.target.checked)} 
                           className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-500"></div>
                     </label>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                     <button
                        onClick={handleExportAll}
                        className="bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-black uppercase py-3 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer touch-target"
                        title="Copiar relatório master para a área de transferência"
                     >
                        <Copy size={12} /> {copied ? 'Copiado!' : 'Copiar Master'}
                     </button>
                     <button
                        onClick={() => openWhatsAppWeb(buildWhatsAppTextMaster())}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase py-3 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer touch-target"
                        title="Abrir diretamente no WhatsApp"
                     >
                        <ExternalLink size={12} /> Abrir Zap
                     </button>
                  </div>
               </div>
            </div>

            {/* Content: Detalhe da Nota */}
            <div className={`flex-1 flex flex-col bg-slate-900 overflow-hidden relative ${mobileView === 'detail' ? 'flex' : 'hidden md:flex'}`}>
               {/* Floating Header */}
               <div className="p-4 sm:p-6 border-b border-slate-800 flex items-center justify-between bg-slate-900/80 backdrop-blur-md">
                  <div className="flex items-center gap-3">
                     {/* Mobile Back Button to Note List */}
                     <button
                        onClick={() => setMobileView('list')}
                        className="md:hidden p-2 -ml-1 text-slate-400 hover:text-white bg-slate-800/80 rounded-xl flex items-center gap-1 cursor-pointer touch-target"
                        aria-label="Voltar para a lista de notas"
                     >
                        <ChevronLeft size={18} />
                     </button>

                     <div className="w-9 h-9 sm:w-10 sm:h-10 bg-[var(--primary-color)]/10 rounded-xl flex items-center justify-center shrink-0">
                        {selectedInvoiceId ? <FileText className="text-[var(--primary-color)]" size={18} /> : <LayoutPanelLeft className="text-[var(--primary-color)]" size={18} />}
                     </div>
                     <div className="truncate">
                        <h2 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider truncate max-w-[160px] sm:max-w-xs">{selectedInvoiceId ? currentInvoice?.title : 'Visão Geral do Cliente'}</h2>
                        <p className="text-[11px] sm:text-[11px] text-slate-500 uppercase font-black truncate">{client.company || client.name}</p>
                     </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-3">
                     <div className="bg-slate-800/80 border border-slate-700 px-2.5 py-1.5 rounded-xl flex items-center gap-1.5 group cursor-pointer" onClick={() => setEditingPix(true)}>
                        <CreditCard size={12} className="text-amber-400 shrink-0" />
                        {editingPix ? (
                           <input
                              autoFocus
                              value={localPix}
                              onChange={e => setLocalPix(e.target.value)}
                              onBlur={() => { onUpdatePix(localPix); setEditingPix(false); }}
                              className="bg-transparent border-none outline-none text-[11px] text-white w-20 sm:w-24 font-mono"
                           />
                        ) : (
                           <span className="text-[11px] sm:text-[11px] font-mono text-slate-400 truncate max-w-[80px] sm:max-w-[120px]">{localPix || 'Sem Pix'}</span>
                        )}
                     </div>
                     <button onClick={onClose} className="p-2 text-slate-500 hover:text-white rounded-xl hover:bg-slate-800 transition-colors cursor-pointer" aria-label="Fechar"><X size={20} /></button>
                  </div>
               </div>

               <div className="flex-1 overflow-y-auto p-4 sm:p-8 custom-scrollbar">
                  {!selectedInvoiceId ? (
                     /* Master View */
                     <div className="space-y-8 animate-in fade-in duration-500">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                           <div className="bg-slate-800/30 p-6 rounded-3xl border border-slate-800">
                              <h4 className="text-[11px] font-black text-slate-500 uppercase mb-2 tracking-wide">Total Acumulado</h4>
                              <p className="text-3xl font-black text-white">R$ {masterGrandTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                              <p className="text-[11px] text-slate-500 mt-1 font-bold">FATURAMENTO TOTAL</p>
                           </div>

                           <div className="bg-emerald-500/10 p-6 rounded-3xl border border-emerald-500/20">
                              <h4 className="text-[11px] font-black text-emerald-400 uppercase mb-2 tracking-wide">Total Pago</h4>
                              <p className="text-3xl font-black text-emerald-400">R$ {masterPaidTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                              <p className="text-[11px] text-emerald-500/80 mt-1 font-bold">{clientInvoices.filter(i => i.status === 'Pago').length} notas quitadas</p>
                           </div>

                           <div className="bg-amber-500/10 p-6 rounded-3xl border border-amber-500/20">
                              <h4 className="text-[11px] font-black text-amber-400 uppercase mb-2 tracking-wide">Total Pendente</h4>
                              <p className="text-3xl font-black text-amber-400">R$ {masterPendingTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</p>
                              <p className="text-[11px] text-amber-500/80 mt-1 font-bold">{clientFin.pendingInvoices} {clientFin.pendingInvoices === 1 ? 'nota' : 'notas'} a receber</p>
                           </div>
                        </div>

                        <div>
                           <h4 className="text-[11px] font-black text-slate-500 uppercase mb-4 tracking-wide flex items-center gap-2">
                              <ListFilter size={12} /> Demandas Sem Nota (Avulsas)
                           </h4>
                           <div className="space-y-2">
                              {unassignedTasks.map(t => (
                                 <div key={t.id} className="p-4 bg-slate-900 border border-slate-800 rounded-2xl flex justify-between items-center group hover:border-slate-700">
                                    <span className="text-xs font-bold text-slate-300">{t.title}</span>
                                    <span className="text-xs font-black text-emerald-500">R$ {t.value.toLocaleString('pt-BR')}</span>
                                 </div>
                              ))}
                              {unassignedTasks.length === 0 && <p className="text-xs italic text-slate-600">Todas as demandas já estão vinculadas a notas específicas.</p>}
                           </div>
                        </div>
                     </div>
                  ) : (
                     /* Individual Invoice View */
                     <div className="space-y-8 animate-in slide-in-from-right-4 duration-500">
                        <div className="flex flex-col sm:flex-row justify-between sm:items-end gap-4">
                           <div>
                              <span className="text-[11px] font-black text-[var(--primary-color)] uppercase tracking-wide mb-1 block">Detalhamento da Nota</span>
                              <h3 className="text-3xl font-black text-white">{currentInvoice?.title}</h3>
                              <div className="flex flex-wrap items-center gap-2 mt-2">
                                 <span className="text-[11px] font-medium text-slate-400 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-lg">
                                    Criada em: <strong className="text-slate-200">{currentInvoice ? new Date(currentInvoice.createdAt).toLocaleDateString('pt-BR') : ''}</strong>
                                 </span>
                                 {currentInvoice?.status === 'Pago' && (
                                    <span className="text-[11px] font-black text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg flex items-center gap-1.5">
                                       <CheckCircle2 size={12} className="text-emerald-400" />
                                       Recebido em: {currentInvoice.paidAt ? new Date(currentInvoice.paidAt).toLocaleDateString('pt-BR') : 'Hoje'}
                                       {currentInvoice.paidAt && (
                                          <span className="text-[11px] uppercase tracking-wider text-emerald-300 font-bold ml-1 opacity-90">
                                             ({new Date(currentInvoice.paidAt).toLocaleString('pt-BR', { month: 'short', year: 'numeric' })})
                                          </span>
                                       )}
                                    </span>
                                 )}
                              </div>
                           </div>
                           <div className="text-left sm:text-right flex flex-col sm:items-end gap-2">
                              <span className="text-[11px] font-black text-slate-500 uppercase tracking-wide block">Total da Nota</span>
                              {editingTotal ? (
                                 <div className="flex items-center gap-2">
                                    <input
                                       autoFocus
                                       type="text"
                                       inputMode="decimal"
                                       value={localTotal}
                                       onChange={e => setLocalTotal(e.target.value)}
                                       onKeyDown={e => {
                                          if (e.key === 'Enter') handleSaveTotal();
                                          if (e.key === 'Escape') {
                                             setEditingTotal(false);
                                             if (currentInvoice) {
                                                setLocalTotal((currentInvoice.customValue ?? invoiceCalculatedTotal).toString());
                                             }
                                          }
                                       }}
                                       placeholder={invoiceCalculatedTotal.toString()}
                                       className="bg-slate-950 border border-emerald-500 rounded-xl px-3 py-1.5 text-xl font-black text-emerald-400 w-36 outline-none focus:ring-2 focus:ring-emerald-500/30"
                                    />
                                    <button
                                       type="button"
                                       onClick={handleSaveTotal}
                                       className="p-2 bg-emerald-500 text-emerald-950 rounded-xl hover:bg-emerald-400 transition-all font-black cursor-pointer"
                                       title="Salvar valor"
                                    >
                                       <Check size={16} />
                                    </button>
                                    <button
                                       type="button"
                                       onClick={() => {
                                          setEditingTotal(false);
                                          if (currentInvoice) {
                                             setLocalTotal((currentInvoice.customValue ?? invoiceCalculatedTotal).toString());
                                          }
                                       }}
                                       className="p-2 bg-slate-800 text-slate-400 rounded-xl hover:text-white transition-all cursor-pointer"
                                       title="Cancelar edição"
                                    >
                                       <X size={16} />
                                    </button>
                                 </div>
                              ) : (
                                 <div 
                                    onClick={() => setEditingTotal(true)}
                                    className="flex items-center gap-2 group cursor-pointer hover:bg-slate-800/80 px-3 py-1.5 rounded-2xl transition-all border border-slate-800 hover:border-emerald-500/40"
                                    title="Clique para editar o total da nota"
                                 >
                                    <p className="text-2xl font-black text-emerald-400">
                                       R$ {Number(localTotal || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                    </p>
                                    <PenLine size={15} className="text-slate-500 group-hover:text-emerald-400 transition-all shrink-0" />
                                 </div>
                              )}
                              
                              {isCustomValueActive && (
                                 <div className="flex items-center gap-2">
                                    <span className="text-[11px] font-bold text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-lg uppercase tracking-wider">
                                       Valor Personalizado
                                    </span>
                                    <button
                                       onClick={handleResetToCalculated}
                                       className="text-[11px] text-slate-500 hover:text-slate-300 underline cursor-pointer"
                                       title={`Restaurar soma dos itens (R$ ${invoiceCalculatedTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })})`}
                                    >
                                       Restaurar automático (R$ {invoiceCalculatedTotal.toLocaleString('pt-BR')})
                                    </button>
                                 </div>
                              )}

                              {isCustomValueActive && currentInvoice?.status === 'Pendente' && Math.abs(diferencaTotal) > 0.009 && (
                                 <p role="status" className="text-xs text-amber-400 sm:text-right max-w-xs">
                                    Os serviços somam {brl(invoiceCalculatedTotal)}, {brl(Math.abs(diferencaTotal))} {diferencaTotal > 0 ? 'a mais' : 'a menos'} que este total. O valor digitado não muda quando você adiciona serviços.
                                 </p>
                              )}

                              <div className="flex gap-2 pt-1">
                                 {currentInvoice?.status === 'Pendente' ? (
                                    <button
                                       onClick={handleMarkAsPaid}
                                       className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer"
                                    >
                                       <Check size={12} /> Marcar como Pago
                                    </button>
                                 ) : (
                                    <button
                                       onClick={handleReopenInvoice}
                                       className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/15 hover:bg-amber-500/25 text-amber-400 border border-amber-500/30 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer"
                                    >
                                       <Clock size={12} /> Reabrir Nota (Pendente)
                                    </button>
                                 )}
                                 <button
                                    onClick={handleDelete}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/20 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer"
                                 >
                                    <Trash2 size={12} /> Excluir Nota
                                 </button>
                              </div>
                           </div>
                        </div>

                        {(currentInvoice?.status === 'Pendente' || currentAbatements.length > 0) && (
                           <div className="bg-slate-800/40 border border-slate-700 rounded-2xl p-4 space-y-3">
                              <div className="flex items-center justify-between gap-3 flex-wrap">
                                 <div className="text-sm">
                                    <span className="text-slate-400">Recebido: </span>
                                    <strong className="text-emerald-400 tabular-nums">{brl(currentAbated)}</strong>
                                    {currentInvoice?.status === 'Pendente' && (
                                       <>
                                          <span className="text-slate-600 mx-2">·</span>
                                          <span className="text-slate-400">Restante: </span>
                                          <strong className="text-amber-400 tabular-nums">{brl(remainingAmount)}</strong>
                                       </>
                                    )}
                                 </div>
                                 {currentInvoice?.status === 'Pendente' && remainingAmount > 0 && (
                                    <button
                                       onClick={() => setShowAbatement(true)}
                                       className="flex items-center gap-1.5 px-3 py-1.5 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 rounded-xl text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer"
                                    >
                                       <DollarSign size={12} /> Abater valor
                                    </button>
                                 )}
                              </div>
                              {currentInvoice && currentAbatements.length > 0 && (
                                 <NotaFiscal
                                    comNota={currentComNota}
                                    disabled={savingFiscal}
                                    onChange={async v => { setSavingFiscal(true); await onMarkFiscal(currentInvoice.id, v); setSavingFiscal(false); }}
                                 />
                              )}
                              {currentAbatements.length > 0 && (
                                 <ul className="divide-y divide-slate-800 text-xs">
                                    {currentAbatements.map(a => (
                                       <li key={a.id} className="flex items-center justify-between py-2 gap-3">
                                          <span className="text-slate-400">
                                             {new Date(`${a.date.split('T')[0]}T12:00:00`).toLocaleDateString('pt-BR')}{a.method ? ` · ${a.method}` : ''}{a.abatement ? ' · abatimento' : ` · ${a.description}`}
                                          </span>
                                          <span className="flex items-center gap-3">
                                             <strong className="text-emerald-400 tabular-nums">{brl(Number(a.value) || 0)}</strong>
                                             {a.abatement ? <button
                                                onClick={() => { if (confirm(`Remover o abatimento de ${brl(Number(a.value) || 0)}? Ele sai do Fluxo de Caixa.`)) onDeleteAbatement(a.id); }}
                                                className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                                aria-label="Remover abatimento"
                                             >
                                                <Trash2 size={13} />
                                             </button> : <span className="text-[11px] text-slate-500 w-[13px]" title="Recebimento de demanda/nota">{a.taskId ? 'dem.' : 'nota'}</span>}
                                          </span>
                                       </li>
                                    ))}
                                 </ul>
                              )}
                           </div>
                        )}

                        <div className="space-y-3">
                           {invoiceTasks.map(t => (
                              <div key={t.id} className="p-5 bg-slate-800/40 border border-slate-700 rounded-[1.5rem] flex flex-col gap-3">
                                 <div className="flex items-center justify-between">
                                    <div className="flex items-center gap-4">
                                       <div className={`w-8 h-8 rounded-full border-2 flex items-center justify-center ${t.status === 'Concluído' ? 'border-emerald-500 text-emerald-500' : 'border-slate-700 text-slate-700'}`}>
                                          {t.status === 'Concluído' ? <Check size={14} /> : <div className="w-1.5 h-1.5 rounded-full bg-slate-700" />}
                                       </div>
                                       <div>
                                          <p className="text-xs font-bold text-slate-200">{t.title}</p>
                                          <p className="text-[11px] font-black uppercase text-slate-500 tracking-tighter">{t.category}</p>
                                       </div>
                                    </div>
                                    <span className="text-sm font-black text-white font-mono">
                                       {t.category === 'Demanda Rápida' ? 'Lembrete' : `R$ ${t.value.toLocaleString('pt-BR')}`}
                                    </span>
                                 </div>

                                 {/* Sub-lista de entregáveis */}
                                 {t.deliverables && t.deliverables.length > 0 && (
                                    <div className="pl-12 pt-2 border-t border-slate-800/80 space-y-1.5">
                                       {t.deliverables.map(d => (
                                          <div key={d.id} className="flex items-center justify-between text-xs text-slate-400">
                                             <div className="flex items-center gap-2">
                                                <span className={`text-[11px] ${d.completed ? 'text-emerald-400' : 'text-slate-600'}`}>
                                                   {d.completed ? '✓' : '○'}
                                                </span>
                                                <span className={d.completed ? 'line-through text-slate-500' : 'text-slate-300'}>
                                                   {d.title}
                                                </span>
                                             </div>
                                             <span className="font-mono text-[11px] text-emerald-400/80 font-bold">
                                                {Number(d.value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                             </span>
                                          </div>
                                       ))}
                                    </div>
                                 )}
                              </div>
                           ))}
                        </div>

                        <div className="space-y-2">
                           <label className="text-[11px] font-black text-slate-600 uppercase flex items-center gap-2"><PenLine size={12} /> Observações Específicas</label>
                           <textarea
                              value={localNotes}
                              onChange={e => setLocalNotes(e.target.value)}
                              onBlur={() => {
                                 if (currentInvoice && localNotes !== (currentInvoice.notes || '')) {
                                    onUpdateInvoice({ ...currentInvoice, notes: localNotes });
                                 }
                              }}
                              className="w-full h-24 bg-slate-950 border border-slate-800 rounded-2xl p-4 text-xs text-slate-200 outline-none focus:border-[var(--primary-color)] transition-all resize-none shadow-inner"
                              placeholder="Ex: Pagamento 50/50, descontos aplicados..."
                           />
                        </div>

                        {/* Format & Toggle Options for WhatsApp */}
                        <div className="bg-slate-950/60 p-4 rounded-2xl border border-slate-800 flex items-center justify-between">
                           <div className="flex items-center gap-2.5">
                              <DollarSign size={16} className="text-emerald-400" />
                              <div>
                                 <span className="text-xs font-bold text-slate-300 block">Exibir preço individual em cada serviço na mensagem</span>
                                 <span className="text-[11px] text-slate-500 font-medium">O valor total final da nota será sempre mantido</span>
                              </div>
                           </div>
                           <label className="relative inline-flex items-center cursor-pointer">
                              <input 
                                 type="checkbox" 
                                 checked={showIndividualPrices} 
                                 onChange={e => setShowIndividualPrices(e.target.checked)} 
                                 className="sr-only peer"
                              />
                              <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
                           </label>
                        </div>

                        <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-3">
                           <button
                              onClick={handleExportSingle}
                              className="bg-white hover:bg-slate-200 text-slate-950 font-black py-4 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-95 text-xs uppercase tracking-wide shadow-lg"
                              title="Copiar texto formatado para a área de transferência"
                           >
                              {copied ? <CheckCircle2 size={18} className="text-emerald-600" /> : <Copy size={18} className="text-slate-900" />}
                              {copied ? 'Copiado!' : 'Copiar Texto'}
                           </button>

                           <button
                              onClick={() => openWhatsAppWeb(buildWhatsAppTextSingle())}
                              className="bg-emerald-600 hover:bg-emerald-500 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-95 text-xs uppercase tracking-wide shadow-lg"
                              title="Abrir diretamente no WhatsApp Web / App com o texto pronto"
                           >
                              <ExternalLink size={18} />
                              Abrir no WhatsApp
                           </button>

                           <button
                              onClick={() => window.print()}
                              className="bg-slate-800 hover:bg-slate-700 text-white font-black py-4 rounded-2xl border border-slate-700 flex items-center justify-center gap-2 transition-all text-xs uppercase tracking-wide"
                              title="Gerar ou imprimir PDF limpo e organizado"
                           >
                              <Printer size={18} /> PDF / Imprimir
                           </button>
                        </div>
                     </div>
                  )}
               </div>
            </div>
         </div>

         {/* Direto no body: dentro da janela (position: fixed) a impressão ficava presa a uma folha */}
         {createPortal(<div id="printable-area" className="hidden print:block text-slate-900 bg-white font-sans">
            <div className="flex justify-between items-start border-b-2 border-slate-900 pb-6 mb-6">
               <div>
                  <h1 className="text-2xl font-black tracking-wider text-slate-900 uppercase">{businessName || APP_NAME}</h1>
                  <p className="text-xs text-slate-500 uppercase font-bold mt-1">Comprovante de Prestação de Serviços</p>
               </div>
               <div className="text-right">
                  <h2 className="text-lg font-bold text-slate-900 uppercase">
                     {selectedInvoiceId ? currentInvoice?.title : 'Relatório Master de Serviços'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1 font-medium">Emissão: {new Date().toLocaleDateString('pt-BR')}</p>
                  {selectedInvoiceId && currentInvoice && (
                     <span className={`inline-block mt-2 px-3 py-1 rounded text-xs font-black uppercase ${
                        currentInvoice.status === 'Pago' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
                     }`}>
                        Status: {currentInvoice.status}
                     </span>
                  )}
               </div>
            </div>

            <div className="grid grid-cols-2 gap-6 mb-6 p-4 bg-slate-50 border border-slate-200 rounded-xl print-avoid-break">
               <div>
                  <p className="text-[11px] font-black uppercase text-slate-500">Cliente / Empresa</p>
                  <p className="text-sm font-bold text-slate-900 mt-0.5">{client.name}</p>
                  <p className="text-xs text-slate-600">{client.company || 'Sem empresa informada'}</p>
                  {client.contact && <p className="text-xs text-slate-600 mt-1">Contato: {client.contact}</p>}
               </div>
               <div>
                  <p className="text-[11px] font-black uppercase text-slate-500">Dados Financeiros</p>
                  <p className="text-xs font-bold text-slate-900 mt-0.5">Chave PIX: {localPix || 'A combinar'}</p>
                  <p className="text-[11px] text-slate-500 mt-1">Sua transferência PIX confirma a quitação do documento.</p>
               </div>
            </div>

            <div className="mb-6">
               <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 mb-3">{selectedInvoiceId ? 'Detalhamento dos Serviços Concluídos' : 'Notas em aberto'}</h3>
               <table className="w-full text-left border-collapse border border-slate-300">
                  <thead>
                     <tr className="bg-slate-100 border-b border-slate-300 text-slate-700 text-xs uppercase font-bold">
                        <th className="p-3 border-r border-slate-300">Item / Serviço</th>
                        <th className="p-3 border-r border-slate-300">Categoria</th>
                        <th className="p-3 text-right">Valor (R$)</th>
                     </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 text-xs">
                     {selectedInvoiceId ? (
                        invoiceTasks.filter(t => t.status === 'Concluído').map(t => (
                           <tr key={t.id} className="print-avoid-break">
                              <td className="p-3 border-r border-slate-200 font-medium text-slate-900">{t.title}</td>
                              <td className="p-3 border-r border-slate-200 text-slate-600">{t.category}</td>
                              <td className="p-3 text-right font-bold text-slate-900">
                                 {t.category === 'Demanda Rápida' ? 'Lembrete' : `R$ ${t.value.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`}
                              </td>
                           </tr>
                        ))
                     ) : (
                        <>
                           {openItems.notes.map(({ invoice, tasks: servicos, summary }) => (
                              <React.Fragment key={invoice.id}>
                                 <tr className="bg-slate-50 print-avoid-break"><td colSpan={3} className="p-3 font-black uppercase text-slate-900">Nota: {invoice.title}</td></tr>
                                 {servicos.map(t => (
                                    <tr key={t.id} className="print-avoid-break">
                                       <td className="p-3 border-r border-slate-200 font-medium text-slate-900">{t.title}{t.status !== 'Concluído' && ' (em andamento)'}</td>
                                       <td className="p-3 border-r border-slate-200 text-slate-600">{t.category}</td>
                                       <td className="p-3 text-right font-bold text-slate-900">{t.category === 'Demanda Rápida' ? 'Lembrete' : brl(Number(t.value) || 0)}</td>
                                    </tr>
                                 ))}
                                 <tr className="print-avoid-break">
                                    <td colSpan={3} className="p-3 text-right text-slate-700">
                                       Total da nota: <strong>{brl(summary.total)}</strong>
                                       {summary.received > 0 && <> · Já recebido: <strong>{brl(summary.received)}</strong></>}
                                       {' '}· Falta pagar: <strong className="text-slate-900">{brl(summary.remaining)}</strong>
                                    </td>
                                 </tr>
                              </React.Fragment>
                           ))}
                           {openItems.standalone.map(t => (
                              <tr key={t.id} className="print-avoid-break">
                                 <td className="p-3 border-r border-slate-200 font-medium text-slate-900">{semPrefixo(t.description)}</td>
                                 <td className="p-3 border-r border-slate-200 text-slate-600">Sem nota</td>
                                 <td className="p-3 text-right font-bold text-slate-900">{brl(Number(t.value) || 0)}</td>
                              </tr>
                           ))}
                           {openItems.total === 0 && <tr><td colSpan={3} className="p-3 text-slate-600">Nenhum valor em aberto.</td></tr>}
                        </>
                     )}
                  </tbody>
               </table>
            </div>

            <div className="flex justify-between items-start border-t-2 border-slate-900 pt-4 print-avoid-break">
               <div className="max-w-md">
                  {selectedInvoiceId && currentInvoice?.notes && (
                     <div>
                        <p className="text-[11px] font-black uppercase text-slate-500">Observações Especificadas:</p>
                        <p className="text-xs text-slate-700 mt-1 whitespace-pre-wrap">{currentInvoice.notes}</p>
                     </div>
                  )}
               </div>
               <div className="text-right bg-slate-50 p-4 border border-slate-300 rounded-xl min-w-[220px]">
                  {selectedInvoiceId && currentInvoice?.status === 'Pendente' && currentAbated > 0 && (
                     <div className="mb-2 pb-2 border-b border-slate-200 text-xs text-slate-600 space-y-0.5">
                        <p>Já recebido: <strong>{brl(currentAbated)}</strong></p>
                        <p className="font-black uppercase text-slate-500 text-[11px] pt-1">Restante a pagar</p>
                        <p className="text-lg font-black text-slate-900">{brl(remainingAmount)}</p>
                     </div>
                  )}
                  <p className="text-[11px] font-black uppercase text-slate-500">Valor Total {selectedInvoiceId && currentAbated > 0 && currentInvoice?.status === 'Pendente' ? 'da Nota' : 'a Pagar'}</p>
                  <p className="text-2xl font-black text-slate-900 mt-1">
                     R$ {
                        selectedInvoiceId
                           ? (currentInvoice?.customValue ?? invoiceTasks.filter(t => t.status === 'Concluído').reduce((a, c) => a + c.value, 0)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })
                           : openItems.total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })
                     }
                  </p>
               </div>
            </div>

            <div className="mt-12 pt-4 border-t border-slate-200 text-center text-[11px] text-slate-400">
               Documento emitido eletronicamente via {APP_NAME}. Qualquer dúvida entre em contato com o prestador responsável.
            </div>
         </div>, document.body)}
      </div>
   );
};

export default ProjectNoteModal;
