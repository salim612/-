import { Customer, CustomerBalanceSummary } from '../types/ledger';

export type CustomerTrustLevel = 'gold' | 'steady' | 'attention' | 'new';

export interface CustomerTrustBadge {
  level: CustomerTrustLevel;
  labelBn: string;
  labelEn: string;
  icon: string;
  textClass: string;
}

export function evaluateCustomerTrust(
  customer: Customer,
  balance: CustomerBalanceSummary | undefined,
  todayYmd: string
): CustomerTrustBadge {
  const baki = balance?.bakiPoisha ?? 0;
  const advance = balance?.advancePoisha ?? 0;
  const totalBaki = balance?.totalBakiPoisha ?? 0;
  const totalJoma = balance?.totalJomaPoisha ?? 0;
  const bakiCount = balance?.bakiCount ?? 0;
  const jomaCount = balance?.jomaCount ?? 0;

  if (bakiCount === 0 && jomaCount === 0) {
    return {
      level: 'new',
      labelBn: 'নতুন খাতা',
      labelEn: 'New Ledger',
      icon: '•',
      textClass: 'text-[var(--text-muted)]',
    };
  }

  const isDueDatePast = Boolean(customer.dueDate && baki > 0 && customer.dueDate < todayYmd);
  const lowRepaymentRatio =
    baki > 0 && bakiCount >= 3 && totalBaki > 0 && totalJoma < totalBaki * 0.25;

  if (isDueDatePast || lowRepaymentRatio) {
    return {
      level: 'attention',
      labelBn: 'তাগাদা দরকার ⏰',
      labelEn: 'Needs Reminder ⏰',
      icon: '⏰',
      textClass: 'text-[var(--warn-text)]',
    };
  }

  const hasClearedAll = baki === 0 && totalJoma > 0;
  const strongRepayment =
    jomaCount >= 2 && totalBaki > 0 && totalJoma >= totalBaki * 0.65;

  if (advance > 0 || hasClearedAll || strongRepayment) {
    return {
      level: 'gold',
      labelBn: 'সোনালী গ্রাহক 👑',
      labelEn: 'Gold Customer 👑',
      icon: '👑',
      textClass: 'text-amber-600 dark:text-amber-400',
    };
  }

  return {
    level: 'steady',
    labelBn: 'বিশ্বস্ত গ্রাহক ⭐',
    labelEn: 'Trusted ⭐',
    icon: '⭐',
    textClass: 'text-[var(--paid-text)]',
  };
}
