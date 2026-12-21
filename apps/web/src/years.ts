import { TAX_CONFIG } from '@jdg/core';

/** Роки, для яких є ставки, рядками (для Select) */
export const TAX_YEARS: readonly string[] = Object.keys(TAX_CONFIG);

/**
 * Рік, який сторінка показує типово: поточний календарний, якщо для нього є ставки, інакше останній зі ставками.
 * Ставки наступного року з'являються ще в грудні, але облік грудня йде в поточному році.
 */
export function defaultYear(today: Date = new Date()): string {
  const current = String(today.getFullYear());
  return TAX_YEARS.includes(current) ? current : TAX_YEARS.at(-1)!;
}
