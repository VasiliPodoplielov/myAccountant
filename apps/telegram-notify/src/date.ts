/** Сьогоднішня дата 'YYYY-MM-DD' за часом Польщі: терміни рахуються за польським календарем */
export function warsawToday(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(now);
}
