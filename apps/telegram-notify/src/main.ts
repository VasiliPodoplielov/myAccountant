/**
 * Точка входу (systemd: deploy/telegram-notify.service, раз на добу через telegram-notify.timer).
 *
 *   node dist/main.mjs            нагадування про найближчі терміни сплати
 *   node dist/main.mjs test       тестове повідомлення в Telegram (перевірка бота й chat id)
 *
 * Логи йдуть у stdout/stderr, тобто в journald. Код виходу 1, якщо нагадування не вдалося надіслати.
 */

import { readFileSync } from 'node:fs';
import { createTelegram } from '@jdg/notify';
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { checkSecretFile, ConfigError, loadConfig } from './config';
import { warsawToday } from './date';
import { firestoreStore } from './firestore';
import { alertOnFailure, sendReminders } from './remind';

const log = (m: string) => console.log(m);

function config() {
  return loadConfig(process.env, (path) => {
    checkSecretFile(path);
    return readFileSync(path, 'utf8');
  });
}

async function remind(): Promise<number> {
  const { ownerUid, telegram } = config();
  const notifier = createTelegram(telegram);
  const today = warsawToday();
  const report = await alertOnFailure(notifier, today, log, async () => {
    const credentials = process.env.GOOGLE_APPLICATION_CREDENTIALS;
    if (!credentials) throw new ConfigError('Не задано GOOGLE_APPLICATION_CREDENTIALS (ключ service account Firebase)');
    checkSecretFile(credentials);

    const db = getFirestore(initializeApp({ credential: applicationDefault() }));
    db.settings({ ignoreUndefinedProperties: true });
    return sendReminders({ store: firestoreStore(db, ownerUid), notifier, today, log });
  });
  log(`Нагадування на ${today}: надіслано ${report.sent}, вже було ${report.skipped}, помилок ${report.failed}`);
  return report.failed ? 1 : 0;
}

async function test(): Promise<number> {
  const { telegram } = config();
  await createTelegram(telegram).send('✅ JDG Ledger: тестове повідомлення. Сповіщення працюють.');
  log('Тестове повідомлення надіслано');
  return 0;
}

async function main(argv: string[]): Promise<number> {
  const [command = 'remind'] = argv;
  switch (command) {
    case 'remind':
      return remind();
    case 'test':
      return test();
    default:
      throw new ConfigError(`Невідома команда «${command}»: remind, test`);
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
    process.exitCode = 1;
  },
);
