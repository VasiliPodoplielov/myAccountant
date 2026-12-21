import { describe, expect, it } from 'vitest';
import type { PeriodRecord } from './closing';
import { dueReminders } from './reminders';
import type { MonthResult } from './tax';

/** Місяць із заданими сумами до сплати; решта полів розрахунку для нагадувань не потрібна */
function month(m: number, pay: Partial<Pick<MonthResult, 'zusTotal' | 'health' | 'pitAdvance' | 'vatDue'>>) {
  return { month: m, zusTotal: 0, health: 0, pitAdvance: 0, vatDue: 0, missingFxRates: 0, ...pay } as MonthResult;
}

const closed = (): PeriodRecord => ({ status: 'closed', confirmations: {} });

// За жовтень 2026: терміни 20.11 (п'ятниця) і 25.11 (середа)
const OCT = month(10, { zusTotal: 142_200, health: 43_100, pitAdvance: 120_000, vatDue: 55_000 });

describe('dueReminders', () => {
  it('за 3 дні до 20-го: ZUS, zdrowotna і PIT разом із сумою', () => {
    const [r, ...rest] = dueReminders({ 2026: [OCT] }, {}, '2026-11-17');
    expect(rest).toEqual([]);
    expect(r).toMatchObject({ due: '2026-11-20', daysLeft: 3, shiftedFrom: null, reason: null, total: 305_300 });
    expect(r!.payments.map((p) => p.key)).toEqual(['zus', 'health', 'pit']);
  });

  it('у сам день терміну', () => {
    expect(dueReminders({ 2026: [OCT] }, {}, '2026-11-20').map((r) => [r.due, r.daysLeft])).toEqual([
      ['2026-11-20', 0],
    ]);
  });

  it('VAT — окреме нагадування на 25-те', () => {
    const [r] = dueReminders({ 2026: [OCT] }, {}, '2026-11-22');
    expect(r).toMatchObject({ due: '2026-11-25', daysLeft: 3, total: 55_000 });
  });

  it('раніше ніж за 3 дні і після термінів нічого не нагадує', () => {
    for (const day of ['2026-11-16', '2026-11-21', '2026-11-26']) {
      expect(dueReminders({ 2026: [OCT] }, {}, day)).toEqual([]);
    }
  });

  it('пропущений день «за 3 дні» надолужується з тим самим порогом', () => {
    for (const [day, daysLeft] of [
      ['2026-11-17', 3],
      ['2026-11-18', 2],
      ['2026-11-19', 1],
    ] as const) {
      expect(dueReminders({ 2026: [OCT] }, {}, day)).toMatchObject([{ due: '2026-11-20', daysLeft, stage: 3 }]);
    }
    expect(dueReminders({ 2026: [OCT] }, {}, '2026-11-20')).toMatchObject([{ daysLeft: 0, stage: 0 }]);
  });

  it('рахує документи без курсу з січня по місяць платежу', () => {
    const missing = (m: number, n: number) => ({ ...month(m, {}), missingFxRates: n });
    const results = [missing(3, 2), { ...OCT, missingFxRates: 1 }, missing(11, 5)];
    expect(dueReminders({ 2026: results }, {}, '2026-11-20')[0]).toMatchObject({ year: 2026, missingFxRates: 3 });
  });

  it('термін, перенесений з вихідного, нагадується за фактичною датою', () => {
    // 20.12.2026 — неділя → 21.12 (понеділок)
    const nov = month(11, { zusTotal: 100_000 });
    // за 3 дні від фактичного терміну, а не від 20-го
    expect(dueReminders({ 2026: [nov] }, {}, '2026-12-17')).toEqual([]);
    expect(dueReminders({ 2026: [nov] }, {}, '2026-12-18')[0]).toMatchObject({ due: '2026-12-21', daysLeft: 3 });
    const [r] = dueReminders({ 2026: [nov] }, {}, '2026-12-21');
    expect(r).toMatchObject({ due: '2026-12-21', daysLeft: 0, shiftedFrom: '2026-12-20', reason: 'niedziela' });
  });

  it('платежі за грудень — у січні наступного року, з розрахунку попереднього', () => {
    const dec = month(12, { pitAdvance: 80_000 });
    const [r] = dueReminders({ 2025: [dec], 2026: [] }, {}, '2026-01-20');
    expect(r).toMatchObject({ due: '2026-01-20', total: 80_000 });
    expect(r!.payments[0]).toMatchObject({ key: 'pit', month: 12 });
  });

  it('пропускає термін, де нічого платити', () => {
    expect(dueReminders({ 2026: [month(10, { zusTotal: 0, health: 0 })] }, {}, '2026-11-20')).toEqual([]);
  });

  it('нульовий платіж у групі не потрапляє в нагадування, але інші лишаються', () => {
    const [r] = dueReminders({ 2026: [month(10, { zusTotal: 142_200, pitAdvance: 0 })] }, {}, '2026-11-20');
    expect(r!.payments.map((p) => p.key)).toEqual(['zus']);
    expect(r!.total).toBe(142_200);
  });

  it('позначає суми за незакритий місяць як попередні', () => {
    const open = dueReminders({ 2026: [OCT] }, {}, '2026-11-20')[0]!;
    expect(open.payments.every((p) => p.provisional)).toBe(true);
    const done = dueReminders({ 2026: [OCT] }, { '2026-10': closed() }, '2026-11-20')[0]!;
    expect(done.payments.every((p) => !p.provisional)).toBe(true);
  });

  it('грудень попереднього року перевіряється за ключем того року', () => {
    const dec = month(12, { zusTotal: 1 });
    const [r] = dueReminders({ 2025: [dec] }, { '2025-12': closed() }, '2026-01-20');
    expect(r!.payments[0]!.provisional).toBe(false);
  });

  it('свої дні нагадувань', () => {
    expect(dueReminders({ 2026: [OCT] }, {}, '2026-11-19', [1])).toHaveLength(1);
    expect(dueReminders({ 2026: [OCT] }, {}, '2026-11-17', [1])).toEqual([]);
    expect(dueReminders({ 2026: [OCT] }, {}, '2026-11-20', [1])).toMatchObject([{ daysLeft: 0, stage: 1 }]);
  });

  it('без розрахунку — порожньо', () => {
    expect(dueReminders({}, {}, '2026-11-20')).toEqual([]);
  });
});
