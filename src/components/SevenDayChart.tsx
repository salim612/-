import React, { useMemo, useState } from 'react';
import { BarChart3, ChevronRight } from 'lucide-react';
import { Transaction } from '../types/ledger';
import { formatBanglaDate, formatTaka, getTodayYmd } from '../utils/formatters';
import { useLanguage } from '../utils/i18n';

interface SevenDayChartProps {
  transactions: Transaction[];
  onOpenRecentTransactions?: (selectedYmd?: string) => void;
}

const SHORT_WEEKDAYS_BN = ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
const SHORT_WEEKDAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface DayBucket {
  ymd: string;
  weekday: string;
  bakiPoisha: number;
  jomaPoisha: number;
}

function shiftYmd(ymd: string, deltaDays: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, d || 1);
  date.setDate(date.getDate() + deltaDays);
  const yy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const dd = String(date.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export const SevenDayChart: React.FC<SevenDayChartProps> = ({
  transactions,
  onOpenRecentTransactions,
}) => {
  const { isEn, t } = useLanguage();
  const todayYmd = getTodayYmd();

  const buckets = useMemo<DayBucket[]>(() => {
    const map = new Map<string, { baki: number; joma: number }>();
    const days: string[] = [];
    for (let i = 6; i >= 0; i -= 1) {
      const ymd = shiftYmd(todayYmd, -i);
      days.push(ymd);
      map.set(ymd, { baki: 0, joma: 0 });
    }

    for (const txn of transactions) {
      if (txn.status === 'CANCELLED') continue;
      const entry = map.get(txn.transactionDate);
      if (!entry) continue;
      if (txn.type === 'BAKI') {
        entry.baki += txn.amountPoisha;
      } else {
        entry.joma += txn.amountPoisha;
      }
    }

    const weekdayLabels = isEn ? SHORT_WEEKDAYS_EN : SHORT_WEEKDAYS_BN;
    return days.map((ymd) => {
      const [y, m, d] = ymd.split('-').map(Number);
      const dt = new Date(y, (m || 1) - 1, d || 1);
      const entry = map.get(ymd) ?? { baki: 0, joma: 0 };
      return {
        ymd,
        weekday: ymd === todayYmd ? (isEn ? 'Today' : 'আজ') : weekdayLabels[dt.getDay()] ?? '',
        bakiPoisha: entry.baki,
        jomaPoisha: entry.joma,
      };
    });
  }, [transactions, todayYmd, isEn]);

  const [selectedYmd, setSelectedYmd] = useState<string>(todayYmd);

  const maxPoisha = useMemo(() => {
    let maxVal = 0;
    for (const b of buckets) {
      if (b.bakiPoisha > maxVal) maxVal = b.bakiPoisha;
      if (b.jomaPoisha > maxVal) maxVal = b.jomaPoisha;
    }
    return maxVal;
  }, [buckets]);

  const total7DayBaki = buckets.reduce((acc, b) => acc + b.bakiPoisha, 0);
  const total7DayJoma = buckets.reduce((acc, b) => acc + b.jomaPoisha, 0);

  const selectedBucket =
    buckets.find((b) => b.ymd === selectedYmd) ?? buckets[buckets.length - 1];

  return (
    <div
      role={onOpenRecentTransactions ? 'button' : undefined}
      tabIndex={onOpenRecentTransactions ? 0 : undefined}
      onClick={() => onOpenRecentTransactions?.()}
      onKeyDown={(e) => {
        if (!onOpenRecentTransactions) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpenRecentTransactions();
        }
      }}
      className={`bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-3.5 sm:p-4 space-y-2 transition-colors ${
        onOpenRecentTransactions
          ? 'hover:border-[var(--paid-border)] cursor-pointer'
          : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          <h2 className="text-base font-bold text-[var(--text-main)] truncate">
            {t('গত ৭ দিনের বাকি বনাম জমা', 'Last 7 Days: Due vs Paid')}
          </h2>
        </div>

        {onOpenRecentTransactions && (
          <span className="text-[11px] font-medium text-[var(--accent-text)] flex items-center gap-0.5 shrink-0">
            {t('সাম্প্রতিক হিসাব দেখুন', 'View recent entries')}
            <ChevronRight className="w-3.5 h-3.5" />
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs">
        <span className="inline-flex items-center gap-1.5 text-[var(--text-body)]">
          <span className="w-2.5 h-2.5 rounded-sm bg-[var(--due-bg)]" />
          {t('বাকি:', 'Due:')}{' '}
          <strong className="text-[var(--due-text)] tabular-nums">{formatTaka(total7DayBaki)}</strong>
        </span>
        <span className="inline-flex items-center gap-1.5 text-[var(--text-body)]">
          <span className="w-2.5 h-2.5 rounded-sm bg-[var(--paid-bg)]" />
          {t('জমা:', 'Paid:')}{' '}
          <strong className="text-[var(--paid-text)] tabular-nums">{formatTaka(total7DayJoma)}</strong>
        </span>
      </div>

      {/* Interactive Chart Bars */}
      <div className="grid grid-cols-7 gap-1.5 items-end h-20 sm:h-24 pt-1">
        {buckets.map((day) => {
          const bakiPct =
            maxPoisha > 0 && day.bakiPoisha > 0
              ? Math.max(8, Math.round((day.bakiPoisha / maxPoisha) * 100))
              : 0;
          const jomaPct =
            maxPoisha > 0 && day.jomaPoisha > 0
              ? Math.max(8, Math.round((day.jomaPoisha / maxPoisha) * 100))
              : 0;
          const isSelected = selectedBucket.ymd === day.ymd;

          return (
            <button
              key={day.ymd}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedYmd(day.ymd);
                onOpenRecentTransactions?.(day.ymd);
              }}
              aria-label={`${formatBanglaDate(day.ymd)}: ${t('বাকি', 'Due')} ${formatTaka(day.bakiPoisha)}, ${t('জমা', 'Paid')} ${formatTaka(day.jomaPoisha)}`}
              className={`h-full flex flex-col items-center justify-end gap-1 rounded-xl p-1 transition-colors cursor-pointer ${
                isSelected
                  ? 'bg-[var(--surface-sub)] border border-[var(--border-subtle)]'
                  : 'hover:bg-[var(--surface-sub)]/60 border border-transparent'
              }`}
            >
              <div className="w-full flex-1 flex items-end justify-center gap-1">
                <div
                  style={{ height: `${bakiPct}%` }}
                  className={`w-2 sm:w-2.5 rounded-t-md transition-all ${
                    day.bakiPoisha > 0 ? 'bg-[var(--due-bg)]' : 'bg-[var(--border-subtle)]/60 min-h-[3px]'
                  }`}
                />
                <div
                  style={{ height: `${jomaPct}%` }}
                  className={`w-2 sm:w-2.5 rounded-t-md transition-all ${
                    day.jomaPoisha > 0 ? 'bg-[var(--paid-bg)]' : 'bg-[var(--border-subtle)]/60 min-h-[3px]'
                  }`}
                />
              </div>
              <span
                className={`text-[10px] sm:text-[11px] font-medium whitespace-nowrap ${
                  isSelected ? 'text-[var(--text-main)]' : 'text-[var(--text-muted)]'
                }`}
              >
                {day.weekday}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
