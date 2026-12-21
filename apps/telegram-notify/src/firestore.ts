/**
 * Читання даних власника (firebase-admin обходить firestore.rules) і облік надісланих нагадувань.
 *
 *   users/{uid}/documents, settings/{рік}, fxRates/{дата}, periods/{YYYY-MM} — як у застосунку
 *   users/{uid}/notifyState/reminders — { sent: { 'YYYY-MM-DD:поріг': ISO-момент } }; правила Firestore
 *   його клієнту не відкривають (усе, чого немає в firestore.rules, заборонено)
 */

import type { LedgerDocument, PeriodRecord, YearSettings } from '@jdg/core';
import type { Firestore, QuerySnapshot } from 'firebase-admin/firestore';
import type { ReminderStore } from './remind';

/** Ключі старші за стільки днів від сьогодні прибираються, щоб документ не ріс */
const KEEP_DAYS = 90;

export function firestoreStore(db: Firestore, uid: string): ReminderStore {
  const user = db.collection('users').doc(uid);
  const stateRef = user.collection('notifyState').doc('reminders');
  // документи й курси не залежать від року: читаються раз на запуск, а не для кожного з двох років
  let shared: Promise<[QuerySnapshot, QuerySnapshot]> | undefined;

  return {
    async loadYear(year) {
      shared ??= Promise.all([user.collection('documents').get(), user.collection('fxRates').get()]);
      const [[docs, fxDocs], settings] = await Promise.all([
        shared,
        user.collection('settings').doc(String(year)).get(),
      ]);
      const fx = { EUR: {} as Record<string, number>, USD: {} as Record<string, number> };
      for (const d of fxDocs.docs) {
        for (const currency of ['EUR', 'USD'] as const) {
          const mid = d.get(currency);
          if (typeof mid === 'number') fx[currency][d.id] = mid;
        }
      }
      return {
        docs: docs.docs.map((d) => ({ ...(d.data() as LedgerDocument), id: d.id })),
        settings: settings.exists ? (settings.data() as YearSettings) : null,
        fx,
      };
    },

    async periods() {
      const snap = await user.collection('periods').get();
      return Object.fromEntries(snap.docs.map((d) => [d.id, d.data() as PeriodRecord]));
    },

    async sentKeys() {
      const sent = (await stateRef.get()).get('sent') as Record<string, string> | undefined;
      return new Set(Object.keys(sent ?? {}));
    },

    async markSent(key, at, today) {
      const cutoff = new Date(Date.parse(`${today}T00:00:00Z`) - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
      await db.runTransaction(async (tx) => {
        const sent = { ...(((await tx.get(stateRef)).get('sent') as Record<string, string> | undefined) ?? {}) };
        for (const k of Object.keys(sent)) if (k.slice(0, 10) < cutoff) delete sent[k];
        sent[key] = at;
        tx.set(stateRef, { sent });
      });
    },
  };
}
