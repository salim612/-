import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Download, FileText } from 'lucide-react';
import { Customer, CustomerBalanceSummary, Transaction } from '../types/ledger';
import { exportReportPdf } from '../utils/exportReports';
import {
  formatBanglaDate,
  formatBanglaTime,
  formatDigits,
  formatTaka,
  getBanglaMonthName,
  getTodayYmd,
} from '../utils/formatters';
import { useLanguage } from '../utils/i18n';

export type ReportMode = 'weekly' | 'monthly' | 'all' | 'daily';

interface ReportsViewProps {
  shopName: string;
  ownerPhone?: string;
  ownerPhotoDataUrl?: string;
  customersMap: Map<string, Customer>;
  balancesMap: Map<string, CustomerBalanceSummary>;
  transactions: Transaction[];
  initialMode?: ReportMode;
  onBack?: () => void;
  onSelectTransaction: (txn: Transaction) => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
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

export const ReportsView: React.FC<ReportsViewProps> = ({
  shopName,
  ownerPhone,
  ownerPhotoDataUrl,
  customersMap,
  balancesMap,
  transactions,
  initialMode = 'weekly',
  onBack,
  onSelectTransaction,
  onNotify,
}) => {
  const { t } = useLanguage();
  const todayYmd = getTodayYmd();
  const [mode, setMode] = useState<ReportMode>(initialMode);
  const [dailyDate, setDailyDate] = useState(todayYmd);
  const [monthVal, setMonthVal] = useState(Number(todayYmd.slice(5, 7))); // 1..12
  const [yearVal, setYearVal] = useState(Number(todayYmd.slice(0, 4)));

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const filteredData = useMemo(() => {
    let list: Transaction[] = [];
    let title = '';
    let subtitle = '';

    if (mode === 'weekly') {
      const weekStart = shiftYmd(todayYmd, -6);
      list = transactions.filter(
        (tx) => tx.transactionDate >= weekStart && tx.transactionDate <= todayYmd
      );
      title = t('সাপ্তাহিক হিসাব', 'Weekly Report');
      subtitle = `${formatBanglaDate(weekStart)} – ${formatBanglaDate(todayYmd)}`;
    } else if (mode === 'monthly') {
      const ym = `${yearVal}-${String(monthVal).padStart(2, '0')}`;
      list = transactions.filter((tx) => tx.transactionDate.startsWith(ym));
      title = t('মাসিক হিসাব', 'Monthly Report');
      subtitle = `${getBanglaMonthName(monthVal - 1)} ${formatDigits(yearVal)}`;
    } else if (mode === 'all') {
      list = transactions;
      title = t('সকল হিসাব', 'All Accounts Report');
      subtitle = t('সর্বমোট লেনদেনের বিবরণ', 'Complete transaction history');
    } else {
      list = transactions.filter((tx) => tx.transactionDate === dailyDate);
      title = t('দৈনিক রিপোর্ট', 'Daily Report');
      subtitle = formatBanglaDate(dailyDate, true);
    }

    const sorted = [...list].sort((a, b) => {
      if (a.transactionDate !== b.transactionDate) {
        return b.transactionDate.localeCompare(a.transactionDate);
      }
      return b.createdTimestamp.localeCompare(a.createdTimestamp);
    });

    let bakiPoisha = 0;
    let jomaPoisha = 0;
    let activeCount = 0;

    for (const tx of sorted) {
      if (tx.status === 'CANCELLED') continue;
      activeCount += 1;
      if (tx.type === 'BAKI') bakiPoisha += tx.amountPoisha;
      else jomaPoisha += tx.amountPoisha;
    }

    const netChangePoisha = bakiPoisha - jomaPoisha;

    let totalReceivablePoisha = 0;
    let totalAdvancePoisha = 0;
    for (const bal of balancesMap.values()) {
      totalReceivablePoisha += bal.bakiPoisha;
      totalAdvancePoisha += bal.advancePoisha;
    }

    return {
      list: sorted,
      title,
      subtitle,
      bakiPoisha,
      jomaPoisha,
      activeCount,
      netChangePoisha,
      totalReceivablePoisha,
      totalAdvancePoisha,
    };
  }, [
    mode,
    transactions,
    todayYmd,
    dailyDate,
    monthVal,
    yearVal,
    balancesMap,
    t,
  ]);

  const summaryRows = useMemo(() => {
    const netLabel =
      filteredData.netChangePoisha >= 0
        ? `+ ${formatTaka(filteredData.netChangePoisha)} (${t('পাওনা বৃদ্ধি', 'Due Increased')})`
        : `- ${formatTaka(Math.abs(filteredData.netChangePoisha))} (${t('আদায় বেশি', 'Net Collected')})`;
    const rows: Array<{ label: string; value: string; valueClass?: string }> = [
      {
        label: t('মোট বাকি', 'Total Due'),
        value: formatTaka(filteredData.bakiPoisha),
        valueClass: 'text-[var(--due-text)]',
      },
      {
        label: t('মোট জমা', 'Total Paid'),
        value: formatTaka(filteredData.jomaPoisha),
        valueClass: 'text-[var(--paid-text)]',
      },
      {
        label: t('সক্রিয় লেনদেন', 'Active Entries'),
        value: `${formatDigits(filteredData.activeCount)}${t('টি', '')}`,
      },
      {
        label: t('নেট পরিবর্তন', 'Net Change'),
        value: netLabel,
        valueClass:
          filteredData.netChangePoisha >= 0
            ? 'text-[var(--due-text)]'
            : 'text-[var(--paid-text)]',
      },
    ];
    if (mode === 'monthly' || mode === 'all') {
      rows.push(
        {
          label: t('মোট পাওনা', 'Total Receivable'),
          value: formatTaka(filteredData.totalReceivablePoisha),
          valueClass: 'text-[var(--due-text)]',
        },
        {
          label: t('মোট অগ্রিম', 'Total Advance'),
          value: formatTaka(filteredData.totalAdvancePoisha),
          valueClass: 'text-[var(--advance-text)]',
        }
      );
    }
    return rows;
  }, [filteredData, mode, t]);

  const handleExportPdf = () => {
    const res = exportReportPdf({
      title: filteredData.title,
      subtitle: filteredData.subtitle,
      shopName,
      ownerPhone,
      ownerPhotoDataUrl,
      transactions: filteredData.list,
      customersMap,
      summaryRows: summaryRows.map(({ label, value }) => ({ label, value })),
    });
    if (res.ok) {
      onNotify(
        'success',
        t(
          'বাংলা ফন্টসহ PDF প্রিন্ট/সেভ ডায়ালগ খোলা হয়েছে।',
          'PDF print/save dialog opened.'
        )
      );
    } else {
      onNotify('error', res.error ?? t('PDF তৈরি করা যায়নি।', 'Could not generate PDF.'));
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Export Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('হোমে ফিরুন', 'Back to Home')}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-main)] shrink-0 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-[var(--text-main)] truncate">
              {t('রিপোর্ট ও বিশ্লেষণ', 'Reports & Analytics')}
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
              {filteredData.title} · {filteredData.subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportPdf}
            className="min-h-[44px] px-4 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-xs font-bold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileText className="w-4 h-4" /> PDF Export
          </button>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="relative grid grid-cols-4 p-1 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/4)] rounded-xl bg-[var(--surface-sub)] border border-[var(--paid-border)] transition-transform duration-200 ease-out ${
            mode === 'weekly'
              ? 'translate-x-0'
              : mode === 'monthly'
              ? 'translate-x-full'
              : mode === 'all'
              ? 'translate-x-[200%]'
              : 'translate-x-[300%]'
          }`}
        />
        {(
          [
            { id: 'weekly', label: t('সাপ্তাহিক', 'Weekly') },
            { id: 'monthly', label: t('মাসিক', 'Monthly') },
            { id: 'all', label: t('সকল হিসাব', 'All') },
            { id: 'daily', label: t('দৈনিক', 'Daily') },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMode(tab.id)}
            className={`relative z-10 px-2 py-2.5 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              mode === tab.id
                ? 'text-[var(--paid-text)]'
                : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Mode Controls */}
      {(mode === 'daily' || mode === 'monthly') && (
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-4 flex flex-wrap gap-3 items-end">
          {mode === 'daily' && (
            <div className="w-full sm:w-auto">
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('তারিখ নির্বাচন করুন', 'Select Date')}
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="date"
                  max={todayYmd}
                  value={dailyDate}
                  onChange={(e) => setDailyDate(e.target.value)}
                  className="hb-date-input w-full sm:w-auto bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>
            </div>
          )}

          {mode === 'monthly' && (
            <>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('মাস', 'Month')}
                </label>
                <select
                  value={monthVal}
                  onChange={(e) => setMonthVal(Number(e.target.value))}
                  className="bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                >
                  {Array.from({ length: 12 }).map((_, idx) => (
                    <option key={idx + 1} value={idx + 1}>
                      {getBanglaMonthName(idx)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('বছর', 'Year')}
                </label>
                <select
                  value={yearVal}
                  onChange={(e) => setYearVal(Number(e.target.value))}
                  className="bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                >
                  {[2024, 2025, 2026, 2027].map((y) => (
                    <option key={y} value={y}>
                      {formatDigits(y)}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
        </div>
      )}

      {/* Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {summaryRows.map((item, idx) => (
          <div
            key={item.label}
            style={{ animationDelay: `${idx * 35}ms` }}
            className="stagger-item bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-4"
          >
            <div className="text-xs font-medium text-[var(--text-body)]">{item.label}</div>
            <div
              className={`text-lg sm:text-xl font-bold tabular-nums mt-1 ${
                item.valueClass ?? 'text-[var(--text-main)]'
              }`}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* Transactions Table / List */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-[var(--text-main)]">
            {t('লেনদেনের তালিকা', 'Transactions')}
          </h2>
          <span className="text-xs text-[var(--text-muted)] flex items-center gap-1">
            <Download className="w-3.5 h-3.5" />
            {t('মোট', 'Total')} {formatDigits(filteredData.list.length)}
            {t('টি এন্ট্রি', ' entries')}
          </span>
        </div>

        {filteredData.list.length === 0 ? (
          <div className="py-10 text-center text-sm text-[var(--text-muted)]">
            {t(
              'নির্বাচিত সময়ের জন্য কোনো লেনদেন পাওয়া যায়নি।',
              'No transactions found for the selected period.'
            )}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {filteredData.list.map((txn) => {
              const customer = customersMap.get(txn.customerId);
              const isBaki = txn.type === 'BAKI';
              const isCancelled = txn.status === 'CANCELLED';
              return (
                <div
                  key={txn.id}
                  onClick={() => onSelectTransaction(txn)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onSelectTransaction(txn);
                  }}
                  className="py-3 px-2 -mx-2 rounded-xl hover:bg-[var(--surface-sub)] flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-sm font-semibold truncate ${
                          isCancelled
                            ? 'text-[var(--text-muted)] line-through'
                            : 'text-[var(--text-main)]'
                        }`}
                      >
                        {customer?.name ?? t('অজানা', 'Unknown')}
                      </span>
                      <span
                        className={`text-xs ${
                          isBaki ? 'text-[var(--due-text)]' : 'text-[var(--paid-text)]'
                        }`}
                      >
                        · {isBaki ? t('বাকি', 'Due') : t('জমা', 'Paid')}
                      </span>
                      {txn.status === 'EDITED' && (
                        <span className="text-[11px] text-[var(--warn-text)]">
                          · {t('সংশোধিত', 'Edited')}
                        </span>
                      )}
                      {isCancelled && (
                        <span className="text-[11px] text-[var(--due-text)]">
                          · {t('বাতিল', 'Cancelled')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">
                      {formatBanglaDate(txn.transactionDate)} ·{' '}
                      {formatBanglaTime(txn.createdTimestamp)}
                      {txn.description ? ` · ${txn.description}` : ''}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div
                      className={`text-base font-bold tabular-nums ${
                        isCancelled
                          ? 'text-[var(--text-muted)] line-through'
                          : isBaki
                          ? 'text-[var(--due-text)]'
                          : 'text-[var(--paid-text)]'
                      }`}
                    >
                      {formatTaka(txn.amountPoisha)}
                    </div>
                    <div className="text-[10px] font-mono-num text-[var(--text-muted)]">
                      {txn.id.slice(0, 12)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
