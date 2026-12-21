/**
 * Перенесення з грудня попереднього року в налаштування наступного (ROADMAP, «Стик 2026 і 2027»).
 * Чиста функція: з розрахунку року Y дає ті поля налаштувань Y+1, що залежать від грудня Y.
 */

import type { MonthResult } from './tax';

export interface DecemberCarryOver {
  /** Дохід за грудень для zdrowotnej за січень (healthIncome грудня); 0 → у січні мінімум */
  prevDecemberIncome: number;
  /** Składki за грудень, сплачені в січні наступного року і відлічувані там */
  prevDecemberContributions: { social: number; fp: number; health: number };
  /** Надвишка VAT з грудня (P_62 грудневої декларації → P_39 січневої) */
  openingVatCarry: number;
}

/** Перенесення з розрахунку року; null — у розрахунку немає грудня */
export function decemberCarryOver(results: readonly MonthResult[]): DecemberCarryOver | null {
  const december = results.find((r) => r.month === 12);
  if (!december) return null;
  return {
    prevDecemberIncome: december.healthIncome,
    // у місяці wakacji składkowych społeczne і FP дорівнюють 0: у січні за грудень нічого не відлічується
    prevDecemberContributions: { social: december.zusSocial, fp: december.fp, health: december.health },
    openingVatCarry: december.vatCarryOut,
  };
}
