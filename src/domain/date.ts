/**
 * Utilitários de data do domínio.
 * Internamente as datas de validade são guardadas como ISO (AAAA-MM-DD);
 * na interface são exibidas e digitadas no padrão brasileiro (DD/MM/AAAA).
 */

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const BR_DATE_REGEX = /^(\d{2})\/(\d{2})\/(\d{4})$/;

function isRealDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

/** Converte AAAA-MM-DD em Date local (meia-noite), ou null se inválida. */
export function parseISODate(iso?: string): Date | null {
  if (!iso) return null;
  const match = ISO_DATE_REGEX.exec(iso.trim());
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  if (!isRealDate(y, m, d)) return null;
  return new Date(y, m - 1, d);
}

export function isValidISODate(iso?: string): boolean {
  return parseISODate(iso) !== null;
}

/** Date -> AAAA-MM-DD (data local). */
export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Soma dias a uma data, retornando AAAA-MM-DD. */
export function addDaysISO(base: Date, days: number): string {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
  return toISODate(d);
}

/** AAAA-MM-DD -> DD/MM/AAAA. Retorna o valor original se não for uma data ISO válida. */
export function formatDateBR(iso?: string): string {
  const date = parseISODate(iso);
  if (!date || !iso) return iso ?? '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** DD/MM/AAAA -> AAAA-MM-DD, ou null se inválida. */
export function parseDateBR(input?: string): string | null {
  if (!input) return null;
  const match = BR_DATE_REGEX.exec(input.trim());
  if (!match) return null;
  const [, d, m, y] = match.map(Number);
  if (!isRealDate(y, m, d)) return null;
  return toISODate(new Date(y, m - 1, d));
}

/** Aplica máscara DD/MM/AAAA enquanto o usuário digita. */
export function maskDateBR(text: string): string {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/** Formata um timestamp ISO completo como "DD/MM/AAAA HH:mm". */
export function formatDateTimeBR(timestamp?: string): string {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  if (isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}
