import { buildExpensesCsv, csvCell, paiseToDecimalString, type ExpenseCsvRow } from '../csv';
import { fillMonthTotals, lastMonthKeys } from '../months';

describe('paiseToDecimalString', () => {
  it('formats paise with two decimals using integer maths', () => {
    expect(paiseToDecimalString(123450)).toBe('1234.50');
    expect(paiseToDecimalString(5)).toBe('0.05');
    expect(paiseToDecimalString(0)).toBe('0.00');
    expect(paiseToDecimalString(-250)).toBe('-2.50');
  });
});

describe('csvCell', () => {
  it('quotes cells containing commas, quotes or newlines', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('Taluk, Ottapalam')).toBe('"Taluk, Ottapalam"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell(null)).toBe('');
  });
  it('defuses spreadsheet formulas in user text', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+91 99999')).toBe("'+91 99999");
  });
});

describe('buildExpensesCsv', () => {
  const rows: ExpenseCsvRow[] = [
    {
      paidOn: '2026-03-05',
      hospital: 'Taluk Hospital, Ottapalam',
      doctor: 'Dr Anitha',
      opNumber: '48213',
      category: 'consultation',
      amount: 1000,
      note: null,
    },
    {
      paidOn: '2026-03-05',
      hospital: null,
      doctor: null,
      opNumber: null,
      category: 'medicine',
      amount: 24050,
      note: 'Paracetamol "500"',
    },
  ];

  it('writes a header, one line per expense and a total row', () => {
    const lines = buildExpensesCsv(rows).trimEnd().split('\r\n');
    expect(lines[0]).toBe('Date,Hospital,Doctor,OP number,Category,Amount (INR),Note');
    expect(lines[1]).toBe(
      '2026-03-05,"Taluk Hospital, Ottapalam",Dr Anitha,48213,Consultation,10.00,',
    );
    expect(lines[2]).toBe('2026-03-05,,,,Medicine,240.50,"Paracetamol ""500"""');
    expect(lines[3]).toBe(',,,,Total,250.50,');
  });
  it('still produces a valid file for no rows', () => {
    expect(buildExpensesCsv([]).trimEnd().split('\r\n')).toHaveLength(2);
  });
});

describe('months', () => {
  const NOW = new Date(2026, 10, 17);
  it('lists the last 12 months oldest first, crossing the year boundary', () => {
    const keys = lastMonthKeys(NOW, 12);
    expect(keys).toHaveLength(12);
    expect(keys[0]).toEqual({ key: '2025-12', label: 'Dec 25' });
    expect(keys[11]).toEqual({ key: '2026-11', label: 'Nov 26' });
  });
  it('fills missing months with zero', () => {
    const filled = fillMonthTotals(lastMonthKeys(NOW, 3), new Map([['2026-10', 5000]]));
    expect(filled.map((m) => m.total)).toEqual([0, 5000, 0]);
  });
});
