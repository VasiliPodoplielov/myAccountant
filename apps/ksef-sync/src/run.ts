/**
 * Один запуск синхронізації: вхід у KSeF, синхронізація ролей, вихід, підсумок у ksefSync/state.lastRun.
 * Помилку повертає як невдалий підсумок: main завершується з кодом 1, і systemd позначає запуск невдалим.
 */

import { trySend, type Notifier } from '@jdg/notify';
import type { KsefClient } from './api';
import type { LastRun } from './firestore';
import { syncKsef, type RoleReport, type SyncStore } from './sync';
import type { SigningIdentity } from './xades';

export interface RunDeps {
  client: Pick<KsefClient, 'authenticate' | 'logout' | 'queryMetadata' | 'invoiceXml'>;
  store: SyncStore & { saveLastRun(run: LastRun): Promise<void> };
  identity: SigningIdentity;
  nip: string;
  startFrom: string;
  now?: () => Date;
  log?: (message: string) => void;
  /** Мітка середовища в логах: test, demo, prod */
  env: string;
  /** Telegram власника; без нього сповіщень немає. Збій Telegram синхронізацію не ламає. */
  notifier?: Notifier | null;
}

const ROLE_NAME = { cost: 'витрати', income: 'доходи' } as const;

export function summarize(reports: RoleReport[]): string {
  return reports
    .map((r) => {
      const extra = [
        r.unparsed.length ? `не розібрано ${r.unparsed.length}` : '',
        r.hashMismatch.length ? `хеш не збігся ${r.hashMismatch.length}` : '',
      ].filter((x) => x);
      return `${ROLE_NAME[r.role]}: нових ${r.added} з ${r.found}${extra.length ? ` (${extra.join(', ')})` : ''}`;
    })
    .join('; ');
}

/** Фактури з проблемами, записані за цей запуск */
export interface Problems {
  unparsed: number;
  hashMismatch: number;
}

const NO_PROBLEMS: Problems = { unparsed: 0, hashMismatch: 0 };

/**
 * Текст сповіщення про запуск (етап 9.1): помилка синхронізації або фактури, яких не вдалося розібрати чи
 * звірити за хешем. Усе гаразд — null.
 */
export function alertText(run: LastRun, env: string, problems: Problems = NO_PROBLEMS): string | null {
  const parts = [
    problems.unparsed ? `не вдалося розібрати: ${problems.unparsed}` : '',
    problems.hashMismatch ? `хеш XML не збігся з метаданими: ${problems.hashMismatch}` : '',
  ].filter((x) => x);
  const found = parts.length ? `${parts.join('; ')}.\nДив. вхідні з помилкою (parseError / hashMismatch).` : '';
  if (!run.ok) {
    const failed = `⚠️ KSeF (${env}): синхронізація не вдалася\n${run.summary}`;
    return found ? `${failed}\nСеред уже записаних: ${found}` : failed;
  }
  return found ? `⚠️ KSeF (${env}): синхронізація пройшла, але ${found}` : null;
}

/**
 * Рахує проблемні фактури під час запису: якщо запуск впаде пізніше, звітів ролей не буде, а наступний запуск
 * уже записані номери пропустить.
 */
function countingStore(store: SyncStore, problems: Problems): SyncStore {
  return {
    loadState: () => store.loadState(),
    saveState: (role, point) => store.saveState(role, point),
    existing: (numbers) => store.existing(numbers),
    vendorRules: () => store.vendorRules(),
    async add(item) {
      const added = await store.add(item);
      if (added && item.parseError) problems.unparsed++;
      if (added && item.hashMismatch) problems.hashMismatch++;
      return added;
    },
  };
}

export async function runOnce(deps: RunDeps): Promise<LastRun> {
  const now = deps.now ?? (() => new Date());
  const log = deps.log ?? (() => {});
  let run: LastRun;
  const problems: Problems = { ...NO_PROBLEMS };
  try {
    await deps.client.authenticate(deps.identity, deps.nip);
    let reports: RoleReport[];
    try {
      const store = countingStore(deps.store, problems);
      reports = await syncKsef(deps.client, store, { startFrom: deps.startFrom, now, log });
    } finally {
      await deps.client.logout().catch((e: unknown) => log(`Вихід з KSeF: ${(e as Error).message}`));
    }
    run = { at: now().toISOString(), ok: true, summary: summarize(reports), reports };
    log(`KSeF ${deps.env}: ${run.summary}`);
  } catch (e) {
    const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    run = { at: now().toISOString(), ok: false, summary: message };
    log(`KSeF ${deps.env}: помилка синхронізації: ${message}`);
  }
  await deps.store.saveLastRun(run).catch((e: unknown) => log(`Запис lastRun: ${(e as Error).message}`));
  const alert = alertText(run, deps.env, problems);
  if (alert) await trySend(deps.notifier, alert, log);
  return run;
}
