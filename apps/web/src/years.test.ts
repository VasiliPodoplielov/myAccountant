import { describe, expect, it } from 'vitest';
import { defaultYear, TAX_YEARS } from './years';

describe('defaultYear', () => {
  it('у грудні 2026 лишається 2026, хоча ставки 2027 уже є', () => {
    expect(TAX_YEARS).toContain('2027');
    expect(defaultYear(new Date(2026, 11, 21))).toBe('2026');
  });

  it('з січня 2027 — 2027', () => {
    expect(defaultYear(new Date(2027, 0, 2))).toBe('2027');
  });

  it('рік без ставок — останній рік зі ставками', () => {
    expect(defaultYear(new Date(2030, 5, 1))).toBe(TAX_YEARS.at(-1));
    expect(defaultYear(new Date(2020, 5, 1))).toBe(TAX_YEARS.at(-1));
  });
});
