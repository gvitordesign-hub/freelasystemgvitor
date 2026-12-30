import React from 'react';
import { formatarDocumento } from '@/lib/documento';
import { getLocalDateString } from '@/utils/dateUtils';
import { brl, dataBr, MESES } from './ui';
import formulario from './formulario-oficial.svg';

/** O formulário precisa estar carregado antes de abrir a impressão. */
export const carregarFormulario = async () => { const i = new Image(); i.src = formulario; await i.decode(); };

export interface LinhaRecebida { id: string; data: string; cliente: string; nota: string; valor: number; comNota: boolean }
interface Props {
  ano: number;
  mes: string; // '01' a '12'
  /** com MEI aberto, a lista mostra a nota fiscal de cada recebimento */
  mei: boolean;
  cnpj: string;
  nome?: string;
  negocio?: string;
  valores: { semNota: number; comNota: number; total: number };
  linhas: LinhaRecebida[];
  meses: { mes: string; total: number }[];
  totalAno: number;
  foraDoMei: number;
  teto: number | null;
}

const CSS = `
#printable-area { display: none; }
@media print {
  #printable-area { display: block; padding: 0 !important; font-size: 10pt; line-height: 1.35; }
  #printable-area table { width: 100%; border-collapse: collapse; }
  #printable-area th, #printable-area td { text-align: left; padding: 1.5mm 2mm; vertical-align: top; overflow-wrap: anywhere; }
  #printable-area tr { break-inside: avoid; }
  #printable-area h1 { font-size: 15pt; font-weight: 700; }
  #printable-area h2 { font-size: 12pt; font-weight: 700; margin: 7mm 0 2mm; break-after: avoid; }
  #printable-area .v { text-align: right; white-space: nowrap; }
  #printable-area .total { font-weight: 700; }
  @page formulario { size: A4; margin: 0; }
  .oficial { page: formulario; break-after: page; display: block; width: 210mm; height: 296.9mm; }
  .oficial text { font: 11px "Times New Roman", Times, serif; fill: #000; }
  .lista th { font-size: 8pt; color: #555; border-bottom: 1px solid #999; }
  .lista td { border-bottom: 1px solid #ddd; }
  .lista .q { width: 7mm; }
  .lista .q span { display: inline-block; width: 3.5mm; height: 3.5mm; border: 1px solid #555; }
}`;

const FaturamentoImpresso: React.FC<Props> = ({ ano, mes, mei, cnpj, nome, negocio, valores, linhas, meses, totalAno, foraDoMei, teto }) => {
  const periodo = `${MESES[Number(mes) - 1]} de ${ano}`;
  const valor = (v: number) => v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return (
    <div id="printable-area">
      <style>{CSS}</style>
      {/* Arquivo original do governo ao fundo; só os campos são escritos, nas medidas dele (em pontos).
          Comércio e indústria ficam em branco: quem presta serviço preenche de VII a X. */}
      <svg className="oficial" viewBox="0 0 595.32 841.92" preserveAspectRatio="xMidYMin meet">
        <image href={formulario} width="595.32" height="841.92" />
        <text x="92" y="112.8">{formatarDocumento(cnpj)}</text>
        <text x="178" y="139.8">{nome}</text>
        <text x="156" y="166.7">{periodo}</text>
        <g textAnchor="end">
          <text x="530" y="444.8">{valor(valores.semNota)}</text>
          <text x="530" y="484.4">{valor(valores.comNota)}</text>
          <text x="530" y="511.3">{valor(valores.total)}</text>
          <text x="530" y="538.2" style={{ fontWeight: 700 }}>{valor(valores.total)}</text>
        </g>
      </svg>

      <h1>Faturamento de {periodo.toLowerCase()}</h1>
      <p style={{ color: '#555' }}>{[negocio, `gerado em ${dataBr(getLocalDateString())}`, 'serviços recebidos, pela data do pagamento'].filter(Boolean).join(' · ')}</p>

      <h2>Recebimentos do mês ({linhas.length})</h2>
      <table className="lista">
        <thead><tr><th className="q"><span style={{ border: 0 }} /></th><th style={{ width: '25mm' }}>Data</th><th>Cliente</th><th>Nota do cliente</th>{mei && <th>Nota fiscal</th>}<th className="v">Valor</th></tr></thead>
        <tbody>
          {linhas.map(l => <tr key={l.id}><td className="q"><span /></td><td style={{ whiteSpace: 'nowrap' }}>{dataBr(l.data)}</td><td>{l.cliente}</td><td>{l.nota}</td>{mei && <td>{l.comNota ? 'Com' : 'Sem'}</td>}<td className="v">{brl(l.valor)}</td></tr>)}
          <tr className="total"><td /><td colSpan={mei ? 4 : 3}>Total do mês</td><td className="v">{brl(valores.total)}</td></tr>
        </tbody>
      </table>
      <p style={{ color: '#555', marginTop: '1mm' }}>Cada linha é o que entrou de uma nota em um dia. Marque o quadrado do que encontrar no extrato; o banco pode mostrar o valor dividido em mais de um Pix.</p>

      <section className="print-avoid-break">
        <h2>Recebimentos de {ano}</h2>
        <table className="lista" style={{ maxWidth: '100mm' }}>
          <tbody>
            {meses.map((m, i) => <tr key={m.mes} className={m.mes === mes ? 'total' : undefined}><td>{MESES[i]}</td><td className="v">{brl(m.total)}</td></tr>)}
            <tr className="total"><td>Total do ano</td><td className="v">{brl(totalAno)}</td></tr>
          </tbody>
        </table>
        {foraDoMei > 0 && <p>Recebido no CPF, fora desta soma: {brl(foraDoMei)}</p>}
        {mei && teto !== null && <p>Teto do MEI em {ano}: {brl(teto)}</p>}
      </section>
    </div>
  );
};

export default FaturamentoImpresso;
