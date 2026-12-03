import {
  formatRupees,
  groupIndian,
  paiseToInputText,
  parseRupeesToPaise,
  sumPaise,
} from '../money';

describe('groupIndian', () => {
  it.each([
    ['0', '0'],
    ['999', '999'],
    ['1000', '1,000'],
    ['123456', '1,23,456'],
    ['1234567', '12,34,567'],
    ['123456789', '12,34,56,789'],
  ])('%s -> %s', (input, expected) => expect(groupIndian(input)).toBe(expected));
});

describe('formatRupees', () => {
  it('uses Indian grouping and the rupee sign', () => {
    expect(formatRupees(12345600)).toBe('₹1,23,456');
  });
  it('omits decimals for whole rupees and shows two for paise', () => {
    expect(formatRupees(1000)).toBe('₹10');
    expect(formatRupees(123450)).toBe('₹1,234.50');
    expect(formatRupees(5)).toBe('₹0.05');
  });
  it('handles zero and negatives', () => {
    expect(formatRupees(0)).toBe('₹0');
    expect(formatRupees(-250000)).toBe('-₹2,500');
  });
});

describe('parseRupeesToPaise', () => {
  it('parses whole and decimal rupees without float error', () => {
    expect(parseRupeesToPaise('80')).toBe(8000);
    expect(parseRupeesToPaise('1,234.5')).toBe(123450);
    expect(parseRupeesToPaise('₹ 0.07')).toBe(7);
    expect(parseRupeesToPaise('19.99')).toBe(1999);
  });
  it('rejects invalid input', () => {
    expect(parseRupeesToPaise('')).toBeNull();
    expect(parseRupeesToPaise('abc')).toBeNull();
    expect(parseRupeesToPaise('1.234')).toBeNull();
    expect(parseRupeesToPaise('-5')).toBeNull();
  });
});

describe('paiseToInputText / sumPaise', () => {
  it('round-trips through the input text', () => {
    for (const paise of [0, 7, 8000, 123450, 1999]) {
      expect(parseRupeesToPaise(paiseToInputText(paise))).toBe(paise);
    }
    expect(paiseToInputText(null)).toBe('');
  });
  it('sums integers exactly', () => {
    expect(sumPaise([10, 20, 30])).toBe(60);
    expect(sumPaise([])).toBe(0);
  });
});
