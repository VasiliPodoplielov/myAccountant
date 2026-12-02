import type { Notifier } from '@jdg/notify';
import { describe, expect, it } from 'vitest';
import type { InvoiceMetadata } from './api';
import type { LastRun } from './firestore';
import { alertText, runOnce, summarize, type RunDeps } from './run';
import { createTestIdentity } from './selfSigned';
import { loadIdentity } from './xades';

const id = createTestIdentity({ nip: '5265877635' });
const identity = loadIdentity(id.certificatePem, id.privateKeyPem);
const NOW = new Date('2026-10-29T10:00:00Z');

const BROKEN: InvoiceMetadata = {
  ksefNumber: '7770000000-20261001-0A1B2C3D4E5F-AB',
  invoiceNumber: 'F/1',
  issueDate: '2026-10-01',
  acquisitionDate: '2026-10-01T08:00:00Z',
  permanentStorageDate: '2026-10-01T08:00:05Z',
  invoiceHash: 'aGFzaA==',
  seller: { nip: '7770000000' },
  buyer: {},
  currency: 'PLN',
  grossAmount: 12.3,
  formCode: { value: 'FA' },
  invoiceType: 'Vat',
} as InvoiceMetadata;

function deps(overrides: Partial<RunDeps['client']> = {}) {
  const runs: LastRun[] = [];
  const calls: string[] = [];
  const d: RunDeps = {
    client: {
      authenticate: async () => {
        calls.push('auth');
      },
      logout: async () => {
        calls.push('logout');
      },
      queryMetadata: async () => ({
        hasMore: false,
        isTruncated: false,
        permanentStorageHwmDate: '2026-10-29T09:00:00Z',
        invoices: [],
      }),
      invoiceXml: async () => Buffer.from(''),
      ...overrides,
    },
    store: {
      loadState: async () => ({}),
      saveState: async () => {},
      existing: async () => new Set(),
      add: async () => true,
      vendorRules: async () => ({}),
      saveLastRun: async (r) => {
        runs.push(r);
      },
    },
    identity,
    nip: '5265877635',
    startFrom: '2026-10-01T00:00:00Z',
    env: 'test',
    now: () => NOW,
  };
  return { d, runs, calls };
}

describe('runOnce', () => {
  it('logs in, syncs both roles, logs out and records the run', async () => {
    const { d, runs, calls } = deps();
    const run = await runOnce(d);
    expect(run).toMatchObject({
      ok: true,
      at: NOW.toISOString(),
      summary: 'витрати: нових 0 з 0; доходи: нових 0 з 0',
    });
    expect(runs).toEqual([run]);
    expect(calls).toEqual(['auth', 'logout']);
  });

  it('records the failure and still logs out', async () => {
    const { d, runs, calls } = deps({
      queryMetadata: async () => {
        throw new Error('KSeF 503 /invoices/query/metadata');
      },
    });
    const run = await runOnce(d);
    expect(run).toEqual({ at: NOW.toISOString(), ok: false, summary: 'Error: KSeF 503 /invoices/query/metadata' });
    expect(runs).toEqual([run]);
    expect(calls).toEqual(['auth', 'logout']);
  });

  it('records a failed login without trying to log out', async () => {
    const { d, calls } = deps({
      authenticate: async () => {
        throw new Error('460 certyfikat');
      },
    });
    const logs: string[] = [];
    d.log = (m) => logs.push(m);
    expect(await runOnce(d)).toMatchObject({ ok: false, summary: 'Error: 460 certyfikat' });
    expect(calls).toEqual([]);
    expect(logs).toEqual(['KSeF test: помилка синхронізації: Error: 460 certyfikat']);
  });

  it('keeps the sync error when logging out fails too', async () => {
    const { d } = deps({
      queryMetadata: async () => {
        throw new Error('KSeF 400 /invoices/query/metadata');
      },
      logout: async () => {
        throw new Error('401');
      },
    });
    const logs: string[] = [];
    d.log = (m) => logs.push(m);
    expect(await runOnce(d)).toMatchObject({ ok: false, summary: 'Error: KSeF 400 /invoices/query/metadata' });
    expect(logs).toContain('Вихід з KSeF: 401');
  });
});

