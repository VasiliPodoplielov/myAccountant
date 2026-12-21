import { calcYearFromDocuments, TAX_CONFIG, type IncomeDocument, type PeriodRecord } from '@jdg/core';
import { TelegramError, type Notifier } from '@jdg/notify';
import { describe, expect, it } from 'vitest';
import { formatZloty } from './message';
import {
  alertOnFailure,
  noRatesKey,
  reminderKey,
  RETRY_DELAYS_MS,
  sendReminders,
  type ReminderStore,
  type YearData,
} from './remind';

const invoice: IncomeDocument & { id: string } = {
  id: 'inv1',
  kind: 'income',
  number: 'FV 1/2026',
  issueDate: '2026-10-15',
  contractor: { name: 'Klient sp. z o.o.', nip: '5250000000', country: 'PL' },
  currency: 'PLN',
  lines: [{ net: 20_000_000, vatRate: '23' }],
  source: 'manual',
};

const noFx = { EUR: {}, USD: {} };
const settings = {
  chorobowe: false,
  prevDecemberIncome: 1_500_000,
  prevDecemberContributions: { social: 151_898, fp: 12_749, health: 50_000 },
};
const october = calcYearFromDocuments([invoice], settings, TAX_CONFIG[2026]!, { fx: noFx })[9]!;

const noSleep = async () => {};

interface Overrides {
  sent?: string[];
  periods?: Record<string, PeriodRecord>;
  failMark?: boolean;
  data?: Partial<YearData>;
}

function fakeStore(over: Overrides = {}) {
  const marked: string[] = [];
  const loaded: number[] = [];
  const store: ReminderStore = {
    async loadYear(year): Promise<YearData> {
      loaded.push(year);
      return { docs: [invoice], settings, fx: noFx, ...over.data };
    },
    periods: async () => over.periods ?? {},
    sentKeys: async () => new Set(over.sent ?? []),
    async markSent(key) {
      if (over.failMark) throw new Error('Firestore недоступний');
      marked.push(key);
    },
  };
  return { store, marked, loaded };
}

function fakeNotifier(fail: (text: string) => boolean = () => false) {
  const sent: string[] = [];
  const notifier: Notifier = {
    async send(text) {
      if (fail(text)) throw new Error('Telegram: HTTP 500');
      sent.push(text);
    },
  };
  return { notifier, sent };
}

