/**
 * Сповіщення в Telegram через Bot API (етап 9.1). Токен бота — секрет: лежить у файлі з правами 600, не в
 * репозиторії й не в логах. URL Bot API містить токен (`/bot<token>/…`), тому жодна помилка цього модуля не
 * цитує URL і не містить токена.
 */

export class TelegramConfigError extends Error {
  override name = 'TelegramConfigError';
}

export class TelegramError extends Error {
  override name = 'TelegramError';

  /** Чи має сенс повтор: мережа, 429 і 5xx — так; 400, 401, 403 (токен, chat id) — ні */
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

/** Повторювати варто тимчасові збої; невідому помилку теж (вона не з Telegram) */
export function isRetryable(e: unknown): boolean {
  return e instanceof TelegramError ? e.retryable : true;
}

export interface TelegramConfig {
  token: string;
  chatId: string;
}

/**
 * Налаштування зі змінних середовища: TELEGRAM_BOT_TOKEN_FILE (шлях до файла з токеном) і TELEGRAM_CHAT_ID.
 * Нічого не задано — null (сповіщення вимкнені); задано лише одне з двох — помилка налаштування.
 * `readSecret` читає файл із секретом (і перевіряє права): його дає застосунок.
 */
export function loadTelegramConfig(
  env: NodeJS.ProcessEnv,
  readSecret: (path: string) => string,
): TelegramConfig | null {
  const tokenFile = env.TELEGRAM_BOT_TOKEN_FILE?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!tokenFile && !chatId) return null;
  if (!tokenFile) throw new TelegramConfigError('Не задано TELEGRAM_BOT_TOKEN_FILE (задано лише TELEGRAM_CHAT_ID)');
  if (!chatId) throw new TelegramConfigError('Не задано TELEGRAM_CHAT_ID (задано лише TELEGRAM_BOT_TOKEN_FILE)');
  const token = readSecret(tokenFile).trim();
  if (!/^\d+:[\w-]+$/.test(token)) throw new TelegramConfigError(`${tokenFile}: це не токен бота (<цифри>:<символи>)`);
  if (!/^-?\d+$/.test(chatId)) throw new TelegramConfigError('TELEGRAM_CHAT_ID: потрібне числове значення');
  return { token, chatId };
}

/** Ліміт Telegram на довжину повідомлення */
export const MAX_MESSAGE_LENGTH = 4096;

export function truncateMessage(text: string): string {
  return text.length <= MAX_MESSAGE_LENGTH ? text : `${text.slice(0, MAX_MESSAGE_LENGTH - 1)}…`;
}

export interface Notifier {
  send(text: string): Promise<void>;
}

export interface TelegramOptions {
  fetch?: typeof fetch;
  /** Базовий URL Bot API (у тестах — підставний) */
  apiBase?: string;
  timeoutMs?: number;
}

export function createTelegram(config: TelegramConfig, options: TelegramOptions = {}): Notifier {
  const doFetch = options.fetch ?? fetch;
  const base = options.apiBase ?? 'https://api.telegram.org';
  const redact = (text: string) => text.split(config.token).join('***');

  return {
    async send(text: string) {
      let response: Response;
      try {
        response = await doFetch(`${base}/bot${config.token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            chat_id: config.chatId,
            text: truncateMessage(text),
            disable_web_page_preview: true,
          }),
          signal: AbortSignal.timeout(options.timeoutMs ?? 15_000),
        });
      } catch (e) {
        // текст помилки fetch може містити URL, а в ньому токен: лишаємо лише назву й код причини
        const err = e as { name?: string; cause?: { code?: string } };
        const code = err.cause?.code ?? err.name ?? 'невідома помилка';
        throw new TelegramError(`Telegram: немає відповіді (${redact(String(code))})`, true);
      }
      if (response.ok) return;
      let description = '';
      try {
        const body = (await response.json()) as { description?: unknown };
        if (typeof body.description === 'string') description = `: ${body.description}`;
      } catch {
        // тіло не JSON: достатньо коду статусу
      }
      const retryable = response.status === 429 || response.status >= 500;
      throw new TelegramError(redact(`Telegram: HTTP ${response.status}${description}`), retryable);
    },
  };
}

/** Надсилає й ніколи не кидає помилку: збій сповіщення не має ламати основну роботу. Повертає false при збої. */
export async function trySend(
  notifier: Notifier | null | undefined,
  text: string,
  log: (message: string) => void,
): Promise<boolean> {
  if (!notifier) return false;
  try {
    await notifier.send(text);
    return true;
  } catch (e) {
    log((e as Error).message);
    return false;
  }
}
