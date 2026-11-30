'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import { formatHumanDate } from '@/lib/format-date';
import { cents, format } from '@/server/finance/money';
import { BALANCE_ACCOUNT_KINDS, type BalanceAccountKind, isDebt } from '@/server/finance/net-worth';
import { addBalanceAccountAction, saveBalancesAction } from './actions';

export interface BalanceRow {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  readonly latest: {
    readonly asOfDate: string;
    readonly balanceCents: number;
    readonly fromStatement: boolean;
  } | null;
}

const TYPE_LABELS: Readonly<Record<string, string>> = {
  checking: 'Checking',
  savings: 'Savings',
  credit_card: 'Credit card',
  brokerage: 'Investments',
  property: 'Property',
  loan: 'Loan',
};

/**
 * Type this month's balances in one go. Only the fields you fill are saved —
 * a blank one keeps the account's last balance, which carries forward. Debts
 * (card, mortgage) are typed as the amount OWED, the way the lender shows it.
 *
 * Checking fills itself from each imported statement's closing balance, so it
 * usually needs nothing here; the card export states no balance, so the card
 * does.
 */
export function BalancesForm({
  rows,
  today,
}: {
  readonly rows: readonly BalanceRow[];
  readonly today: string;
}): React.ReactElement {
  const router = useRouter();
  const [asOfDate, setAsOfDate] = useState(today);
  const [values, setValues] = useState<Record<string, string>>({});
  const [newName, setNewName] = useState('');
  const [newKind, setNewKind] = useState<BalanceAccountKind>('savings');
  const [pending, startTransition] = useTransition();

  const filled = Object.values(values).some((value) => value.trim() !== '');

  function save(): void {
    startTransition(async () => {
      const result = await saveBalancesAction(
        asOfDate,
        rows.map((row) => ({ accountId: row.id, balance: values[row.id] ?? '' })),
      );
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success('Balances saved');
      setValues({});
      router.refresh();
    });
  }

  function addAccount(): void {
    startTransition(async () => {
      const result = await addBalanceAccountAction(newName, newKind);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${newName.trim()} added`);
      setNewName('');
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground block text-xs">Balances as of</span>
          <Input
            type="date"
            value={asOfDate}
            max={today}
            onChange={(event) => setAsOfDate(event.target.value)}
            className="h-9 w-44"
            aria-label="Balances as of"
          />
        </label>
        <Button onClick={save} disabled={pending || !filled || asOfDate === ''}>
          Save balances
        </Button>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Account</TableHead>
            <TableHead className="text-right">Last balance</TableHead>
            <TableHead>New balance</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <div>{row.name}</div>
                <div className="text-muted-foreground text-xs">
                  {TYPE_LABELS[row.type] ?? row.type}
                  {isDebt(row.type) ? ' · amount owed' : ''}
                </div>
              </TableCell>
              <TableCell className="text-right whitespace-nowrap">
                {row.latest ? (
                  <>
                    <div className="tabular">{format(cents(row.latest.balanceCents))}</div>
                    <div className="text-muted-foreground text-xs">
                      {row.latest.fromStatement ? 'From statement, ' : ''}
                      {formatHumanDate(row.latest.asOfDate)}
                    </div>
                  </>
                ) : (
                  <span className="text-muted-foreground text-sm">None yet</span>
                )}
              </TableCell>
              <TableCell>
                <Input
                  inputMode="decimal"
                  placeholder="Unchanged"
                  value={values[row.id] ?? ''}
                  onChange={(event) =>
                    setValues((prev) => ({ ...prev, [row.id]: event.target.value }))
                  }
                  aria-label={`New balance for ${row.name}`}
                  className="h-9 w-40"
                />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <div className="flex flex-wrap items-end gap-3 border-t pt-4">
        <label className="space-y-1 text-sm">
          <span className="text-muted-foreground block text-xs">Add an account</span>
          <Input
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="e.g. Fidelity, House"
            className="h-9 w-56"
            aria-label="New account name"
          />
        </label>
        <Select value={newKind} onValueChange={(value) => setNewKind(value as BalanceAccountKind)}>
          <SelectTrigger aria-label="New account kind" className="h-9 w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(BALANCE_ACCOUNT_KINDS) as BalanceAccountKind[]).map((kind) => (
              <SelectItem key={kind} value={kind}>
                {BALANCE_ACCOUNT_KINDS[kind].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button variant="outline" onClick={addAccount} disabled={pending || newName.trim() === ''}>
          Add account
        </Button>
      </div>
    </div>
  );
}
