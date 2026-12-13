import type { PassbookEntry } from './passbookLogic';

/** Money moved from one of your own accounts to another: a cash withdrawal at an ATM, or an SIP instalment into a fund. */
export interface Transfer {
  id: string;
  date: string; // YYYY-MM-DD
  from_account_id: string;
  to_account_id: string;
  amount: number;
  note: string;
  created_at: string;
  /** 'atm' (a cash withdrawal), 'sip' (an instalment into a fund) or 'transfer' (between two of your accounts). Older rows have none and are withdrawals. */
  kind?: 'atm' | 'sip' | 'transfer' | null;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** What a transfer does to each side: the bank loses the amount, the cash wallet gains it. */
export function transferDeltas(amount: number): { from: number; to: number } {
  const a = round2(amount);
  return { from: -a, to: a };
}

/** Whether a withdrawal can be saved, and if not, why. */
export function withdrawalProblem(input: {
  amount: number;
  fromBalance: number | null;
}): string | null {
  if (!Number.isFinite(input.amount) || input.amount <= 0) return 'Enter how much you took out.';
  if (input.fromBalance !== null && input.amount > input.fromBalance + 0.001) {
    return 'That is more than the balance in this account.';
  }
  return null;
}

/**
 * Passbook rows for transfers.
 *
 * One account selected: the bank shows money out, the cash wallet money in —
 * only for the side that account is on. All accounts: one neutral row,
 * because the total did not move.
 */
export function transferEntries(
  transfers: Transfer[],
  nameOf: (accountId: string) => { name: string; institution?: string },
  accountId?: string | null
): PassbookEntry[] {
  const out: PassbookEntry[] = [];
  for (const t of transfers) {
    const from = nameOf(t.from_account_id);
    const to = nameOf(t.to_account_id);
    const fromLabel = (from.institution || '').trim() || from.name;
    const toLabel = (to.institution || '').trim() || to.name;
    const sip = t.kind === 'sip';
    const plain = t.kind === 'transfer';
    const base = {
      date: t.date,
      amount: t.amount,
      netAmount: t.amount,
      title: sip ? `SIP · ${toLabel}` : plain ? `Transfer to ${toLabel}` : 'ATM withdrawal',
      subtitle: t.note ? `${fromLabel} → ${toLabel} · ${t.note}` : `${fromLabel} → ${toLabel}`,
      category: sip ? 'SIP' : plain ? 'Transfer' : 'ATM withdrawal',
      categoryIcon: sip ? 'trending-up-outline' : plain ? 'swap-horizontal-outline' : 'cash-outline',
      categoryColor: sip ? '#7159C4' : plain ? '#2E7DB8' : '#5B7F95',
      method: sip ? 'SIP' : plain ? 'Transfer' : 'ATM',
      updatedAt: t.created_at,
    };
    if (!accountId) {
      out.push({ ...base, id: `xfer-${t.id}`, type: 'out', neutral: true, accountId: t.from_account_id, accountName: fromLabel, accountInstitution: from.institution });
    } else if (accountId === t.from_account_id) {
      out.push({ ...base, id: `xfer-${t.id}`, type: 'out', accountId: t.from_account_id, accountName: fromLabel, accountInstitution: from.institution });
    } else if (accountId === t.to_account_id) {
      // The receiving account's statement names where the money came from.
      out.push({ ...base, title: plain ? `Transfer from ${fromLabel}` : base.title, id: `xfer-${t.id}`, type: 'in', accountId: t.to_account_id, accountName: toLabel, accountInstitution: to.institution });
    }
  }
  return out;
}

/** Whether a transfer between two of your accounts can be saved, and if not, why. */
export function transferProblem(input: { amount: number; fromId: string | null; toId: string | null }): string | null {
  if (!input.fromId) return 'Pick the account the money comes from.';
  if (!input.toId) return 'Pick the account it goes to.';
  if (input.fromId === input.toId) return 'Pick two different accounts.';
  if (!Number.isFinite(input.amount) || input.amount <= 0) return 'Enter how much to move.';
  return null;
}
