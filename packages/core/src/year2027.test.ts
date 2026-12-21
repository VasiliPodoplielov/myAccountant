import { describe, expect, it } from 'vitest';
import { decemberCarryOver } from './carryOver';
import { shiftedDueDates } from './deadlines';
import { yearDeadlines } from './payments';
import { dueReminders } from './reminders';
import { TAX_CONFIG, calcYear, calcYearFromSums, zusForMonth, type YearInput, type YearSettings } from './tax';

const cfg2026 = TAX_CONFIG[2026]!;
const cfg2027 = TAX_CONFIG[2027]!;

const settings: YearSettings = { chorobowe: false, prevDecemberIncome: null, prevDecemberContributions: null };

describe('TAX_CONFIG[2027]', () => {
  it('база duży ZUS — 60% від 10 033 zł = 6 019,80 zł', () => {
    expect(cfg2027.zusBase).toBe(Math.round(1_003_300 * 0.6));
  });

  it('duży ZUS без chorobowego = 1 904,66 zł (społeczne 1 757,17 + FP 147,49)', () => {
    expect(zusForMonth(cfg2027, false)).toEqual({ social: 175_717, fp: 14_749, total: 190_466 });
  });

  it('duży ZUS з chorobowym = 2 052,15 zł', () => {
    expect(zusForMonth(cfg2027, true).total).toBe(205_215);
  });

  it('мінімальна zdrowotna: січень 432,54 (рік składkowy 2026/27), лютий–грудень 445,50 (9% від 4 950)', () => {
    expect(cfg2027.healthMinJanuary).toBe(cfg2026.healthMin);
    expect(cfg2027.healthMin).toBe(Math.round(495_000 * 0.09));
    const r = calcYear({ incomes: [], costs: [], settings }, cfg2027);
    expect(r[0]!.health).toBe(43_254);
    expect(r[1]!.health).toBe(44_550);
    expect(r[11]!.health).toBe(44_550);
  });

  it('ліміт zdrowotnej у kosztach — 15 100 zł', () => {
    // дохід 100 000 zł щомісяця: zdrowotna ≈ 4 900 zł на місяць, за рік більше ліміту — відлік зупиняється на 15 100 zł
    const months = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      income: 10_000_000,
      vatOutput: 0,
      vatInput: 0,
      reverseChargeVat: 0,
      pitCosts: 0,
      cashCosts: 0,
      missingFxRates: 0,
    }));
    const r = calcYearFromSums(months, settings, cfg2027);
    expect(r[11]!.cumulativeHealthDeducted).toBe(1_510_000);
  });
});

