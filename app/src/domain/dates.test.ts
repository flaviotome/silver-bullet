import { describe, expect, it } from 'vitest';
import { addDays, dayOf, isoWeek, loadRange, longDate, monthRange, parseDay, timeOf, weekStart, ymd } from './dates';

describe('datas locais', () => {
  it('ymd e parseDay são inversos e ignoram o fuso', () => {
    expect(ymd(parseDay('2026-12-03'))).toBe('2026-12-03');
    expect(ymd(parseDay('2026-12-03T23:30:00-03:00'))).toBe('2026-12-03');
  });

  it('addDays atravessa mês, ano e fevereiro bissexto', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('isoWeek segue a ISO 8601', () => {
    expect(isoWeek('2026-12-03')).toBe(49);
    expect(isoWeek('2027-01-01')).toBe(53);
    expect(isoWeek('2026-01-01')).toBe(1);
  });

  it('weekStart volta ao domingo', () => {
    expect(weekStart('2026-12-03')).toBe('2026-11-29');
    expect(weekStart('2026-11-29')).toBe('2026-11-29');
  });

  it('monthRange e loadRange cobrem o mês e a semana selecionada', () => {
    expect(monthRange('2026-12-15')).toEqual(['2026-12-01', '2026-12-31']);
    expect(loadRange('2026-12-01')).toEqual(['2026-11-29', '2026-12-31']);
    expect(loadRange('2026-12-31')).toEqual(['2026-12-01', '2027-01-02']);
  });

  it('dayOf, timeOf e longDate', () => {
    expect(dayOf('2026-12-04T14:00:00-03:00')).toBe('2026-12-04');
    expect(timeOf('2026-12-04T14:00:00-03:00')).toBe('14:00');
    expect(timeOf('2026-12-04')).toBe('');
    expect(longDate('2026-12-03')).toBe('Quinta, 3 de dezembro');
  });
});