describe('sendReminders', () => {
  it('за 3 дні до 20-го надсилає суми з розрахунку року й позначає надісланим', async () => {
    const { store, marked } = fakeStore();
    const { notifier, sent } = fakeNotifier();
    const report = await sendReminders({ store, notifier, today: '2026-11-17' });

    expect(report).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(marked).toEqual([reminderKey('2026-11-20', 3)]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('20.11.2026');
    expect(sent[0]).toContain(formatZloty(october.zusTotal));
    expect(sent[0]).toContain(formatZloty(october.pitAdvance));
    expect(sent[0]).toContain('Попередньо');
  });

  it('VAT приходить окремим повідомленням на 25-те', async () => {
    const { store } = fakeStore();
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2026-11-25' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('сьогодні');
    expect(sent[0]).toContain(formatZloty(october.vatDue));
  });

  it('закритий місяць — без попередження про попередні суми', async () => {
    const { store } = fakeStore({ periods: { '2026-10': { status: 'closed', confirmations: {} } } });
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2026-11-20' });
    expect(sent[0]).not.toContain('Попередньо');
  });

  it('уже надіслане нагадування вдруге не надсилається', async () => {
    const { store, marked } = fakeStore({ sent: [reminderKey('2026-11-20', 3)] });
    const { notifier, sent } = fakeNotifier();
    const report = await sendReminders({ store, notifier, today: '2026-11-17' });
    expect(report).toEqual({ sent: 0, skipped: 1, failed: 0 });
    expect(sent).toEqual([]);
    expect(marked).toEqual([]);
  });

  it('«за 3 дні» не блокує нагадування «в сам день»', async () => {
    const { store } = fakeStore({ sent: [reminderKey('2026-11-20', 3)] });
    const { notifier, sent } = fakeNotifier();
    expect(await sendReminders({ store, notifier, today: '2026-11-20' })).toMatchObject({ sent: 1 });
    expect(sent).toHaveLength(1);
  });

  it('пропущений запуск «за 3 дні» надолужується наступного дня, і лише раз', async () => {
    const { store, marked } = fakeStore();
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2026-11-18' });
    expect(sent[0]).toContain('через 2 дн.');
    expect(marked).toEqual([reminderKey('2026-11-20', 3)]);

    const next = fakeStore({ sent: marked });
    expect(await sendReminders({ store: next.store, notifier, today: '2026-11-19' })).toMatchObject({
      sent: 0,
      skipped: 1,
    });
  });

  it('тимчасовий збій Telegram: повторює з паузами в тому самому запуску', async () => {
    const { store, marked } = fakeStore();
    let attempts = 0;
    const { notifier, sent } = fakeNotifier(() => ++attempts < 3);
    const slept: number[] = [];
    const report = await sendReminders({
      store,
      notifier,
      today: '2026-11-20',
      sleep: async (ms) => {
        slept.push(ms);
      },
    });
    expect(report).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(slept).toEqual(RETRY_DELAYS_MS);
    expect(sent).toHaveLength(1);
    expect(marked).toHaveLength(1);
  });

  it('постійна помилка Telegram (токен, chat id) не повторюється', async () => {
    const { store } = fakeStore();
    let attempts = 0;
    const notifier: Notifier = {
      async send() {
        attempts++;
        throw new TelegramError('Telegram: HTTP 401: Unauthorized', false);
      },
    };
    const slept: number[] = [];
    const sleep = async (ms: number) => {
      slept.push(ms);
    };
    expect(await sendReminders({ store, notifier, today: '2026-11-20', sleep })).toMatchObject({ failed: 1 });
    expect(attempts).toBe(1);
    expect(slept).toEqual([]);
  });

  it('документ без курсу валюти — попередження про неповні суми', async () => {
    const eur: IncomeDocument & { id: string } = { ...invoice, id: 'eur', currency: 'EUR' };
    const { store } = fakeStore({ data: { docs: [invoice, eur] } });
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2026-11-20' });
    expect(sent[0]).toContain('без курсу валюти — 1');
  });

  it('налаштування року не заповнені — попередження', async () => {
    const { store } = fakeStore({ data: { settings: null } });
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2026-11-20' });
    expect(sent[0]).toContain('Налаштування 2026 року не заповнені');
  });

  it('немає ставок на поточний рік — повідомляє власника раз на місяць', async () => {
    // ставок на 2028 немає (TAX_CONFIG закінчується 2027 роком)
    const first = fakeStore();
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store: first.store, notifier, today: '2028-02-17' });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Немає ставок податків на 2028 рік');
    expect(first.marked).toEqual([noRatesKey('2028-02-17')]);

    const sameMonth = fakeStore({ sent: first.marked });
    await sendReminders({ store: sameMonth.store, notifier, today: '2028-02-18' });
    expect(sent).toHaveLength(1);

    const nextMonth = fakeStore({ sent: first.marked });
    await sendReminders({ store: nextMonth.store, notifier, today: '2028-03-01' });
    expect(sent).toHaveLength(2);
  });

  it('у січні без нових ставок усе одно нагадує про грудень', async () => {
    const december = { ...invoice, issueDate: '2027-12-15' };
    const { store } = fakeStore({ data: { docs: [december] } });
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2028-01-20' });
    expect(sent).toHaveLength(2);
    expect(sent[0]).toContain('Немає ставок податків на 2028 рік');
    expect(sent[1]).toContain('(12)');
  });

  it('20.01.2027: нагадує про грудень 2026 і рахує обидва роки', async () => {
    const december = { ...invoice, issueDate: '2026-12-15' };
    const { store, loaded, marked } = fakeStore({ data: { docs: [december] } });
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2027-01-20' });
    expect(loaded).toEqual([2026, 2027]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain('Немає ставок');
    expect(sent[0]).toContain('(12)');
    expect(marked).toEqual([reminderKey('2027-01-20', 0)]);
  });

  it('19.02.2027: за 3 дні до 22.02 (20.02 — субота) — składki за січень 2027 за новими ставками', async () => {
    const { store, marked } = fakeStore({ data: { docs: [], settings: null } });
    const { notifier, sent } = fakeNotifier();
    await sendReminders({ store, notifier, today: '2027-02-19' });
    expect(marked).toEqual([reminderKey('2027-02-22', 3)]);
    expect(sent[0]).toContain(formatZloty(190_466));
    expect(sent[0]).toContain(formatZloty(43_254));
  });

  it('у день без термінів нічого не робить', async () => {
    const { store, marked } = fakeStore();
    const { notifier, sent } = fakeNotifier();
    expect(await sendReminders({ store, notifier, today: '2026-11-10' })).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(sent).toEqual([]);
    expect(marked).toEqual([]);
  });

  it('збій Telegram: рахується, не позначається надісланим (завтра повторить), далі продовжує', async () => {
    const { store, marked } = fakeStore();
    const { notifier } = fakeNotifier(() => true);
    const logs: string[] = [];
    const log = (m: string) => logs.push(m);
    const report = await sendReminders({ store, notifier, today: '2026-11-17', log, sleep: noSleep });
    expect(report).toEqual({ sent: 0, skipped: 0, failed: 1 });
    expect(marked).toEqual([]);
    expect(logs).toContain('Нагадування 2026-11-20:3: Telegram: HTTP 500');
  });

  it('збій запису позначки не скасовує надісланого', async () => {
    const { store } = fakeStore({ failMark: true });
    const { notifier, sent } = fakeNotifier();
    const logs: string[] = [];
    const report = await sendReminders({ store, notifier, today: '2026-11-17', log: (m) => logs.push(m) });
    expect(report).toEqual({ sent: 1, skipped: 0, failed: 0 });
    expect(sent).toHaveLength(1);
    expect(logs.some((m) => m.startsWith('Позначка 2026-11-20:3'))).toBe(true);
  });

  it('читає поточний і попередній роки, пропускаючи рік без ставок', async () => {
    const { store, loaded } = fakeStore();
    const { notifier } = fakeNotifier();
    const logs: string[] = [];
    await sendReminders({ store, notifier, today: '2026-11-17', log: (m) => logs.push(m) });
    // TAX_CONFIG є лише на 2026: 2025 пропущено з приміткою в логу
    expect(loaded).toEqual([2026]);
    expect(logs).toContain('Немає ставок на 2025 рік: нагадування за нього пропущено');
  });
});

describe('alertOnFailure', () => {
  it('про збій запуску пише в Telegram і кидає помилку далі', async () => {
    const { notifier, sent } = fakeNotifier();
    const work = async () => {
      throw new RangeError('Firestore недоступний');
    };
    await expect(alertOnFailure(notifier, '2026-11-17', () => {}, work)).rejects.toThrow('Firestore недоступний');
    expect(sent).toEqual(['⚠️ Нагадування про терміни не спрацювали (2026-11-17)\nRangeError: Firestore недоступний']);
  });

  it('збій самого Telegram не підміняє початкову помилку', async () => {
    const { notifier } = fakeNotifier(() => true);
    const work = async () => {
      throw new Error('boom');
    };
    await expect(alertOnFailure(notifier, '2026-11-17', () => {}, work)).rejects.toThrow('boom');
  });

  it('успішний запуск мовчить і повертає результат', async () => {
    const { notifier, sent } = fakeNotifier();
    await expect(
      alertOnFailure(
        notifier,
        '2026-11-17',
        () => {},
        async () => 7,
      ),
    ).resolves.toBe(7);
    expect(sent).toEqual([]);
  });
});
