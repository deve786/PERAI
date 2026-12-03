import { parseRequestSchema, parseResponseSchema, safeParseResponse } from '../schemas';

describe('parse response schema', () => {
  it('accepts a valid prescription and fills defaults', () => {
    const r = safeParseResponse({
      doc_type: 'prescription',
      confidence: 0.9,
      data: {
        medicines: [{ name: 'Dolo 650', frequency_pattern: '1-0-1', slots: ['morning', 'night'] }],
      },
    });
    expect(r?.doc_type).toBe('prescription');
    if (r?.doc_type === 'prescription') {
      expect(r.data.medicines[0].is_sos).toBe(false);
      expect(r.data.medicines[0].duration_days).toBeNull();
      expect(r.data.follow_up).toBeNull();
    }
    expect(r?.warnings).toEqual([]);
  });

  it('accepts lab reports with numeric and text values', () => {
    const r = safeParseResponse({
      doc_type: 'lab_report',
      confidence: 0.8,
      data: {
        tests: [
          { test_name: 'HbA1c', value: 7.2, unit: '%' },
          { test_name: 'HIV', value: 'Negative' },
        ],
      },
    });
    expect(r?.doc_type).toBe('lab_report');
  });

  it.each([
    ['unknown doc type', { doc_type: 'xray', confidence: 1, data: {} }],
    ['confidence out of range', { doc_type: 'bill', confidence: 2, data: {} }],
    [
      'bad slot',
      {
        doc_type: 'prescription',
        confidence: 1,
        data: { medicines: [{ name: 'X', slots: ['dawn'] }] },
      },
    ],
    [
      'empty medicine name',
      { doc_type: 'prescription', confidence: 1, data: { medicines: [{ name: '' }] } },
    ],
    ['bad date', { doc_type: 'bill', confidence: 1, data: { bill_date: '17/11/2026' } }],
    [
      'negative amount',
      {
        doc_type: 'bill',
        confidence: 1,
        data: { items: [{ description: 'x', amount_rupees: -5 }] },
      },
    ],
    ['not an object', 'hello'],
  ])('rejects %s', (_name, raw) => {
    expect(parseResponseSchema.safeParse(raw).success).toBe(false);
    expect(safeParseResponse(raw)).toBeNull();
  });
});

describe('parse request schema', () => {
  const base = { ocr_text: 'text', today: '2026-11-18' };

  it('applies defaults', () => {
    const r = parseRequestSchema.parse(base);
    expect(r.doc_type_hint).toBe('unknown');
    expect(r.image_base64).toBeNull();
    expect(r.known_hospitals).toEqual([]);
  });

  it('rejects oversized text', () => {
    expect(parseRequestSchema.safeParse({ ...base, ocr_text: 'x'.repeat(20_001) }).success).toBe(
      false,
    );
  });
});
