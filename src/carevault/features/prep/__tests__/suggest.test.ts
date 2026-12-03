import { sinceLastVisit } from '../model';
import { parseSuggestions, suggestInput } from '../suggest';

describe('suggest questions', () => {
  const since = sinceLastVisit({
    sinceDay: '2026-10-01',
    medicines: [],
    adherence: 80,
    labs: [{ name: 'HbA1c', value: '7.2 %', flag: 'high', testedOn: '2026-11-10' }],
    vitals: [],
    symptoms: [],
  });
  it('sends only the record summary', () => {
    const t = suggestInput(since, [{ symptom: 'Cough', severity: 3 }], ['Can I stop Pan 40?']);
    expect(t).toContain('HbA1c');
    expect(t).toContain('Cough (3/5)');
    expect(t).toContain('Can I stop Pan 40?');
  });
  it('parses JSON and removes duplicates of existing questions', () => {
    const raw =
      '```json\n{"questions":["Is my HbA1c going in the right direction?","can i stop pan 40?","Is my HbA1c going in the right direction?"]}\n```';
    expect(parseSuggestions(raw, ['Can I stop Pan 40?'])).toEqual([
      'Is my HbA1c going in the right direction?',
    ]);
  });
  it('returns nothing for bad output', () => {
    expect(parseSuggestions('not json', [])).toEqual([]);
    expect(parseSuggestions('{"q":[]}', [])).toEqual([]);
  });
});
