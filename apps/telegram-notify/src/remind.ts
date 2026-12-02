/**
 * Один запуск: розрахунок року з Firestore → які терміни настають (за 3 дні чи в сам день) → повідомлення в
 * Telegram. Уже надіслане нагадування (той самий термін і той самий поріг) вдруге не надсилається; пропущене
 * «за 3 дні» надолужується наступними днями. Про збій самого запуску й брак ставок теж пишеться в Telegram.
 */

import {
  calcYearFromDocuments,
  dueReminders,
  EMPTY_SETTINGS,
  TAX_CONFIG,
  type LedgerDocument,
  type MonthResult,
  type PeriodRecord,
  type YearSettings,
} from '@jdg/core';
import { isRetryable, trySend, type Notifier } from '@jdg/notify';
import { reminderText } from './message';

export interface YearData {
  docs: (LedgerDocument & { id: string })[];
  /** null — налаштування року ще не заповнені: рахується як у застосунку, з порожніми даними за грудень */
  settings: YearSettings | null;
  fx: { EUR: Record<string, number>; USD: Record<string, number> };
}

export interface ReminderStore {
  loadYear(year: number): Promise<YearData>;
  periods(): Promise<Record<string, PeriodRecord>>;
  /** Ключі нагадувань, які вже надіслано */
  sentKeys(): Promise<Set<string>>;
  markSent(key: string, at: string, today: string): Promise<void>;
}

export interface RemindDeps {
  store: ReminderStore;
  notifier: Notifier;
  /** 'YYYY-MM-DD' за часом Польщі */
  today: string;
  log?: (message: string) => void;
  /** Пауза між повторами відправки; у тестах — підставна */
  sleep?: (ms: number) => Promise<void>;
}

/** Паузи перед повторними спробами: у день терміну наступного запуску таймера вже не буде */
export const RETRY_DELAYS_MS: readonly number[] = [60_000, 300_000];

export interface RemindReport {
  sent: number;
  skipped: number;
  failed: number;
}

export const reminderKey = (due: string, stage: number) => `${due}:${stage}`;

/** Ключ попередження про брак ставок: раз на календарний місяць, поки їх не додано */
export const noRatesKey = (today: string) => `${today.slice(0, 7)}-01:no-rates`;

const noRatesText = (year: number) =>
  `⚠️ Немає ставок податків на ${year} рік: суми за його місяці порахувати не можу, нагадувань про них не буде.\n` +
  'Додайте ставки в TAX_CONFIG (packages/core) і зберіть сервіс знову.';

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Надсилає з повторами тимчасових збоїв; постійну помилку (токен, chat id) чи останню невдалу спробу кидає далі */
async function sendWithRetry(text: string, deps: RemindDeps, log: (message: string) => void): Promise<void> {
  const sleep = deps.sleep ?? realSleep;
  for (let attempt = 0; ; attempt++) {
    try {
      return await deps.notifier.send(text);
    } catch (e) {
      const delay = RETRY_DELAYS_MS[attempt];
      if (delay === undefined || !isRetryable(e)) throw e;
      log(`${(e as Error).message}: повтор через ${delay / 1000} с`);
      await sleep(delay);
    }
  }
}

/**
 * Виконує запуск, а про його збій (Firestore, права, розрахунок) пише в Telegram: інакше нагадування зникли б
 * мовчки. Помилку кидає далі, щоб запуск лишився невдалим.
 */
export async function alertOnFailure<T>(
  notifier: Notifier,
  today: string,
  log: (message: string) => void,
  work: () => Promise<T>,
): Promise<T> {
  try {
    return await work();
  } catch (e) {
    const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    await trySend(notifier, `⚠️ Нагадування про терміни не спрацювали (${today})\n${message}`, log);
    throw e;
  }
}

export async function sendReminders(deps: RemindDeps): Promise<RemindReport> {
  const log = deps.log ?? (() => {});
  const year = Number(deps.today.slice(0, 4));
  // платежі за грудень попереднього року мають термін у січні
  const results: Record<number, MonthResult[]> = {};
  const withoutSettings = new Set<number>();
  const messages: { key: string; text: string }[] = [];
  for (const y of [year - 1, year]) {
    const cfg = TAX_CONFIG[y];
    if (!cfg) {
      log(`Немає ставок на ${y} рік: нагадування за нього пропущено`);
      // від минулого року залежать лише січневі терміни, а без поточного не буде всіх наступних нагадувань
      if (y === year) messages.push({ key: noRatesKey(deps.today), text: noRatesText(y) });
      continue;
    }
    const data = await deps.store.loadYear(y);
    if (!data.settings) withoutSettings.add(y);
    results[y] = calcYearFromDocuments(data.docs, data.settings ?? EMPTY_SETTINGS, cfg, { fx: data.fx });
  }

  for (const r of dueReminders(results, await deps.store.periods(), deps.today)) {
    const text = reminderText(r, { settingsMissing: withoutSettings.has(r.year) });
    messages.push({ key: reminderKey(r.due, r.stage), text });
  }

  const sent = await deps.store.sentKeys();
  const report: RemindReport = { sent: 0, skipped: 0, failed: 0 };
  for (const { key, text } of messages) {
    if (sent.has(key)) {
      report.skipped++;
      continue;
    }
    try {
      await sendWithRetry(text, deps, log);
    } catch (e) {
      report.failed++;
      log(`Нагадування ${key}: ${(e as Error).message}`);
      continue;
    }
    report.sent++;
    log(`Нагадування ${key} надіслано`);
    // збій запису позначки не скасовує надісланого: найгірше, те саме нагадування прийде ще раз
    await deps.store.markSent(key, new Date().toISOString(), deps.today).catch((e: unknown) => {
      log(`Позначка ${key}: ${(e as Error).message}`);
    });
  }
  return report;
}
