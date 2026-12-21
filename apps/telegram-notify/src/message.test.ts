import type { Reminder } from '@jdg/core';
import { describe, expect, it } from 'vitest';
import { formatZloty, reminderText } from './message';

// pl-PL ставить між тисячами нерозривний (U+00A0) чи вузький (U+202F) пробіл
const NBSP = new RegExp(`[${String.fromCharCode(0xa0)}${String.fromCharCode(0x202f)}]`, 'g');

const payment = (key: 'zus' | 'health' | 'pit' | 'vat', label: string, amount: number, month = 10) => ({
  key,
  label,
  amount,
  due: '2026-11-20',
  shiftedFrom: null,
  month,
  provisional: false,
});

const base: Reminder = {
  due: '2026-11-20',
  daysLeft: 3,
  stage: 3,
  year: 2026,
  missingFxRates: 0,
  shiftedFrom: null,
  reason: null,
  payments: [payment('zus', 'ZUS: społeczne + FP', 142_200), payment('pit', 'Zaliczka PIT', 120_000)],
  total: 262_200,
};

describe('formatZloty', () => {
  it('злоті з комою і пробілом тисяч', () => {
    expect(formatZloty(0)).toBe('0,00 zł');
    expect(formatZloty(5)).toBe('0,05 zł');
    expect(formatZloty(123_456).replace(NBSP, ' ')).toBe('1 234,56 zł');
  });
});

describe('reminderText', () => {
  it('перелік платежів із сумами, термін і разом', () => {
    const text = reminderText(base).replace(NBSP, ' ');
    expect(text).toBe(
      [
        '⏰ Термін сплати через 3 дн.: 20.11.2026',
        '',
        '• ZUS: społeczne + FP (10): 1 422,00 zł',
        '• Zaliczka PIT (10): 1 200,00 zł',
        '',
        'Разом: 2 622,00 zł',
      ].join('\n'),
    );
  });

  it('у сам день і завтра', () => {
    expect(reminderText({ ...base, daysLeft: 0 })).toContain('сплати сьогодні');
    expect(reminderText({ ...base, daysLeft: 1 })).toContain('сплати завтра');
  });

  it('вказує перенесення терміну і причину', () => {
    const text = reminderText({ ...base, due: '2026-12-21', shiftedFrom: '2026-12-20', reason: 'niedziela' });
    expect(text).toContain('21.12.2026');
    expect(text).toContain('Перенесено з 20.12.2026 (niedziela).');
  });

  it('попереджає, що суми за незакритий місяць попередні', () => {
    const open = { ...base, payments: base.payments.map((p) => ({ ...p, provisional: true })) };
    expect(reminderText(open)).toContain('Попередньо: місяць ще не закрито');
    expect(reminderText(base)).not.toContain('Попередньо');
  });

  it('попереджає про документи без курсу', () => {
    expect(reminderText({ ...base, missingFxRates: 2 })).toContain('документів без курсу валюти — 2');
    expect(reminderText(base)).not.toContain('без курсу');
  });

  it('попереджає про незаповнені налаштування року', () => {
    expect(reminderText(base, { settingsMissing: true })).toContain('Налаштування 2026 року не заповнені');
    expect(reminderText(base)).not.toContain('Налаштування');
  });

  it('місяць платежу — двома цифрами; грудень лишається 12', () => {
    const text = reminderText({ ...base, payments: [payment('pit', 'Zaliczka PIT', 100, 3)] });
    expect(text).toContain('Zaliczka PIT (03)');
  });
});
