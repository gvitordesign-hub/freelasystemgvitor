-- Recebimento com nota fiscal emitida (campo VIII do relatório mensal) ou sem (campo VII). Só acrescenta a coluna.
ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS com_nf BOOLEAN NOT NULL DEFAULT false;
