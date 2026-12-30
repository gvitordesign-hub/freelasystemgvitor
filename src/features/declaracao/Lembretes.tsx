import React, { useState } from 'react';
import { Bell, CalendarPlus } from 'lucide-react';
import { agendaLembretes, guiasDas, type DasPago } from '@/lib/mei';
import { botaoEscuro, Secao } from './ui';

/** Leva a conferência mensal e as guias DAS (deste ano e do próximo) para a agenda do celular. */
const Lembretes: React.FC<{ abertura: string | null; pagos: DasPago[]; hoje: string }> = ({ abertura, pagos, hoje }) => {
  const [permissao, setPermissao] = useState(() => 'Notification' in window ? Notification.permission : 'denied');
  const baixar = () => {
    const ano = Number(hoje.slice(0, 4));
    const guias = abertura ? [ano, ano + 1].flatMap(a => guiasDas(a, abertura, pagos, hoje)) : [];
    const url = URL.createObjectURL(new Blob([agendaLembretes(guias, hoje)], { type: 'text/calendar;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'briffy-lembretes.ics';
    a.click();
    URL.revokeObjectURL(url);
  };
  return (
    <Secao id="lembretes" titulo="Lembretes" ajuda={`O Briffy avisa em todas as telas: conferência a partir do dia 1º${abertura ? ' e DAS a partir de 10 dias antes' : ''}.`}>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={botaoEscuro} onClick={baixar}><CalendarPlus size={14} aria-hidden /> Lembretes no celular</button>
        {permissao === 'default' && <button type="button" className={botaoEscuro} onClick={() => Notification.requestPermission().then(setPermissao)}><Bell size={14} aria-hidden /> Ativar notificações</button>}
      </div>
      <p className="text-xs text-slate-500">"Lembretes no celular" baixa um arquivo: abra no celular para a agenda avisar todo dia 2{abertura && ', e do DAS 3 dias antes e no dia'}. As notificações só aparecem com o Briffy aberto.</p>
    </Secao>
  );
};

export default Lembretes;
