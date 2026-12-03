import { InvalidModelOutputError, parseWithRepair } from '../parseWithRepair';
import { buildUserMessage } from '../prompt';
import { parseRequestSchema } from '../schemas';

const valid = { doc_type: 'bill', confidence: 0.9, data: { total_rupees: 250 } };

describe('parseWithRepair', () => {
  it('returns valid output without a retry', async () => {
    const call = jest.fn().mockResolvedValue(valid);
    const r = await parseWithRepair(call);
    expect(r.doc_type).toBe('bill');
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith(null);
  });

  it('repairs once: second call gets a hint and succeeds', async () => {
    const call = jest
      .fn()
      .mockResolvedValueOnce({ doc_type: 'bill', confidence: 5, data: {} })
      .mockResolvedValueOnce(valid);
    const r = await parseWithRepair(call);
    expect(r.doc_type).toBe('bill');
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[1][0]).toContain('confidence');
  });

  it('throws when the repair is also invalid', async () => {
    const call = jest.fn().mockResolvedValue({ nonsense: true });
    await expect(parseWithRepair(call)).rejects.toBeInstanceOf(InvalidModelOutputError);
    expect(call).toHaveBeenCalledTimes(2);
  });
});

describe('buildUserMessage', () => {
  it('includes the text and context, and the repair hint when given', () => {
    const req = parseRequestSchema.parse({
      ocr_text: 'OP No 12',
      today: '2026-11-18',
      known_hospitals: ['A Hospital'],
    });
    const msg = buildUserMessage(req, 'data.x: bad');
    expect(msg).toContain('OP No 12');
    expect(msg).toContain('today: 2026-11-18');
    expect(msg).toContain('A Hospital');
    expect(msg).toContain('data.x: bad');
  });
});
