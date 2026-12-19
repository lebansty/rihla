export interface LedgerLine {
  account: string;
  debitMinor?: number;
  creditMinor?: number;
}

/** A ledger transaction must have at least two lines, non-negative integer amounts, and debits equal to credits. */
export function assertBalanced(lines: LedgerLine[]): void {
  if (lines.length < 2) throw new Error("A ledger transaction needs at least two lines");
  let dr = 0;
  let cr = 0;
  for (const l of lines) {
    const d = l.debitMinor ?? 0;
    const c = l.creditMinor ?? 0;
    if (!Number.isInteger(d) || !Number.isInteger(c) || d < 0 || c < 0) throw new Error("Ledger amounts must be non-negative integers");
    if ((d > 0) === (c > 0)) throw new Error("Each ledger line must be either a debit or a credit");
    dr += d;
    cr += c;
  }
  if (dr !== cr) throw new Error(`Unbalanced ledger transaction: debits ${dr} ≠ credits ${cr}`);
}