describe('Telegram alerts', () => {
  const recorder = () => {
    const sent: string[] = [];
    const notifier: Notifier = {
      send: async (t) => {
        sent.push(t);
      },
    };
    return { sent, notifier };
  };

  it('сповіщає про помилку синхронізації з текстом помилки', async () => {
    const { d } = deps({
      queryMetadata: async () => {
        throw new Error('KSeF 503 /invoices/query/metadata');
      },
    });
    const { sent, notifier } = recorder();
    d.notifier = notifier;
    await runOnce(d);
    expect(sent).toEqual(['⚠️ KSeF (test): синхронізація не вдалася\nError: KSeF 503 /invoices/query/metadata']);
  });

  it('сповіщає про невдалий вхід', async () => {
    const { d } = deps({
      authenticate: async () => {
        throw new Error('460 certyfikat');
      },
    });
    const { sent, notifier } = recorder();
    d.notifier = notifier;
    await runOnce(d);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('460 certyfikat');
  });

  it('успішний запуск без проблем мовчить', async () => {
    const { d } = deps();
    const { sent, notifier } = recorder();
    d.notifier = notifier;
    await runOnce(d);
    expect(sent).toEqual([]);
  });

  it('вдалий запуск з нерозібраними й хешами — повідомлення з кількістю', () => {
    const run = { at: 'x', ok: true, summary: 's' };
    expect(alertText(run, 'prod', { unparsed: 2, hashMismatch: 1 })).toBe(
      '⚠️ KSeF (prod): синхронізація пройшла, але не вдалося розібрати: 2; хеш XML не збігся з метаданими: 1.\nДив. вхідні з помилкою (parseError / hashMismatch).',
    );
  });

  /** Одна фактура витрат, яку не розібрати і чий хеш не збігається; запит доходів — за `income` */
  function brokenInvoice(income: 'ok' | 'fails') {
    return deps({
      queryMetadata: async (filters) => {
        const cost = filters.subjectType === 'Subject2';
        if (!cost && income === 'fails') throw new Error('KSeF 503 /invoices/query/metadata');
        return {
          hasMore: false,
          isTruncated: false,
          permanentStorageHwmDate: '2026-10-29T09:00:00Z',
          invoices: cost ? [BROKEN] : [],
        };
      },
      invoiceXml: async () => Buffer.from('not xml'),
    });
  }

  it('вдалий запуск з проблемною фактурою — одне повідомлення', async () => {
    const { d } = brokenInvoice('ok');
    const { sent, notifier } = recorder();
    d.notifier = notifier;
    expect((await runOnce(d)).ok).toBe(true);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('не вдалося розібрати: 1; хеш XML не збігся з метаданими: 1');
  });

  it('збій після запису проблемної фактури не губить її', async () => {
    const { d } = brokenInvoice('fails');
    const { sent, notifier } = recorder();
    d.notifier = notifier;
    expect((await runOnce(d)).ok).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('KSeF 503');
    expect(sent[0]).toContain('Серед уже записаних: не вдалося розібрати: 1');
  });

  it('збій Telegram не робить синхронізацію невдалою і не губить lastRun', async () => {
    const { d, runs } = deps({
      queryMetadata: async () => {
        throw new Error('boom');
      },
    });
    d.notifier = {
      send: async () => {
        throw new Error('Telegram: HTTP 500');
      },
    };
    const logs: string[] = [];
    d.log = (m) => logs.push(m);
    const run = await runOnce(d);
    expect(run.ok).toBe(false);
    expect(runs).toEqual([run]);
    expect(logs).toContain('Telegram: HTTP 500');

    const ok = deps();
    ok.d.notifier = d.notifier;
    expect((await runOnce(ok.d)).ok).toBe(true);
  });
});

describe('summarize', () => {
  it('mentions unparsed invoices and hash mismatches', () => {
    expect(
      summarize([
        { role: 'cost', from: 'a', to: 'b', found: 3, added: 2, hashMismatch: ['x'], unparsed: ['y', 'z'] },
        { role: 'income', from: 'a', to: 'b', found: 1, added: 1, hashMismatch: [], unparsed: [] },
      ]),
    ).toBe('витрати: нових 2 з 3 (не розібрано 2, хеш не збігся 1); доходи: нових 1 з 1');
  });
});
