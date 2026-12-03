import { daysSinceBackup, shouldNudgeBackup, backupFileName } from '../service';

const NOW = new Date(2026, 10, 17, 12, 0, 0);

describe('backup nudge', () => {
  it('never nudges when there is nothing to lose', () => {
    expect(shouldNudgeBackup('', 0, NOW)).toBe(false);
  });
  it('nudges when data exists and no backup was ever made', () => {
    expect(shouldNudgeBackup('', 3, NOW)).toBe(true);
    expect(daysSinceBackup('', NOW)).toBeNull();
  });
  it('nudges only after more than 30 days', () => {
    const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString();
    expect(shouldNudgeBackup(daysAgo(10), 5, NOW)).toBe(false);
    expect(shouldNudgeBackup(daysAgo(30), 5, NOW)).toBe(false);
    expect(shouldNudgeBackup(daysAgo(31), 5, NOW)).toBe(true);
    expect(daysSinceBackup(daysAgo(12), NOW)).toBe(12);
  });
  it('treats a corrupt timestamp like "never"', () => {
    expect(daysSinceBackup('garbage', NOW)).toBeNull();
  });
  it('names backup files with a sortable timestamp and the .mhl extension', () => {
    expect(backupFileName(new Date(2026, 10, 7, 9, 5))).toBe('myhealth-locker-20261107-0905.mhl');
  });
});