describe('decemberCarryOver', () => {
  const year2026 = (over: Partial<YearInput> = {}) =>
    calcYear({ incomes: [], costs: [], settings: { ...settings, contributionHolidayMonth: 2 }, ...over }, cfg2026);

  it('дохід, składki і надвишка VAT за грудень', () => {
    const results = year2026({
      incomes: [{ month: 12, net: 2_000_000 }],
      costs: [{ month: 12, currency: 'PLN', amount: 10_000_000, vatRate: 0.23, category: 'office' }],
    });
    const dec = results[11]!;
    expect(decemberCarryOver(results)).toEqual({
      prevDecemberIncome: dec.healthIncome,
      prevDecemberContributions: { social: 164_982, fp: 13_847, health: dec.health },
      openingVatCarry: dec.vatCarryOut,
    });
    expect(dec.vatCarryOut).toBe(2_300_000 - 460_000);
  });

  it('збитковий грудень дає дохід 0, і zdrowotna за січень — мінімум', () => {
    const carry = decemberCarryOver(year2026())!;
    expect(carry.prevDecemberIncome).toBe(0);
    const jan = calcYear({ incomes: [], costs: [], settings: { ...settings, ...carry } }, cfg2027)[0]!;
    expect(jan.health).toBe(43_254);
  });

  it('wakacje składkowe у грудні: społeczne і FP за грудень не переносяться', () => {
    const results = calcYear(
      { incomes: [], costs: [], settings: { ...settings, contributionHolidayMonth: 12 } },
      cfg2026,
    );
    expect(decemberCarryOver(results)!.prevDecemberContributions).toMatchObject({ social: 0, fp: 0 });
  });

  it('перенесене відлічується в січні 2027, а надвишка VAT зменшує січневий VAT', () => {
    const results = year2026({
      incomes: [{ month: 12, net: 2_000_000 }],
      costs: [{ month: 12, currency: 'PLN', amount: 4_000_000, vatRate: 0.23, category: 'office' }],
    });
    const carry = decemberCarryOver(results)!;
    const jan = calcYear(
      { incomes: [{ month: 1, net: 2_000_000 }], costs: [], settings: { ...settings, ...carry } },
      cfg2027,
    )[0]!;
    expect(jan.zusSocialPaid).toBe(164_982);
    expect(jan.fpPaid).toBe(13_847);
    expect(jan.healthPaid).toBe(carry.prevDecemberContributions.health);
    expect(jan.vatCarryIn).toBe(carry.openingVatCarry);
    expect(jan.vatDue).toBe(460_000 - carry.openingVatCarry);
    // zdrowotna за січень 2027 — 4,9% від доходу за грудень 2026
    expect(jan.health).toBe(Math.max(Math.round(carry.prevDecemberIncome * 0.049), 43_254));
  });

  it('без грудня в розрахунку — null', () => {
    expect(decemberCarryOver([])).toBeNull();
  });
});

describe('терміни перших місяців 2027', () => {
  it.each([
    // [місяць, ZUS/zdrowotna/PIT, VAT]
    [12, 2026, '2027-01-20', '2027-01-25'],
    [1, 2027, '2027-02-22', '2027-02-25'],
    [2, 2027, '2027-03-22', '2027-03-25'],
    [3, 2027, '2027-04-20', '2027-04-26'],
    [4, 2027, '2027-05-20', '2027-05-25'],
  ])('за %i/%i: до %s і %s', (month, year, zus, vat) => {
    const d = shiftedDueDates(year, month);
    expect([d.zus.due, d.health.due, d.pit.due]).toEqual([zus, zus, zus]);
    expect(d.vat.due).toBe(vat);
  });

  it('20.02.2027 — субота, термін 22.02', () => {
    expect(shiftedDueDates(2027, 1).zus).toEqual({ nominal: '2027-02-20', due: '2027-02-22', reason: 'sobota' });
  });

  it('календар 2027: перший термін — 22.02 з сумами за січень', () => {
    const results = calcYear({ incomes: [], costs: [], settings }, cfg2027);
    const [first] = yearDeadlines(2027, results, '2027-01-01');
    expect(first).toMatchObject({ due: '2027-02-22', shiftedFrom: '2027-02-20', total: 190_466 + 43_254 });
  });
});

describe('нагадування на стику 2026 і 2027', () => {
  const r2026 = calcYear({ incomes: [], costs: [], settings }, cfg2026);
  const r2027 = calcYear({ incomes: [], costs: [], settings }, cfg2027);

  it('17.01.2027 — składki за грудень 2026 із розрахунку 2026', () => {
    const [r] = dueReminders({ 2026: r2026, 2027: r2027 }, {}, '2027-01-17');
    expect(r).toMatchObject({ due: '2027-01-20', year: 2026, total: 178_829 + 43_254 });
  });

  it('19.02.2027 — за 3 дні до 22.02, суми за січень 2027 за новими ставками', () => {
    const [r] = dueReminders({ 2026: r2026, 2027: r2027 }, {}, '2027-02-19');
    expect(r).toMatchObject({ due: '2027-02-22', daysLeft: 3, year: 2027, shiftedFrom: '2027-02-20' });
    expect(r!.payments.map((p) => [p.key, p.amount])).toEqual([
      ['zus', 190_466],
      ['health', 43_254],
    ]);
  });
});
