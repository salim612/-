import {
  Customer,
  CustomerBalanceSummary,
  DashboardMetrics,
  Transaction,
  TransactionType,
} from '../types/ledger';

/**
 * Pure deterministic accounting engine in integer Poisha.
 * Rules:
 * - Cancelled transactions are ignored from balance calculations (kept in history/audit).
 * - Transactions are replayed chronologically (transactionDate ASC, createdTimestamp ASC, id ASC).
 * - BAKI increases receivable; if advance exists, advance is adjusted first.
 * - JOMA reduces receivable; excess payment becomes advance.
 * - Balances are strictly non-negative integers.
 */
export function computeCustomerBalance(
  customerId: string,
  allTransactions: Transaction[]
): CustomerBalanceSummary {
  const customerTxns = allTransactions
    .filter((t) => t.customerId === customerId && t.status !== 'CANCELLED')
    .sort((a, b) => {
      if (a.transactionDate !== b.transactionDate) {
        return a.transactionDate.localeCompare(b.transactionDate);
      }
      if (a.createdTimestamp !== b.createdTimestamp) {
        return a.createdTimestamp.localeCompare(b.createdTimestamp);
      }
      return a.id.localeCompare(b.id);
    });

  let bakiPoisha = 0;
  let advancePoisha = 0;
  let totalBakiPoisha = 0;
  let totalJomaPoisha = 0;
  let bakiCount = 0;
  let jomaCount = 0;
  let lastTransactionDate: string | null = null;
  let lastTransactionTimestamp: string | null = null;

  for (const txn of customerTxns) {
    const amount = Math.max(0, Math.trunc(txn.amountPoisha));
    if (txn.type === 'BAKI') {
      totalBakiPoisha += amount;
      bakiCount += 1;
      if (advancePoisha > 0) {
        if (advancePoisha >= amount) {
          advancePoisha -= amount;
        } else {
          const remainingBaki = amount - advancePoisha;
          advancePoisha = 0;
          bakiPoisha += remainingBaki;
        }
      } else {
        bakiPoisha += amount;
      }
    } else if (txn.type === 'JOMA') {
      totalJomaPoisha += amount;
      jomaCount += 1;
      if (bakiPoisha > 0) {
        if (bakiPoisha >= amount) {
          bakiPoisha -= amount;
        } else {
          const excess = amount - bakiPoisha;
          bakiPoisha = 0;
          advancePoisha += excess;
        }
      } else {
        advancePoisha += amount;
      }
    }

    if (
      !lastTransactionDate ||
      txn.transactionDate > lastTransactionDate ||
      (txn.transactionDate === lastTransactionDate &&
        txn.createdTimestamp > (lastTransactionTimestamp ?? ''))
    ) {
      lastTransactionDate = txn.transactionDate;
      lastTransactionTimestamp = txn.createdTimestamp;
    }
  }

  return {
    customerId,
    bakiPoisha: Math.max(0, bakiPoisha),
    advancePoisha: Math.max(0, advancePoisha),
    totalBakiPoisha,
    totalJomaPoisha,
    bakiCount,
    jomaCount,
    lastTransactionDate,
    lastTransactionTimestamp,
  };
}

/**
 * Calculates preview of new Baki & Advance before saving a new transaction.
 */
export function previewTransactionImpact(
  currentBakiPoisha: number,
  currentAdvancePoisha: number,
  type: TransactionType,
  amountPoisha: number
): { newBakiPoisha: number; newAdvancePoisha: number } {
  const safeAmount = Math.max(0, Math.trunc(amountPoisha));
  let baki = Math.max(0, Math.trunc(currentBakiPoisha));
  let advance = Math.max(0, Math.trunc(currentAdvancePoisha));

  if (type === 'BAKI') {
    if (advance > 0) {
      if (advance >= safeAmount) {
        advance -= safeAmount;
      } else {
        baki += safeAmount - advance;
        advance = 0;
      }
    } else {
      baki += safeAmount;
    }
  } else {
    if (baki > 0) {
      if (baki >= safeAmount) {
        baki -= safeAmount;
      } else {
        advance += safeAmount - baki;
        baki = 0;
      }
    } else {
      advance += safeAmount;
    }
  }

  return { newBakiPoisha: baki, newAdvancePoisha: advance };
}

export function computeAllCustomerBalances(
  customers: Customer[],
  transactions: Transaction[]
): Map<string, CustomerBalanceSummary> {
  const grouped = new Map<string, Transaction[]>();
  for (const txn of transactions) {
    const arr = grouped.get(txn.customerId);
    if (arr) {
      arr.push(txn);
    } else {
      grouped.set(txn.customerId, [txn]);
    }
  }

  const result = new Map<string, CustomerBalanceSummary>();
  for (const customer of customers) {
    result.set(
      customer.id,
      computeCustomerBalance(customer.id, grouped.get(customer.id) ?? [])
    );
  }
  return result;
}

export function computeDashboardMetrics(
  customers: Customer[],
  transactions: Transaction[],
  todayYmd: string
): DashboardMetrics {
  const activeCustomers = customers.filter((c) => !c.archived);
  const archivedCustomers = customers.filter((c) => c.archived).length;
  const balances = computeAllCustomerBalances(customers, transactions);

  let totalReceivablePoisha = 0;
  let totalAdvancePoisha = 0;
  for (const customer of customers) {
    const bal = balances.get(customer.id);
    if (bal) {
      totalReceivablePoisha += bal.bakiPoisha;
      totalAdvancePoisha += bal.advancePoisha;
    }
  }

  let totalCollectedPoisha = 0;
  let todayBakiPoisha = 0;
  let todayJomaPoisha = 0;
  let todayTransactionCount = 0;

  for (const txn of transactions) {
    if (txn.status === 'CANCELLED') continue;
    if (txn.type === 'JOMA') {
      totalCollectedPoisha += txn.amountPoisha;
    }
    if (txn.transactionDate === todayYmd) {
      todayTransactionCount += 1;
      if (txn.type === 'BAKI') {
        todayBakiPoisha += txn.amountPoisha;
      } else {
        todayJomaPoisha += txn.amountPoisha;
      }
    }
  }

  return {
    totalReceivablePoisha,
    totalCollectedPoisha,
    totalAdvancePoisha,
    totalCustomers: activeCustomers.length,
    archivedCustomers,
    todayBakiPoisha,
    todayJomaPoisha,
    todayTransactionCount,
  };
}
