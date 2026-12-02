/**
 * Налаштування зі змінних середовища (на сервері — EnvironmentFile у systemd, див. deploy/).
 * Секрети (токен бота, ключ service account Firebase) лежать у файлах з правами 600; у змінних — лише шляхи.
 */

import { statSync } from 'node:fs';
import { loadTelegramConfig, type TelegramConfig } from '@jdg/notify';

export interface Config {
  /** uid власника у Firebase Auth: дані читаються з users/{uid} */
  ownerUid: string;
  telegram: TelegramConfig;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** Файл із секретом не має бути доступний групі й іншим (на Windows права не перевіряються) */
export function checkSecretFile(path: string, platform: NodeJS.Platform = process.platform): void {
  let mode: number;
  try {
    mode = statSync(path).mode;
  } catch {
    throw new ConfigError(`Немає файла ${path}`);
  }
  if (platform !== 'win32' && (mode & 0o077) !== 0) {
    throw new ConfigError(`${path}: права ${(mode & 0o777).toString(8)}, потрібно 600 (chmod 600 ${path})`);
  }
}

/** `readSecret` читає файл із секретом, перевіривши права; у тестах — підставний */
export function loadConfig(env: NodeJS.ProcessEnv, readSecret: (path: string) => string): Config {
  const ownerUid = env.OWNER_UID?.trim();
  if (!ownerUid) throw new ConfigError('Не задано OWNER_UID');
  // тут Telegram — єдиний канал сервісу, тож без нього запуск не має сенсу
  const telegram = loadTelegramConfig(env, readSecret);
  if (!telegram) throw new ConfigError('Не задано TELEGRAM_BOT_TOKEN_FILE і TELEGRAM_CHAT_ID');
  return { ownerUid, telegram };
}
