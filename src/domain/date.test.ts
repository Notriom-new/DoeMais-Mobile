import {
  addDaysISO,
  formatDateBR,
  isValidISODate,
  maskDateBR,
  parseDateBR,
  toISODate,
} from './date';

describe('Date Domain - datas no padrão brasileiro', () => {
  it('converte DD/MM/AAAA para ISO', () => {
    expect(parseDateBR('31/12/2026')).toBe('2026-12-31');
    expect(parseDateBR('01/02/2027')).toBe('2027-02-01');
  });

  it('rejeita datas inexistentes ou mal formatadas', () => {
    expect(parseDateBR('31/02/2026')).toBeNull();
    expect(parseDateBR('29/02/2027')).toBeNull(); // 2027 não é bissexto
    expect(parseDateBR('2026-12-31')).toBeNull();
    expect(parseDateBR('1/1/2026')).toBeNull();
    expect(parseDateBR('')).toBeNull();
  });

  it('aceita 29/02 em ano bissexto', () => {
    expect(parseDateBR('29/02/2028')).toBe('2028-02-29');
  });

  it('formata ISO para DD/MM/AAAA', () => {
    expect(formatDateBR('2026-12-31')).toBe('31/12/2026');
    expect(formatDateBR(undefined)).toBe('');
  });

  it('valida datas ISO', () => {
    expect(isValidISODate('2026-12-31')).toBe(true);
    expect(isValidISODate('2026-13-01')).toBe(false);
    expect(isValidISODate('abc')).toBe(false);
  });

  it('aplica máscara enquanto o usuário digita', () => {
    expect(maskDateBR('3')).toBe('3');
    expect(maskDateBR('3112')).toBe('31/12');
    expect(maskDateBR('31122026')).toBe('31/12/2026');
    expect(maskDateBR('31/12/2026999')).toBe('31/12/2026');
    expect(maskDateBR('ab12')).toBe('12');
  });

  it('soma dias atravessando meses e anos', () => {
    expect(addDaysISO(new Date(2026, 11, 30), 3)).toBe('2027-01-02');
    expect(toISODate(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});
