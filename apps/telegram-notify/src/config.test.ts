import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkSecretFile, ConfigError, loadConfig } from './config';
import { warsawToday } from './date';

const TOKEN = '123456:ABC-def_GHI';
const read = () => TOKEN;
const env = { OWNER_UID: 'uid1', TELEGRAM_BOT_TOKEN_FILE: '/etc/t', TELEGRAM_CHAT_ID: '42' };

describe('loadConfig', () => {
  it('збирає налаштування', () => {
    expect(loadConfig(env, read)).toEqual({ ownerUid: 'uid1', telegram: { token: TOKEN, chatId: '42' } });
  });

  it('вимагає OWNER_UID і Telegram', () => {
    expect(() => loadConfig({ ...env, OWNER_UID: ' ' }, read)).toThrow(ConfigError);
    expect(() => loadConfig({ OWNER_UID: 'uid1' }, read)).toThrow(/TELEGRAM_BOT_TOKEN_FILE/);
  });
});

describe('checkSecretFile', () => {
  it('відхиляє відсутній файл і (не на Windows) надто відкриті права', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tn-'));
    try {
      const file = join(dir, 'token');
      expect(() => checkSecretFile(file)).toThrow('Немає файла');
      writeFileSync(file, TOKEN, { mode: 0o644 });
      expect(() => checkSecretFile(file, 'linux')).toThrow(/потрібно 600/);
      expect(() => checkSecretFile(file, 'win32')).not.toThrow();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('warsawToday', () => {
  it('дата за часом Польщі, а не UTC', () => {
    // 23:30 UTC 16.11 — це вже 00:30 17.11 у Варшаві (зима, UTC+1)
    expect(warsawToday(new Date('2026-11-16T23:30:00Z'))).toBe('2026-11-17');
    // літо, UTC+2: 22:30 UTC 30.06 → 00:30 01.07
    expect(warsawToday(new Date('2026-06-30T22:30:00Z'))).toBe('2026-07-01');
    expect(warsawToday(new Date('2026-11-17T10:00:00Z'))).toBe('2026-11-17');
  });
});
