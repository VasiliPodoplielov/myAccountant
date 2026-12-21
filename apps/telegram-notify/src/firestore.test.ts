/**
 * Сховище на емуляторі Firestore: npm test запускає його через firebase emulators:exec
 * (FIRESTORE_EMULATOR_HOST). Без емулятора тести пропускаються.
 */

import { deleteApp, initializeApp, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { firestoreStore } from './firestore';

const emulator = Boolean(process.env.FIRESTORE_EMULATOR_HOST);
const UID = `owner-${Date.now()}`;

describe.runIf(emulator)('firestoreStore (emulator)', () => {
  let app: App;
  let db: Firestore;

  beforeAll(() => {
    app = initializeApp({ projectId: 'demo-jdg-ledger' }, `notify-${UID}`);
    db = getFirestore(app);
  });
  afterAll(async () => {
    await deleteApp(app);
  });

  it('читає документи з id, налаштування року, курси за валютами й місяці', async () => {
    const user = db.collection('users').doc(UID);
    await user.collection('documents').doc('d1').set({ kind: 'income', number: 'FV 1' });
    await user.collection('settings').doc('2026').set({ chorobowe: true });
    await user.collection('fxRates').doc('2026-10-01').set({ EUR: 4.3, USD: 3.9 });
    await user.collection('fxRates').doc('2026-10-02').set({ EUR: 4.31 });
    await user.collection('periods').doc('2026-10').set({ status: 'closed', confirmations: {} });

    const store = firestoreStore(db, UID);
    const year = await store.loadYear(2026);
    expect(year.docs).toEqual([{ kind: 'income', number: 'FV 1', id: 'd1' }]);
    expect(year.settings).toEqual({ chorobowe: true });
    expect(year.fx).toEqual({ EUR: { '2026-10-01': 4.3, '2026-10-02': 4.31 }, USD: { '2026-10-01': 3.9 } });
    expect(await store.periods()).toEqual({ '2026-10': { status: 'closed', confirmations: {} } });
  });

  it('налаштувань року немає — null', async () => {
    expect((await firestoreStore(db, UID).loadYear(2031)).settings).toBeNull();
  });

  it('запам’ятовує надіслані нагадування й прибирає застарілі', async () => {
    const uid = `${UID}-sent`;
    const store = firestoreStore(db, uid);
    expect(await store.sentKeys()).toEqual(new Set());

    await store.markSent('2026-01-20:3', '2026-01-17T07:00:00Z', '2026-01-17');
    await store.markSent('2026-11-20:3', '2026-11-17T07:00:00Z', '2026-11-17');
    // перший ключ старший за 90 днів від 17.11 і зник
    expect(await store.sentKeys()).toEqual(new Set(['2026-11-20:3']));

    await store.markSent('2026-11-20:0', '2026-11-20T07:00:00Z', '2026-11-20');
    expect(await store.sentKeys()).toEqual(new Set(['2026-11-20:3', '2026-11-20:0']));
  });
});
