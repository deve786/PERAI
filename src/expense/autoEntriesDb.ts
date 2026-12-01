import type * as SQLite from 'expo-sqlite';
import { AppState } from 'react-native';
import { findOrCreateIncomeCategory, getDb, saveIncome, uuid } from './db';
import { listAccounts } from './accountsDb';
import { saveTransfer } from './transfersDb';
import { dueMonths, firstMonth, monthBefore, type AutoKind } from './autoLogic';
import { todayStr } from './dates';

/**
 * Entries added by themselves on a day of every month: a salary coming into a
 * bank, or an SIP going from a bank into a fund. Kept on this phone only, like
 * the accounts they move money between.
 */
export interface AutoEntry {
  id: string;
  kind: AutoKind;
  /** What it is called: "Salary", or the fund's name for an SIP. */
  name: string;
  amount: number;
  /** Day of the month, 1 to 31 (31 means the last day of a shorter month). */
  day: number;
  /** Salary: the bank it lands in. SIP: the bank it is paid from. */
  account_id: string | null;
  /** SIP: the stock or fund it goes into. */
  target_account_id: string | null;
  note: string;
  /** The first month it posts in. */
  start_ym: string;
  /** The last month it has posted for, or null before the first. */
  last_ym: string | null;
  active: number;
  created_at: string;
}

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS auto_entries (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    amount REAL NOT NULL,
    day INTEGER NOT NULL,
    account_id TEXT,
    target_account_id TEXT,
    note TEXT NOT NULL DEFAULT '',
    start_ym TEXT NOT NULL,
    last_ym TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
`;

async function ready(): Promise<SQLite.SQLiteDatabase> {
  const db = await getDb();
  await db.execAsync(SCHEMA);
  return db;
}

export async function listAutoEntries(): Promise<AutoEntry[]> {
  const db = await ready();
  return db.getAllAsync<AutoEntry>('SELECT * FROM auto_entries ORDER BY kind, name COLLATE NOCASE');
}

export async function saveAutoEntry(input: {
  id?: string | null;
  kind: AutoKind;
  name: string;
  amount: number;
  day: number;
  account_id: string | null;
  target_account_id?: string | null;
  note?: string;
}): Promise<string> {
  const db = await ready();
  const amount = Math.round(input.amount * 100) / 100;
  if (input.id) {
    await db.runAsync(
      'UPDATE auto_entries SET name = ?, amount = ?, day = ?, account_id = ?, target_account_id = ?, note = ? WHERE id = ?',
      input.name.trim(), amount, input.day, input.account_id, input.target_account_id ?? null, (input.note ?? '').trim(), input.id
    );
    return input.id;
  }
  const id = uuid();
  const start = firstMonth(input.day, todayStr());
  await db.runAsync(
    `INSERT INTO auto_entries (id, kind, name, amount, day, account_id, target_account_id, note, start_ym, last_ym, active, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 1, ?)`,
    id, input.kind, input.name.trim(), amount, input.day, input.account_id, input.target_account_id ?? null,
    (input.note ?? '').trim(), start, new Date().toISOString()
  );
  return id;
}

/** The SIP set up on a stock or fund, if it has one. */
export async function getSipFor(accountId: string): Promise<AutoEntry | null> {
  const db = await ready();
  return db.getFirstAsync<AutoEntry>("SELECT * FROM auto_entries WHERE kind = 'sip' AND target_account_id = ?", accountId);
}

/** Every SIP, by the stock it goes into — for showing on the Stocks list. */
export async function listSips(): Promise<Record<string, AutoEntry>> {
  const entries = await listAutoEntries();
  return Object.fromEntries(entries.filter((e) => e.kind === 'sip' && e.target_account_id).map((e) => [e.target_account_id as string, e]));
}

/**
 * Pause or resume. Resuming starts from the next day it is due, so the months
 * it was paused are not made up afterwards.
 */
export async function setAutoActive(id: string, active: boolean): Promise<void> {
  const db = await ready();
  if (active) {
    const e = await db.getFirstAsync<AutoEntry>('SELECT * FROM auto_entries WHERE id = ?', id);
    if (!e) return;
    const start = firstMonth(e.day, todayStr());
    await db.runAsync('UPDATE auto_entries SET active = 1, start_ym = ?, last_ym = ? WHERE id = ?', start, monthBefore(start), id);
  } else {
    await db.runAsync('UPDATE auto_entries SET active = 0 WHERE id = ?', id);
  }
}

/** Stop it for good. What it already added stays in your history. */
export async function deleteAutoEntry(id: string): Promise<void> {
  const db = await ready();
  await db.runAsync('DELETE FROM auto_entries WHERE id = ?', id);
}

let running: Promise<number> | null = null;

/**
 * Add whatever has come due. Safe to call often: each month is claimed before
 * it is posted, so it is never added twice, and only one run happens at a time.
 * Returns how many entries were added.
 */
export function refreshAutoEntries(): Promise<number> {
  if (running) return running;
  running = (async () => {
    const db = await ready();
    const entries = await db.getAllAsync<AutoEntry>('SELECT * FROM auto_entries WHERE active = 1');
    if (entries.length === 0) return 0;
    const accounts = new Map((await listAccounts()).map((a) => [a.id, a]));
    const today = todayStr();
    let added = 0;

    for (const e of entries) {
      const due = dueMonths({ startYm: e.start_ym, lastYm: e.last_ym, day: e.day, today });
      let last = e.last_ym;
      for (const d of due) {
        const bank = e.account_id ? accounts.get(e.account_id) : undefined;
        const fund = e.target_account_id ? accounts.get(e.target_account_id) : undefined;
        // An SIP cannot post if its fund or bank has been deleted; it waits.
        if (e.kind === 'sip' && (!bank || !fund)) break;

        // Claim the month first, so a second run cannot post it again.
        await db.runAsync('UPDATE auto_entries SET last_ym = ? WHERE id = ?', d.ym, e.id);
        try {
          if (e.kind === 'income') {
            const categoryId = await findOrCreateIncomeCategory(e.name || 'Salary');
            await saveIncome({
              amount: e.amount,
              category_id: categoryId,
              date: d.date,
              note: e.name,
              notes: e.note ? `${e.note} · added automatically` : 'Added automatically every month',
              method: 'Bank',
              account_id: bank?.id ?? null,
            });
          } else {
            await saveTransfer({
              kind: 'sip',
              fromAccountId: bank!.id,
              toAccountId: fund!.id,
              amount: e.amount,
              date: d.date,
              note: e.note || 'Monthly SIP',
            });
          }
          last = d.ym;
          added += 1;
        } catch (err) {
          // Put the month back so it is tried again next time.
          await db.runAsync('UPDATE auto_entries SET last_ym = ? WHERE id = ?', last, e.id);
          console.warn('[auto-entries] Could not post', e.name, d.ym, err);
          break;
        }
      }
    }
    return added;
  })()
    .catch((err) => {
      console.warn('[auto-entries] Run failed:', err);
      return 0;
    })
    .finally(() => {
      running = null;
    });
  return running;
}

/** Run once now and again each time the app comes back to the foreground. Returns the stopper. */
export function startAutoEntries(): () => void {
  void refreshAutoEntries();
  const sub = AppState.addEventListener('change', (state) => {
    if (state === 'active') void refreshAutoEntries();
  });
  return () => sub.remove();
}
