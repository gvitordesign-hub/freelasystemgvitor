import React from 'react';
import { origem, porCliente, type Origem } from '@/lib/declaracao';
import type { Client, Invoice, Task, Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';

interface Props {
  ano: number;
  entradas: Transaction[];
  transactions: Transaction[];
  tasks: Task[];
  invoices: Invoice[];
  clients: Client[];
  businessName?: string;
  abertura: string | null;
  meses: { mes: string; recebido: number }[];
  total: number;
  partes: Record<Origem, number>;
}

const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dia = (d?: string) => d ? d.slice(0, 10).split('-').reverse().join('/') : '';

// O relatório tem várias páginas: precisa sair do posicionamento absoluto usado nas notas de uma página
const CSS = `
#printable-area { display: none; }
@media print {
  html { background: #fff !important; }
  #root { display: none !important; }
  #printable-area { display: block; position: static !important; padding: 0 !important; font-size: 9.5pt; line-height: 1.35; }
  #printable-area table { width: 100%; border-collapse: collapse; }
  #printable-area th { text-align: left; font-size: 8pt; color: #555; border-bottom: 1px solid #999; padding: 3px 6px 3px 0; }
  #printable-area td { border-bottom: 1px solid #ddd; padding: 3px 6px 3px 0; vertical-align: top; overflow-wrap: anywhere; }
  #printable-area tr { break-inside: avoid; }
  #printable-area thead { display: table-header-group; }
  #printable-area .num { text-align: right; padding-right: 0; white-space: nowrap; }
  #printable-area .data { width: 22mm; white-space: nowrap; }
  #printable-area h2, #printable-area h3 { break-after: avoid; }
  #printable-area .cliente { margin-top: 7mm; }
}`;

const RelatorioImpresso: React.FC<Props> = ({ ano, entradas, transactions, tasks, invoices, clients, businessName, abertura, meses, total, partes }) => {
  const grupos = porCliente(entradas, transactions, tasks, invoices, clients);
  return (
    <div id="printable-area">
      <style>{CSS}</style>
      <h1 style={{ fontSize: '16pt', fontWeight: 700 }}>Serviços prestados e recebidos em {ano}</h1>
      <p style={{ color: '#555' }}>{businessName ? `${businessName} · ` : ''}Gerado em {dia(getLocalDateString())}. Dinheiro que entrou no fluxo de caixa, pela data do pagamento.</p>
      <p style={{ fontSize: '13pt', fontWeight: 700, margin: '4mm 0' }}>Total recebido: {brl(total)}</p>
      {abertura && <p>Pelo MEI: {brl(partes.MEI)} · pelo CPF: {brl(partes.CPF)} · falta marcar: {brl(partes['Falta marcar'])}</p>}

      <table style={{ maxWidth: '80mm' }}>
        <thead><tr><th>Mês</th><th className="num">Recebido</th></tr></thead>
        <tbody>{meses.filter(m => m.recebido).map(m => <tr key={m.mes}><td>{m.mes}</td><td className="num">{brl(m.recebido)}</td></tr>)}</tbody>
      </table>

      {grupos.map(g => (
        <section key={g.id} className="cliente">
          <h2 style={{ display: 'flex', justifyContent: 'space-between', gap: '6mm', fontSize: '11.5pt', fontWeight: 700 }}>
            <span>{g.nome}</span><span style={{ whiteSpace: 'nowrap' }}>{brl(g.total)}</span>
          </h2>
          <table>
            <thead><tr><th className="data">Pago em</th><th>Serviço</th>{abertura && <th>Recebido por</th>}<th className="num">Valor recebido</th></tr></thead>
            <tbody>
              {g.pagamentos.map(({ tx, servico }) => (
                <tr key={tx.id}><td className="data">{dia(tx.date)}</td><td>{servico}</td>{abertura && <td>{origem(tx, abertura)}</td>}<td className="num">{brl(tx.value)}</td></tr>
              ))}
            </tbody>
          </table>
          {g.notas.map(n => (
            <div key={n.id} style={{ margin: '3mm 0 0 6mm' }}>
              <h3 style={{ fontSize: '9pt', fontWeight: 700 }}>Serviços da nota {n.titulo} <span style={{ fontWeight: 400, color: '#555' }}>(detalhe, não entra na soma)</span></h3>
              <table>
                <thead><tr><th className="data">Feito em</th><th>Serviço</th><th className="num">Valor do serviço</th></tr></thead>
                <tbody>{n.servicos.map(s => <tr key={s.id}><td className="data">{dia(s.date)}</td><td>{s.title.trim()}</td><td className="num">{brl(Number(s.value) || 0)}</td></tr>)}</tbody>
              </table>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
};

export default RelatorioImpresso;
