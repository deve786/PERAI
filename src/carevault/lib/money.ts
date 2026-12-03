/** Money is always integer paise. These helpers never use floating point for amounts. */

/** Groups digits Indian-style: 1234567 -> "12,34,567". */
export function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${rest},${last3}`;
}

/** 12345600 -> "₹1,23,456"; 123450 -> "₹1,234.50". Whole rupees omit the decimals. */
export function formatRupees(paise: number): string {
  const negative = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const body = groupIndian(String(rupees)) + (rem ? `.${String(rem).padStart(2, '0')}` : '');
  return `${negative ? '-' : ''}₹${body}`;
}

/**
 * Parses user input like "1,234.5" or "₹ 80" into paise. Returns null for empty/invalid input.
 * More than two decimal places are rejected rather than silently rounded.
 */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input.replace(/[₹,\s]/g, '');
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const [whole, frac = ''] = cleaned.split('.');
  return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

/** Paise to the plain editable text shown in an input: 123450 -> "1234.5". */
export function paiseToInputText(paise: number | null | undefined): string {
  if (paise == null) return '';
  const rupees = Math.floor(paise / 100);
  const rem = paise % 100;
  if (!rem) return String(rupees);
  return `${rupees}.${String(rem).padStart(2, '0').replace(/0$/, '')}`;
}

export const sumPaise = (values: readonly number[]): number =>
  values.reduce((total, v) => total + v, 0);
