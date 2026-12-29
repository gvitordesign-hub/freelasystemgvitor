/** CPF e CNPJ (o CNPJ novo aceita letras nas 12 primeiras posições). */
export const limparDocumento = (v: string) => v.toUpperCase().replace(/[^0-9A-Z]/g, '');

const digito = (base: string, pesos: number[]) => {
  const soma = [...base].reduce((s, c, i) => s + (c.charCodeAt(0) - 48) * pesos[i], 0);
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
};

export const cpfValido = (v: string) => {
  const d = limparDocumento(v);
  if (!/^\d{11}$/.test(d) || /^(\d)\1{10}$/.test(d)) return false;
  const p1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
  const a = digito(d.slice(0, 9), p1);
  const b = digito(d.slice(0, 9) + a, [11, ...p1]);
  return d.endsWith(`${a}${b}`);
};

export const cnpjValido = (v: string) => {
  const d = limparDocumento(v);
  if (!/^[0-9A-Z]{12}\d{2}$/.test(d) || /^(.)\1{13}$/.test(d)) return false;
  const p = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  const a = digito(d.slice(0, 12), p);
  const b = digito(d.slice(0, 12) + a, [6, ...p]);
  return d.endsWith(`${a}${b}`);
};

export const formatarDocumento = (v?: string | null) => {
  const d = limparDocumento(v ?? '');
  if (d.length === 11) return d.replace(/^(.{3})(.{3})(.{3})(.{2})$/, '$1.$2.$3-$4');
  if (d.length === 14) return d.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5');
  return d;
};
