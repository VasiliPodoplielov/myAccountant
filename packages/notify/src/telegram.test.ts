import { describe, expect, it, vi } from 'vitest';
import {
  createTelegram,
  isRetryable,
  loadTelegramConfig,
  MAX_MESSAGE_LENGTH,
  TelegramConfigError,
  TelegramError,
  trySend,
} from './telegram';

const TOKEN = '123456:ABC-def_GHI';
const config = { token: TOKEN, chatId: '42' };

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

const asFetch = (fn: unknown) => fn as typeof fetch;

/** Помилка, з якою відхилилася відправка; без помилки тест падає */
async function rejection(promise: Promise<void>): Promise<Error> {
  try {
    await promise;
  } catch (e) {
    return e as Error;
  }
  throw new Error('очікувалася помилка');
}

describe('loadTelegramConfig', () => {
  const read = () => `${TOKEN}\n`;

  it('нічого не задано — сповіщення вимкнені', () => {
    expect(loadTelegramConfig({}, read)).toBeNull();
    expect(loadTelegramConfig({ TELEGRAM_CHAT_ID: ' ' }, read)).toBeNull();
  });

  it('читає токен із файла й обрізає пробіли', () => {
    const readSecret = vi.fn(read);
    expect(loadTelegramConfig({ TELEGRAM_BOT_TOKEN_FILE: '/etc/t', TELEGRAM_CHAT_ID: '-100123' }, readSecret)).toEqual({
      token: TOKEN,
      chatId: '-100123',
    });
    expect(readSecret).toHaveBeenCalledWith('/etc/t');
  });

  it('задано лише одне з двох — помилка', () => {
    expect(() => loadTelegramConfig({ TELEGRAM_CHAT_ID: '1' }, read)).toThrow(TelegramConfigError);
    expect(() => loadTelegramConfig({ TELEGRAM_BOT_TOKEN_FILE: '/x' }, read)).toThrow(TelegramConfigError);
  });

  it('відхиляє не токен і не числовий chat id, не цитуючи вміст файла', () => {
    const bad = () => 'super-secret-not-a-token';
    let message = '';
    try {
      loadTelegramConfig({ TELEGRAM_BOT_TOKEN_FILE: '/x', TELEGRAM_CHAT_ID: '1' }, bad);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('не токен');
    expect(message).not.toContain('super-secret');
    expect(() => loadTelegramConfig({ TELEGRAM_BOT_TOKEN_FILE: '/x', TELEGRAM_CHAT_ID: 'abc' }, read)).toThrow(
      /числове/,
    );
  });
});

describe('createTelegram', () => {
  it('надсилає текст у sendMessage без розмітки', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { ok: true }));
    await createTelegram(config, { fetch: asFetch(fetchMock) }).send('Привіт');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`https://api.telegram.org/bot${TOKEN}/sendMessage`);
    expect(JSON.parse(init.body as string)).toEqual({
      chat_id: '42',
      text: 'Привіт',
      disable_web_page_preview: true,
    });
  });

  it('обрізає задовге повідомлення до ліміту Telegram', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { ok: true }));
    await createTelegram(config, { fetch: asFetch(fetchMock) }).send('я'.repeat(5000));
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const text = JSON.parse(init.body as string).text as string;
    expect(text).toHaveLength(MAX_MESSAGE_LENGTH);
    expect(text.endsWith('…')).toBe(true);
  });

  it('помилка API: код і опис, без токена й URL', async () => {
    const fetchMock = async () => jsonResponse(401, { ok: false, description: `Unauthorized ${TOKEN}` });
    const error = await rejection(createTelegram(config, { fetch: asFetch(fetchMock) }).send('x'));
    expect(error).toBeInstanceOf(TelegramError);
    expect(error.message).toBe('Telegram: HTTP 401: Unauthorized ***');
    expect(isRetryable(error)).toBe(false);
    expect(error.message).not.toContain(TOKEN);
  });

  it('відповідь не JSON — лише код статусу', async () => {
    const fetchMock = async () => new Response('<html>', { status: 502 });
    await expect(createTelegram(config, { fetch: asFetch(fetchMock) }).send('x')).rejects.toThrow('Telegram: HTTP 502');
  });

  it('мережевий збій: текст fetch з URL і токеном не потрапляє в помилку', async () => {
    const fetchMock = async () => {
      throw Object.assign(new TypeError(`fetch failed https://api.telegram.org/bot${TOKEN}/sendMessage`), {
        cause: { code: 'ECONNRESET' },
      });
    };
    const error = await rejection(createTelegram(config, { fetch: asFetch(fetchMock) }).send('x'));
    expect(error.message).toBe('Telegram: немає відповіді (ECONNRESET)');
    expect(isRetryable(error)).toBe(true);
  });

  it('429 і 5xx — тимчасові, 400 і 403 — ні', async () => {
    const statusError = (status: number) =>
      rejection(createTelegram(config, { fetch: asFetch(async () => jsonResponse(status, {})) }).send('x'));
    for (const status of [429, 500, 502]) expect(isRetryable(await statusError(status))).toBe(true);
    for (const status of [400, 403]) expect(isRetryable(await statusError(status))).toBe(false);
    expect(isRetryable(new Error('інша'))).toBe(true);
  });
});

describe('trySend', () => {
  it('збій не кидається, а пишеться в лог', async () => {
    const log = vi.fn();
    const notifier = {
      send: async () => {
        throw new TelegramError('Telegram: HTTP 500', true);
      },
    };
    await expect(trySend(notifier, 'x', log)).resolves.toBe(false);
    expect(log).toHaveBeenCalledWith('Telegram: HTTP 500');
  });

  it('без notifier нічого не робить', async () => {
    await expect(trySend(null, 'x', vi.fn())).resolves.toBe(false);
  });

  it('успіх → true', async () => {
    await expect(trySend({ send: async () => {} }, 'x', vi.fn())).resolves.toBe(true);
  });
});
