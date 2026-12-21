/**
 * Нагадування про терміни сплати (етап 9.1). Чиста логіка: який платіж нагадувати сьогодні.
 * Терміни й суми — ті самі, що на екранах «Місяць» і «Календар» (`yearDeadlines`).
 */

import { isClosed, type PeriodRecord } from './closing';
import { yearDeadlines, type Payment } from './payments';
import type { MonthResult } from './tax';

/** За скільки днів до терміну нагадувати: за 3 дні і в сам день */
export const REMINDER_DAYS_BEFORE: readonly number[] = [3, 0];

export interface ReminderPayment extends Payment {
  /** Місяць, за який платиться (для грудня термін у січні наступного року) */
  month: number;
  /** Місяць за цей платіж ще не закрито: суму може змінити нове чи виправлене введення */
  provisional: boolean;
}

export interface Reminder {
  /** Фактичний термін, 'YYYY-MM-DD' */
  due: string;
  /** Скільки днів лишилося від `today` (0 — термін сьогодні) */
  daysLeft: number;
  /** Поріг із `daysBefore`, під який підпадає термін: за ним те саме нагадування не надсилається вдруге */
  stage: number;
  /** Рік розрахунку, з якого взято суми (для січневих термінів — попередній) */
  year: number;
  /**
   * Документи без курсу валюти, не враховані в розрахунку з січня по місяць платежу: PIT рахується наростаючим
   * підсумком, а надвишка VAT переноситься, тож пропуск у ранньому місяці змінює й пізніші суми
   */
  missingFxRates: number;
  /** Дата за правилом, якщо термін перенесено; null — не переносився */
  shiftedFrom: string | null;
  /** Причина перенесення: «sobota», «niedziela» чи назва свята */
  reason: string | null;
  /** Лише ненульові платежі */
  payments: ReminderPayment[];
  total: number;
}

const DAY_MS = 86_400_000;

function daysBetween(from: string, to: string): number {
  const ms = (iso: string) => {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((ms(to) - ms(from)) / DAY_MS);
}

/** Поріг, який уже настав: найменший, не менший за `daysLeft`; null — ще рано або термін минув */
function stageFor(daysLeft: number, daysBefore: readonly number[]): number | null {
  if (daysLeft < 0) return null;
  const reached = daysBefore.filter((d) => d >= daysLeft);
  return reached.length ? Math.min(...reached) : null;
}

/**
 * Нагадування на `today` ('YYYY-MM-DD'). `resultsByYear` — розрахунок року; для січня потрібен і попередній рік
 * (платежі за грудень). Терміни без ненульових сум пропускаються: платити нічого.
 *
 * Поріг діє до наступного: пропущений чи невдалий запуск «за 3 дні» надолужується за 2 чи 1 день. Тож те саме
 * нагадування повертається кілька днів поспіль, і надсилач відсіює повтори за (`due`, `stage`).
 */
export function dueReminders(
  resultsByYear: Readonly<Record<number, readonly MonthResult[]>>,
  periods: Readonly<Record<string, PeriodRecord>>,
  today: string,
  daysBefore: readonly number[] = REMINDER_DAYS_BEFORE,
): Reminder[] {
  const reminders: Reminder[] = [];
  for (const [yearKey, results] of Object.entries(resultsByYear)) {
    const year = Number(yearKey);
    for (const group of yearDeadlines(year, results, today)) {
      const daysLeft = daysBetween(today, group.due);
      const stage = stageFor(daysLeft, daysBefore);
      if (stage === null) continue;
      const payments = group.payments
        .filter((p) => p.amount !== 0)
        .map((p) => ({
          ...p,
          provisional: !isClosed(periods, `${year}-${String(p.month).padStart(2, '0')}`),
        }));
      if (!payments.length) continue;
      const lastMonth = Math.max(...payments.map((p) => p.month));
      reminders.push({
        due: group.due,
        daysLeft,
        stage,
        year,
        missingFxRates: results.filter((r) => r.month <= lastMonth).reduce((s, r) => s + r.missingFxRates, 0),
        shiftedFrom: group.shiftedFrom,
        reason: group.reason,
        payments,
        total: payments.reduce((s, p) => s + p.amount, 0),
      });
    }
  }
  return reminders.sort((a, b) => a.due.localeCompare(b.due));
}
