// @vitest-environment jsdom
import { calcYear, TAX_CONFIG, type YearSettings } from '@jdg/core';
import { MantineProvider } from '@mantine/core';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installDomPolyfills } from '../test/domPolyfills';

const settings2026: YearSettings = {
  chorobowe: false,
  prevDecemberIncome: null,
  prevDecemberContributions: null,
  contributionHolidayMonth: 2,
};
// Грудень 2026: продаж 20 000 zł, витрата 40 000 zł netto з VAT 23% → надвишка VAT 4 600 zł
const results2026 = calcYear(
  {
    incomes: [{ month: 12, net: 2_000_000 }],
    costs: [{ month: 12, currency: 'PLN', amount: 4_000_000, vatRate: 0.23, category: 'office' }],
    settings: settings2026,
  },
  TAX_CONFIG[2026]!,
);

const mocks = vi.hoisted(() => ({
  saveYearSettings: vi.fn(),
  ledgerYears: [] as number[],
  results: null as unknown,
  hasSettings: true,
}));

vi.mock('../auth/AuthContext', () => ({ useAuth: () => ({ state: { status: 'signedIn', user: { uid: 'u1' } } }) }));
vi.mock('../data/hooks', () => ({
  saveYearSettings: mocks.saveYearSettings,
  useYearSettings: () => ({ status: 'ready', data: null }),
}));
vi.mock('../accounting/useLedgerYear', () => ({
  useLedgerYear: (year: number) => {
    mocks.ledgerYears.push(year);
    return {
      status: 'ready',
      docs: [],
      fx: { EUR: {}, USD: {} },
      periods: {},
      hasSettings: mocks.hasSettings,
      results: mocks.results,
      error: mocks.results ? null : 'Немає ставок',
    };
  },
}));

import { SettingsPage } from './SettingsPage';

beforeAll(installDomPolyfills);
beforeEach(() => {
  mocks.saveYearSettings.mockReset().mockResolvedValue(undefined);
  mocks.ledgerYears = [];
  mocks.results = results2026;
  mocks.hasSettings = true;
});
afterEach(cleanup);

function setup() {
  render(
    <MantineProvider>
      <SettingsPage />
    </MantineProvider>,
  );
}

describe('налаштування 2027: перенесення з грудня 2026', () => {
  it('типово відкривається останній рік зі ставками — 2027, і рахується грудень 2026', () => {
    setup();
    expect(screen.getByText('Грудень 2026')).toBeTruthy();
    expect(screen.getByText('Перенесення з розрахунку грудня 2026')).toBeTruthy();
    expect(mocks.ledgerYears.every((y) => y === 2026)).toBe(true);
  });

  it('«Підставити у форму» заповнює грудневі поля, а «Зберегти» пише їх у налаштування 2027', async () => {
    const dec = results2026[11]!;
    setup();
    await userEvent.click(screen.getByRole('button', { name: 'Підставити у форму' }));
    expect(mocks.saveYearSettings).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Зберегти' }));
    await waitFor(() => expect(mocks.saveYearSettings).toHaveBeenCalledTimes(1));
    expect(mocks.saveYearSettings).toHaveBeenCalledWith('u1', 2027, {
      chorobowe: false,
      prevDecemberIncome: dec.healthIncome,
      prevDecemberContributions: { social: 164_982, fp: 13_847, health: dec.health },
      // wakacje обираються на кожен рік окремо: з 2026 не переносяться
      contributionHolidayMonth: null,
      healthAsCost: true,
      openingVatCarry: 460_000,
    });
  });

  it('без налаштувань 2026 попереджає, що розрахунок може бути неточним', () => {
    mocks.hasSettings = false;
    setup();
    expect(screen.getByText(/Налаштування 2026 року не заповнені/)).toBeTruthy();
  });

  it('розрахунок 2026 не вдався — кнопки немає, суми вручну', () => {
    mocks.results = null;
    setup();
    expect(screen.queryByRole('button', { name: 'Підставити у форму' })).toBeNull();
    expect(screen.getByText(/Суми за грудень внесіть вручну/)).toBeTruthy();
  });
});
