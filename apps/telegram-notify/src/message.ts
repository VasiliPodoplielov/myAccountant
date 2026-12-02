/** Текст нагадування про термін сплати (етап 9.1). Звичайний текст без розмітки: Telegram не розбирає його. */

import type { Reminder } from '@jdg/core';

const pln = new Intl.NumberFormat('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: true });

/** 123456 → «1 234,56 zł» (гроші → злоті) */
export function formatZloty(grosze: number): string {
  return `${pln.format(grosze / 100)} zł`;
}

/** '2026-11-20' → «20.11.2026» */
const formatDate = (iso: string) => iso.split('-').reverse().join('.');

function when(daysLeft: number): string {
  if (daysLeft === 0) return 'сьогодні';
  if (daysLeft === 1) return 'завтра';
  return `через ${daysLeft} дн.`;
}

export interface MessageOptions {
  /** Налаштування року розрахунку не заповнені */
  settingsMissing?: boolean;
}

export function reminderText(r: Reminder, options: MessageOptions = {}): string {
  const lines = [`⏰ Термін сплати ${when(r.daysLeft)}: ${formatDate(r.due)}`];
  if (r.shiftedFrom) {
    lines.push(`Перенесено з ${formatDate(r.shiftedFrom)}${r.reason ? ` (${r.reason})` : ''}.`);
  }
  lines.push('');
  for (const p of r.payments) {
    lines.push(`• ${p.label} (${String(p.month).padStart(2, '0')}): ${formatZloty(p.amount)}`);
  }
  lines.push('', `Разом: ${formatZloty(r.total)}`);
  if (r.payments.some((p) => p.provisional)) {
    lines.push('Попередньо: місяць ще не закрито, суми можуть змінитися.');
  }
  if (r.missingFxRates) {
    lines.push(`⚠️ Суми неповні: документів без курсу валюти — ${r.missingFxRates}. Відкрийте застосунок.`);
  }
  if (options.settingsMissing) {
    lines.push(`⚠️ Налаштування ${r.year} року не заповнені: ZUS і zaliczka пораховані без даних за грудень.`);
  }
  return lines.join('\n');
}
