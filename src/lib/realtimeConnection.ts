// Mantém um canal de tempo real aberto. Se cair, troca por outro, esperando cada vez mais (4 s até 1 min).
// O fechamento do canal que nós mesmos trocamos também chega como CLOSED: não pode contar como nova queda,
// senão a troca se repete sem fim e recarrega todos os dados a cada volta.
interface Opcoes<C> {
  open: (onStatus: (status: string) => void) => C;
  close: (channel: C) => void;
  onUp: () => void;
  onDown: () => void;
  onRetry: () => void;
}

export const keepConnected = <C>({ open, close, onUp, onDown, onRetry }: Opcoes<C>) => {
  let stopped = false;
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let current: C;

  const connect = () => {
    let replaced = false;
    const channel = open(status => {
      if (stopped || replaced) return;
      if (status === 'SUBSCRIBED') {
        clearTimeout(timer);
        failures = 0;
        onUp();
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        onDown();
        clearTimeout(timer);
        timer = setTimeout(() => {
          replaced = true;
          failures++;
          close(channel);
          connect();
          onRetry();
        }, Math.min(4000 * 2 ** failures, 60000));
      }
    });
    current = channel;
  };
  connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    close(current);
  };
};
