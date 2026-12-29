import React from 'react';
import { origem, porCliente, porOrigem, type RelatorioDeVendas } from '@/lib/declaracao';
import type { Client, Invoice, Task, Transaction } from '@/types';
import { getLocalDateString } from '@/utils/dateUtils';

interface Props {
  titulo: string;
  /** entradas pagas do período */
  entradas: Transaction[];
  /** quando informadas, o relatório também mostra as saídas e o saldo */
  despesas?: Transaction[];
  transactions: Transaction[];
  tasks: Task[];
  invoices: Invoice[];
  clients: Client[];
  businessName?: string;
  abertura: string | null;
  /** relatório de vendas: resumo por tipo de cliente, tabela de clientes e vendas a receber */
  vendas?: RelatorioDeVendas;
  /** filtros aplicados, para um relatório parcial não ser confundido com o total do ano */
  filtros?: string;
  detalhar?: boolean;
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

const H2: React.CSSProperties = { fontSize: '12pt', fontWeight: 700, margin: '6mm 0 1mm' };

const RelatorioImpresso: React.FC<Props> = ({ titulo, entradas, despesas, transactions, tasks, invoices, clients, businessName, abertura, vendas, filtros, detalhar = true }) => {
  const soma = (l: Transaction[]) => l.reduce((s, t) => s + Math.round((Number(t.value) || 0) * 100), 0) / 100;
  const total = soma(entradas);
  const partes = porOrigem(entradas, abertura);
  const meses = [...new Set(entradas.map(t => t.date.slice(0, 7)))].sort()
    .map(m => ({ mes: m.split('-').reverse().join('/'), recebido: soma(entradas.filter(t => t.date.startsWith(m))) }));
  const grupos = porCliente(entradas, transactions, tasks, invoices, clients);
  return (
    <div id="printable-area">
      <style>{CSS}</style>
      <h1 style={{ fontSize: '16pt', fontWeight: 700 }}>{titulo}</h1>
      <p style={{ color: '#555' }}>{businessName ? `${businessName} · ` : ''}Gerado em {dia(getLocalDateString())}. Dinheiro que entrou no fluxo de caixa, pela data do pagamento.</p>
      {filtros && <p style={{ fontWeight: 700 }}>Relatório parcial. Filtros: {filtros}</p>}
      <p style={{ fontSize: '13pt', fontWeight: 700, margin: '4mm 0' }}>Total recebido: {brl(total)}</p>
      {despesas && <p style={{ marginBottom: '4mm' }}>Despesas: {brl(soma(despesas))} · Saldo: {brl(total - soma(despesas))}</p>}
      {abertura && <p>Pelo MEI: {brl(partes.MEI)} · pelo CPF: {brl(partes.CPF)} · falta marcar: {brl(partes['Falta marcar'])}</p>}

      {vendas && (
        <>
          <h2 style={H2}>Resumo</h2>
          <table style={{ maxWidth: '120mm' }}>
            <tbody>
              <tr style={{ fontWeight: 700 }}><td>Serviços prestados no período ({vendas.quantidade})</td><td className="num">{brl(vendas.prestado)}</td></tr>
              <tr><td>Recebido de empresas (CNPJ)</td><td className="num">{brl(vendas.recebido.PJ)}</td></tr>
              <tr><td>Recebido de pessoas físicas (CPF)</td><td className="num">{brl(vendas.recebido.PF)}</td></tr>
              <tr><td>Recebido sem tipo de cliente informado</td><td className="num">{brl(vendas.recebido.nao)}</td></tr>
              <tr style={{ fontWeight: 700 }}><td>Total recebido</td><td className="num">{brl(vendas.recebido.total)}</td></tr>
              <tr><td>Serviços feitos no período e ainda não recebidos</td><td className="num">{brl(vendas.aberto)}</td></tr>
            </tbody>
          </table>
          <p style={{ color: '#555', marginTop: '2mm' }}>No imposto de renda do CPF vale a data do recebimento. Na declaração do MEI (DASN), confirme com um contador se os serviços ainda não recebidos também entram.</p>

          <p style={{ color: '#555' }}>Serviço prestado conta no mês em que foi feito; recebimento, no mês em que o dinheiro entrou. Por isso os totais de cada mês podem ser diferentes. Nota com valor combinado (desconto ou acréscimo) também difere da soma dos serviços.</p>

          <h2 style={H2}>Mês a mês</h2>
          <table>
            <thead><tr><th>Mês</th><th className="num">Serviços prestados</th><th className="num">Recebido de empresas</th><th className="num">Pessoas físicas</th><th className="num">Não informado</th><th className="num">Total recebido</th></tr></thead>
            <tbody>
              {vendas.meses.map(m => <tr key={m.mes}><td>{m.mes}</td><td className="num">{brl(vendas.servicos.find(s => s.mes === m.mes)?.total ?? 0)}</td><td className="num">{brl(m.PJ)}</td><td className="num">{brl(m.PF)}</td><td className="num">{brl(m.nao)}</td><td className="num">{brl(m.total)}</td></tr>)}
              <tr style={{ fontWeight: 700 }}><td>Total</td><td className="num">{brl(vendas.prestado)}</td><td className="num">{brl(vendas.recebido.PJ)}</td><td className="num">{brl(vendas.recebido.PF)}</td><td className="num">{brl(vendas.recebido.nao)}</td><td className="num">{brl(vendas.recebido.total)}</td></tr>
            </tbody>
          </table>

          <h2 style={H2}>Clientes ({vendas.clientes.filter(c => c.id).length})</h2>
          <table>
            <thead><tr><th>Cliente</th><th>Tipo</th><th>CPF/CNPJ</th><th className="num">Pagamentos</th><th className="num">Recebido</th><th className="num">A receber</th></tr></thead>
            <tbody>
              {vendas.clientes.map(c => <tr key={c.id}><td>{c.nome}</td><td>{c.tipo || 'Não informado'}</td><td style={{ whiteSpace: 'nowrap' }}>{c.documento || 'Não informado'}</td><td className="num">{c.pagamentos}</td><td className="num">{brl(c.recebido)}</td><td className="num">{brl(c.aberto)}</td></tr>)}
              <tr style={{ fontWeight: 700 }}><td colSpan={3}>Total</td><td className="num">{vendas.entradas.length}</td><td className="num">{brl(vendas.recebido.total)}</td><td className="num">{brl(vendas.aberto)}</td></tr>
            </tbody>
          </table>
          {detalhar && vendas.servicos.length > 0 && <h2 style={{ ...H2, marginTop: '9mm' }}>Serviços prestados, mês a mês</h2>}
          {detalhar && vendas.servicos.map(m => (
            <section key={m.mes} className="cliente">
              <h2 style={{ display: 'flex', justifyContent: 'space-between', gap: '6mm', fontSize: '11.5pt', fontWeight: 700 }}>
                <span>{m.mes} ({m.lista.length} {m.lista.length === 1 ? 'serviço' : 'serviços'})</span><span style={{ whiteSpace: 'nowrap' }}>{brl(m.total)}</span>
              </h2>
              <table>
                <thead><tr><th className="data">Feito em</th><th style={{ width: '48mm' }}>Cliente</th><th>Serviço</th><th style={{ width: '32mm' }}>Situação</th><th className="num">Valor</th></tr></thead>
                <tbody>{m.lista.map(s => <tr key={s.id}><td className="data">{dia(s.data)}</td><td>{s.cliente}</td><td>{s.servico}</td><td>{s.situacao}</td><td className="num">{brl(s.valor)}</td></tr>)}</tbody>
              </table>
            </section>
          ))}

          {detalhar && grupos.length > 0 && <h2 style={{ ...H2, marginTop: '9mm' }}>Pagamentos recebidos, por cliente</h2>}
        </>
      )}

      {!vendas && <table style={{ maxWidth: '80mm' }}>
        <thead><tr><th>Mês</th><th className="num">Recebido</th></tr></thead>
        <tbody>{meses.map(m => <tr key={m.mes}><td>{m.mes}</td><td className="num">{brl(m.recebido)}</td></tr>)}</tbody>
      </table>}

      {detalhar && grupos.map(g => (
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
          {/* no relatório de vendas esses serviços já saem na lista mês a mês */}
          {!vendas && g.notas.map(n => (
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

      {detalhar && vendas && vendas.abertas.length > 0 && (
        <section className="cliente">
          <h2 style={{ display: 'flex', justifyContent: 'space-between', gap: '6mm', fontSize: '11.5pt', fontWeight: 700 }}>
            <span>Quanto falta receber</span><span style={{ whiteSpace: 'nowrap' }}>{brl(vendas.aberto)}</span>
          </h2>
          <table>
            <thead><tr><th className="data">Feito em</th><th>Cliente</th><th>Serviço</th><th className="num">Falta receber</th></tr></thead>
            <tbody>{porCliente(vendas.abertas, transactions, tasks, invoices, clients).flatMap(g => g.pagamentos.map(({ tx, servico }) => (
              <tr key={tx.id}><td className="data">{dia(tx.date)}</td><td>{g.nome}</td><td>{servico.replace(/^Pagamento da nota/, 'Saldo da nota')}</td><td className="num">{brl(tx.value)}</td></tr>
            )))}</tbody>
          </table>
        </section>
      )}

      {despesas && despesas.length > 0 && (
        <section className="cliente">
          <h2 style={{ display: 'flex', justifyContent: 'space-between', gap: '6mm', fontSize: '11.5pt', fontWeight: 700 }}>
            <span>Despesas</span><span style={{ whiteSpace: 'nowrap' }}>{brl(soma(despesas))}</span>
          </h2>
          <table>
            <thead><tr><th className="data">Data</th><th>Descrição</th><th>Categoria</th><th className="num">Valor</th></tr></thead>
            <tbody>{despesas.map(t => <tr key={t.id}><td className="data">{dia(t.date)}</td><td>{t.description}{t.status === 'Pendente' && ' (pendente)'}</td><td>{t.category}</td><td className="num">{brl(t.value)}</td></tr>)}</tbody>
          </table>
        </section>
      )}
    </div>
  );
};

export default RelatorioImpresso;
