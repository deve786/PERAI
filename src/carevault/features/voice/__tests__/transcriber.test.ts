import { outcomeFor } from '../transcriber';

describe('transcription queue outcomes', () => {
  it.each([
    ['network', 'retry_later'],
    [429, 'retry_later'],
    [500, 'retry_later'],
    [502, 'retry_later'],
    [401, 'retry_later'],
    [400, 'failed'],
    [413, 'failed'],
  ] as const)('%s → %s', (status, outcome) => {
    expect(outcomeFor(status)).toBe(outcome);
  });
});
