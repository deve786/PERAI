import { formatTokens, onlyOffered, totalsByProvider, type UsageRow } from '../usage';

const row = (provider: string, model: string, r: number, t: number): UsageRow => ({
  provider,
  model,
  readsToday: r,
  readsMonth: r * 10,
  inToday: t,
  outToday: t / 10,
  inMonth: t * 10,
  outMonth: t,
});

describe('usage helpers', () => {
  it('formats token counts', () => {
    expect(formatTokens(950)).toBe('950');
    expect(formatTokens(4200)).toBe('4.2k');
    expect(formatTokens(2_500_000)).toBe('2.5M');
  });

  it('sums models per provider', () => {
    const t = totalsByProvider([
      row('anthropic', 'a', 2, 1000),
      row('anthropic', 'b', 3, 2000),
      row('gemini', 'c', 1, 500),
    ]);
    expect(t).toHaveLength(2);
    expect(t.find((x) => x.provider === 'anthropic')).toMatchObject({
      readsToday: 5,
      readsMonth: 50,
      inToday: 3000,
    });
    expect(t.find((x) => x.provider === 'gemini')?.readsToday).toBe(1);
  });

  it('hides usage of providers that are no longer offered', () => {
    const rows = [
      row('anthropic', 'claude-haiku-5-5', 14, 0),
      row('gemini', 'gemini-3.8-flash', 3, 900),
    ];
    expect(onlyOffered(rows, ['gemini']).map((r) => r.provider)).toEqual(['gemini']);
  });
});
