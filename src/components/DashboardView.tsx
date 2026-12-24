import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  Camera,
  Check,
  ChevronRight,
  Copy,
  MessageCircle,
  Pencil,
  Phone,
  Store,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  Customer,
  CustomerBalanceSummary,
  DashboardMetrics,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { registerBackHandler } from '../utils/backNavigation';
import {
  formatBanglaDate,
  formatBanglaTime,
  formatDigits,
  formatTaka,
  getTodayYmd,
  toEnglishDigits,
} from '../utils/formatters';
import { useLanguage } from '../utils/i18n';
import { compressProfilePhoto, isSafeAvatarDataUrl } from '../utils/imageUpload';
import { AnimatedNumber } from './AnimatedNumber';
import { CustomerAvatar } from './CustomerAvatar';
import { SevenDayChart } from './SevenDayChart';

function normalizeBdPhoneForWa(rawPhone: string): string {
  const digits = toEnglishDigits(rawPhone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

interface DashboardViewProps {
  shopName: string;
  ownerName?: string;
  ownerPhone?: string;
  ownerPhotoUrl?: string;
  metrics: DashboardMetrics;
  allTransactions: Transaction[];
  customersMap: Map<string, Customer>;
  balancesMap: Map<string, CustomerBalanceSummary>;
  onOpenCustomers: () => void;
  onOpenDueCustomers: () => void;
  onOpenCustomer: (customerId: string) => void;
  onSelectTransaction: (txn: Transaction) => void;
  onSaveProfile?: (profile: {
    shopName: string;
    ownerName: string;
    ownerPhone: string;
    ownerPhotoDataUrl: string;
  }) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'warning', text: string) => void;
}

interface TodayCustomerBreakdownItem {
  customerId: string;
  customer: Customer | undefined;
  totalPoisha: number;
  entries: Transaction[];
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  shopName,
  ownerName,
  ownerPhone,
  ownerPhotoUrl,
  metrics,
  allTransactions,
  customersMap,
  balancesMap,
  onOpenCustomers,
  onOpenDueCustomers,
  onOpenCustomer,
  onSelectTransaction,
  onSaveProfile,
  onNotify,
}) => {
  const { isEn, t } = useLanguage();
  const todayYmd = getTodayYmd();
  const [todayModalType, setTodayModalType] = useState<TransactionType | null>(null);
  const [recentModalOpen, setRecentModalOpen] = useState(false);
  const [recentFilterYmd, setRecentFilterYmd] = useState<string>('ALL');
  const [profileOpen, setProfileOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [phoneCopied, setPhoneCopied] = useState(false);

  const [shopNameInput, setShopNameInput] = useState(shopName);
  const [ownerNameInput, setOwnerNameInput] = useState(ownerName || '');
  const [ownerPhoneInput, setOwnerPhoneInput] = useState(ownerPhone || '');
  const [ownerPhotoInput, setOwnerPhotoInput] = useState(ownerPhotoUrl || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const profilePhotoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setShopNameInput(shopName);
    setOwnerNameInput(ownerName || '');
    setOwnerPhoneInput(ownerPhone || '');
    setOwnerPhotoInput(ownerPhotoUrl || '');
  }, [shopName, ownerName, ownerPhone, ownerPhotoUrl]);

  useEffect(() => {
    if (!todayModalType && !recentModalOpen && !profileOpen) return;
    return registerBackHandler(() => {
      if (profileOpen) {
        if (editingProfile) {
          setEditingProfile(false);
          return true;
        }
        setProfileOpen(false);
        return true;
      }
      if (recentModalOpen) {
        setRecentModalOpen(false);
        return true;
      }
      if (todayModalType) {
        setTodayModalType(null);
        return true;
      }
      return false;
    });
  }, [todayModalType, recentModalOpen, profileOpen, editingProfile]);

  const dueCustomersCount = useMemo(() => {
    let count = 0;
    for (const c of customersMap.values()) {
      if (c.archived) continue;
      if ((balancesMap.get(c.id)?.bakiPoisha ?? 0) > 0) {
        count += 1;
      }
    }
    return count;
  }, [customersMap, balancesMap]);

  const collectionStats = useMemo(() => {
    const todayTotal = metrics.todayBakiPoisha + metrics.todayJomaPoisha;
    if (todayTotal > 0) {
      return {
        isToday: true,
        ratePct: Math.min(100, Math.round((metrics.todayJomaPoisha / todayTotal) * 100)),
        labelBn: 'আজকের আদায়ের হার',
        labelEn: "Today's Collection Rate",
      };
    }
    let totalBaki = 0;
    let totalJoma = 0;
    for (const bal of balancesMap.values()) {
      totalBaki += bal.totalBakiPoisha;
      totalJoma += bal.totalJomaPoisha;
    }
    const overallDenom = Math.max(totalBaki, totalJoma);
    const ratePct =
      overallDenom > 0 ? Math.min(100, Math.round((totalJoma / overallDenom) * 100)) : 0;
    return {
      isToday: false,
      ratePct,
      labelBn: 'মোট আদায়ের হার',
      labelEn: 'Overall Collection Rate',
    };
  }, [metrics.todayBakiPoisha, metrics.todayJomaPoisha, balancesMap]);

  const dueReminders = useMemo(() => {
    const list: Array<{
      customer: Customer;
      bakiPoisha: number;
      isOverdue: boolean;
    }> = [];
    for (const c of customersMap.values()) {
      if (c.archived || !c.dueDate) continue;
      const baki = balancesMap.get(c.id)?.bakiPoisha ?? 0;
      if (baki > 0 && c.dueDate <= todayYmd) {
        list.push({
          customer: c,
          bakiPoisha: baki,
          isOverdue: c.dueDate < todayYmd,
        });
      }
    }
    return list.sort((a, b) => (a.customer.dueDate || '').localeCompare(b.customer.dueDate || ''));
  }, [customersMap, balancesMap, todayYmd]);

  const { todayBakiList, todayJomaList } = useMemo(() => {
    const buildGrouped = (type: TransactionType): TodayCustomerBreakdownItem[] => {
      const grouped = new Map<string, TodayCustomerBreakdownItem>();
      for (const txn of allTransactions) {
        if (txn.status === 'CANCELLED') continue;
        if (txn.transactionDate !== todayYmd || txn.type !== type) continue;
        const existing = grouped.get(txn.customerId);
        if (existing) {
          existing.totalPoisha += txn.amountPoisha;
          existing.entries.push(txn);
        } else {
          grouped.set(txn.customerId, {
            customerId: txn.customerId,
            customer: customersMap.get(txn.customerId),
            totalPoisha: txn.amountPoisha,
            entries: [txn],
          });
        }
      }
      return Array.from(grouped.values())
        .map((item) => ({
          ...item,
          entries: [...item.entries].sort((a, b) =>
            b.createdTimestamp.localeCompare(a.createdTimestamp)
          ),
        }))
        .sort((a, b) => b.totalPoisha - a.totalPoisha);
    };

    return {
      todayBakiList: buildGrouped('BAKI'),
      todayJomaList: buildGrouped('JOMA'),
    };
  }, [allTransactions, customersMap, todayYmd]);

  const sevenDayFilters = useMemo(() => {
    const weekdays = isEn
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['রবি', 'সোম', 'মঙ্গল', 'বুধ', 'বৃহঃ', 'শুক্র', 'শনি'];
    const [y, m, d] = todayYmd.split('-').map(Number);
    const base = new Date(y, (m || 1) - 1, d || 1);
    const items: Array<{ ymd: string; label: string }> = [];
    for (let i = 0; i < 7; i += 1) {
      const dt = new Date(base);
      dt.setDate(base.getDate() - i);
      const yy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      const ymd = `${yy}-${mm}-${dd}`;
      items.push({
        ymd,
        label: i === 0 ? t('আজ', 'Today') : weekdays[dt.getDay()] ?? '',
      });
    }
    return items;
  }, [todayYmd, isEn, t]);

  const recentModalData = useMemo(() => {
    const sorted = [...allTransactions].sort((a, b) => {
      if (a.transactionDate !== b.transactionDate) {
        return b.transactionDate.localeCompare(a.transactionDate);
      }
      return b.createdTimestamp.localeCompare(a.createdTimestamp);
    });

    const filtered =
      recentFilterYmd === 'ALL'
        ? sorted.slice(0, 30)
        : sorted.filter((tx) => tx.transactionDate === recentFilterYmd);

    let bakiPoisha = 0;
    let jomaPoisha = 0;
    for (const tx of filtered) {
      if (tx.status === 'CANCELLED') continue;
      if (tx.type === 'BAKI') bakiPoisha += tx.amountPoisha;
      else jomaPoisha += tx.amountPoisha;
    }

    return {
      list: filtered,
      bakiPoisha,
      jomaPoisha,
    };
  }, [allTransactions, recentFilterYmd]);

  const displayShopName = shopName || t('হিসাব বন্ধু', 'HisabBondhu');
  const displayOwnerName = ownerName?.trim();

  const activeModalList = todayModalType === 'BAKI' ? todayBakiList : todayJomaList;
  const activeModalTotalPoisha =
    todayModalType === 'BAKI' ? metrics.todayBakiPoisha : metrics.todayJomaPoisha;

  const safeOwnerPhoto = isSafeAvatarDataUrl(ownerPhotoUrl) ? ownerPhotoUrl : '/app-logo.png';
  const businessCardText = [
    displayShopName,
    displayOwnerName ? `${t('মালিক', 'Owner')}: ${displayOwnerName}` : '',
    ownerPhone ? `${t('ফোন', 'Phone')}: ${ownerPhone}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopyPhone = async () => {
    if (!ownerPhone) return;
    try {
      await navigator.clipboard.writeText(ownerPhone);
      setPhoneCopied(true);
      window.setTimeout(() => setPhoneCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const openProfileModal = () => {
    setShopNameInput(shopName);
    setOwnerNameInput(ownerName || '');
    setOwnerPhoneInput(ownerPhone || '');
    setOwnerPhotoInput(ownerPhotoUrl || '');
    setEditingProfile(false);
    setProfileOpen(true);
  };

  const closeProfileModal = () => {
    if (savingProfile) return;
    setProfileOpen(false);
    setEditingProfile(false);
  };

  const handleProfilePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onSaveProfile) return;
    try {
      const compressed = await compressProfilePhoto(file);
      setOwnerPhotoInput(compressed);
      await onSaveProfile({
        shopName: shopNameInput.trim() || shopName || 'হিসাব বন্ধু',
        ownerName: ownerNameInput.trim() || ownerName || '',
        ownerPhone: ownerPhoneInput.trim(),
        ownerPhotoDataUrl: compressed,
      });
      onNotify?.(
        'success',
        t('প্রোফাইল ছবি আপডেট করা হয়েছে।', 'Profile photo updated successfully.')
      );
    } catch (err) {
      onNotify?.(
        'error',
        err instanceof Error
          ? err.message
          : t('ছবি আপলোড করা যায়নি।', 'Failed to upload photo.')
      );
    }
  };

  const handleRemoveProfilePhoto = async () => {
    if (!onSaveProfile) return;
    setOwnerPhotoInput('');
    await onSaveProfile({
      shopName: shopNameInput.trim() || shopName || 'হিসাব বন্ধু',
      ownerName: ownerNameInput.trim() || ownerName || '',
      ownerPhone: ownerPhoneInput.trim(),
      ownerPhotoDataUrl: '',
    });
    onNotify?.('success', t('প্রোফাইল ছবি সরানো হয়েছে।', 'Profile photo removed.'));
  };

  const handleSaveProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveProfile) return;
    const cleanShop = shopNameInput.trim() || 'হিসাব বন্ধু';
    const cleanOwner = ownerNameInput.trim() || ownerName || t('ব্যবসা মালিক', 'Shop Owner');
    const cleanPhone = ownerPhoneInput.trim();
    setSavingProfile(true);
    try {
      setShopNameInput(cleanShop);
      setOwnerNameInput(cleanOwner);
      setOwnerPhoneInput(cleanPhone);
      await onSaveProfile({
        shopName: cleanShop,
        ownerName: cleanOwner,
        ownerPhone: cleanPhone,
        ownerPhotoDataUrl: ownerPhotoInput,
      });
      onNotify?.(
        'success',
        t(
          `প্রোফাইল ও দোকানের তথ্য "${cleanShop}" সংরক্ষিত হয়েছে।`,
          `Profile and shop details for "${cleanShop}" saved.`
        )
      );
      setEditingProfile(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleResetShopName = async () => {
    if (!onSaveProfile) return;
    const defaultName = 'হিসাব বন্ধু';
    setShopNameInput(defaultName);
    await onSaveProfile({
      shopName: defaultName,
      ownerName: ownerNameInput.trim() || ownerName || '',
      ownerPhone: ownerPhoneInput.trim(),
      ownerPhotoDataUrl: ownerPhotoInput,
    });
    onNotify?.(
      'success',
      t('অ্যাপের নাম ডিফল্ট নামে ফিরিয়ে আনা হয়েছে।', 'Shop name reset to default.')
    );
  };

  return (
    <div className="min-h-[calc(100dvh-7.5rem)] lg:min-h-0 flex flex-col justify-between gap-3 sm:gap-4 hb-stagger">
      {/* Premium Gradient Banner Card */}
      <button
        type="button"
        data-ripple="paid"
        onClick={openProfileModal}
        aria-label={t('প্রোফাইল দেখুন ও সম্পাদনা করুন', 'View and edit profile')}
        className="press-card relative overflow-hidden w-full bg-[var(--surface-card)] border border-[var(--paid-border)]/75 hover:border-[var(--paid-bg)] rounded-3xl px-4 py-3.5 sm:px-5 sm:py-4 text-left flex items-center justify-between gap-3 cursor-pointer"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-10 -right-10 w-44 h-44 rounded-full bg-[#00D084]/22 blur-2xl"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#35E6A0]/65 to-transparent"
        />

        <div className="relative z-10 flex items-center gap-3.5 min-w-0 flex-1">
          <img
            src={safeOwnerPhoto}
            alt={displayShopName}
            referrerPolicy="no-referrer"
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover ring-2 ring-[var(--paid-bg)]/70 ring-offset-2 ring-offset-[var(--surface-card)] bg-[var(--surface-sub)] shrink-0 shadow-[0_0_20px_rgba(0,208,132,0.26)]"
          />

          <div className="min-w-0 flex-1">
            <h1 className="text-lg sm:text-xl font-bold text-[var(--text-main)] tracking-tight leading-tight truncate">
              {displayShopName}
            </h1>
            <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
              {formatBanglaDate(todayYmd, true)}
            </p>
          </div>
        </div>

        <span
          aria-hidden="true"
          className="relative z-10 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[var(--paid-soft)] border border-[var(--paid-border)] text-[var(--accent-text)] flex items-center justify-center shrink-0"
        >
          <ChevronRight className="w-4 h-4" />
        </span>
      </button>

      {/* Main 2 KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4">
        <button
          type="button"
          data-ripple="due"
          onClick={onOpenDueCustomers}
          className="press-card relative overflow-hidden bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] hover:border-[var(--due-border)] rounded-3xl p-4 sm:p-5 text-left cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -right-8 w-24 h-24 rounded-full bg-[var(--due-bg)]/12 blur-xl"
          />
          <div className="relative z-10 flex items-center justify-between gap-2 mb-2">
            <span className="text-xs sm:text-sm font-medium text-[var(--text-body)]">
              {t('মোট পাওনা', 'Total Due')}
            </span>
            <ArrowUpRight className="w-4 h-4 text-[var(--due-text)] shrink-0" />
          </div>
          <AnimatedNumber
            value={metrics.totalReceivablePoisha}
            formatter={formatTaka}
            className="relative z-10 block text-2xl sm:text-3xl font-bold text-[var(--due-text)] tabular-nums leading-tight"
          />
          <div className="relative z-10 text-xs text-[var(--due-text)] font-medium mt-1.5 flex items-center justify-between gap-1 min-w-0">
            <span className="truncate min-w-0">
              {dueCustomersCount > 0
                ? t(
                    `${formatDigits(dueCustomersCount)} জন বাকি`,
                    `${formatDigits(dueCustomersCount)} owe`
                  )
                : t('কারো বাকি নেই', 'No dues')}
            </span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </div>
        </button>

        <button
          type="button"
          data-ripple="paid"
          onClick={onOpenCustomers}
          className="press-card relative overflow-hidden bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] hover:border-[var(--paid-border)] rounded-3xl p-4 sm:p-5 text-left cursor-pointer"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 -right-8 w-24 h-24 rounded-full bg-[var(--paid-bg)]/14 blur-xl"
          />
          <div className="relative z-10 flex items-center justify-between gap-2 mb-2">
            <span className="text-xs sm:text-sm font-medium text-[var(--text-body)]">
              {t('মোট কাস্টমার', 'Total Customers')}
            </span>
            <Users className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
          </div>
          <div className="relative z-10 text-2xl sm:text-3xl font-bold text-[var(--text-main)] tabular-nums leading-tight">
            <AnimatedNumber
              value={metrics.totalCustomers}
              formatter={(v) => formatDigits(v)}
            />{' '}
            {t('জন', 'Customers')}
          </div>
          <div className="relative z-10 text-xs text-[var(--accent-text)] font-medium mt-1.5 flex items-center justify-between gap-1 min-w-0">
            <span className="truncate min-w-0">{t('তালিকা দেখুন', 'View list')}</span>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </div>
        </button>
      </div>

      {/* আজকের হিসাব */}
      <div className="relative overflow-hidden bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-4 sm:p-5 space-y-3">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#35E6A0]/35 to-transparent"
        />
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-bold text-[var(--text-main)]">
            {t('আজকের হিসাব', "Today's Summary")}
          </h2>
          <span className="text-[11px] sm:text-xs text-[var(--text-muted)]">
            {t('বিস্তারিত দেখতে ট্যাপ করুন', 'Tap to view breakdown')}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            data-ripple="due"
            onClick={() => setTodayModalType('BAKI')}
            className="press-card bg-[var(--due-soft)] hover:brightness-95 dark:hover:brightness-110 border border-[var(--due-border)]/45 rounded-2xl p-3.5 sm:p-4 text-left cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs sm:text-sm font-medium text-[var(--due-text)]">
                {t('আজকের বাকি', "Today's Due")}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--due-text)] shrink-0" />
            </div>
            <AnimatedNumber
              value={metrics.todayBakiPoisha}
              formatter={formatTaka}
              className="block text-xl sm:text-2xl font-bold text-[var(--due-text)] tabular-nums mt-1.5 leading-tight"
            />
            <div className="text-[11px] sm:text-xs text-[var(--text-body)] mt-1">
              {todayBakiList.length > 0
                ? t(
                    `${formatDigits(todayBakiList.length)} জন কাস্টমার`,
                    `${formatDigits(todayBakiList.length)} customers`
                  )
                : t('আজ কোনো বাকি নেই', 'No dues today')}
            </div>
          </button>

          <button
            type="button"
            data-ripple="paid"
            onClick={() => setTodayModalType('JOMA')}
            className="press-card bg-[var(--paid-soft)] hover:brightness-95 dark:hover:brightness-110 border border-[var(--paid-border)]/45 rounded-2xl p-3.5 sm:p-4 text-left cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-xs sm:text-sm font-medium text-[var(--paid-text)]">
                {t('আজকের জমা', "Today's Paid")}
              </span>
              <ChevronRight className="w-4 h-4 text-[var(--paid-text)] shrink-0" />
            </div>
            <AnimatedNumber
              value={metrics.todayJomaPoisha}
              formatter={formatTaka}
              className="block text-xl sm:text-2xl font-bold text-[var(--paid-text)] tabular-nums mt-1.5 leading-tight"
            />
            <div className="text-[11px] sm:text-xs text-[var(--text-body)] mt-1">
              {todayJomaList.length > 0
                ? t(
                    `${formatDigits(todayJomaList.length)} জন কাস্টমার`,
                    `${formatDigits(todayJomaList.length)} customers`
                  )
                : t('আজ কোনো জমা নেই', 'No payments today')}
            </div>
          </button>
        </div>

        {/* Collection Progress Bar */}
        <div className="pt-0.5 space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-body)] font-medium">
              {isEn ? collectionStats.labelEn : collectionStats.labelBn}
            </span>
            <AnimatedNumber
              value={collectionStats.ratePct}
              formatter={(v) => `${formatDigits(v)}%`}
              className="font-bold text-[var(--paid-text)] tabular-nums"
            />
          </div>
          <div className="h-2.5 w-full rounded-full bg-[var(--surface-sub)] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#087F52] via-[#00D084] to-[#35E6A0] shadow-[0_0_12px_rgba(0,208,132,0.4)] transition-all duration-500 ease-out"
              style={{ width: `${collectionStats.ratePct}%` }}
            />
          </div>
        </div>
      </div>

      {/* আজকের তাগাদা (Due Date Reminders) */}
      {dueReminders.length > 0 && (
        <div className="bg-[var(--surface-card)] border border-[var(--warn-border)] rounded-3xl p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock className="w-5 h-5 text-[var(--warn-text)] shrink-0" />
              <h2 className="text-base font-bold text-[var(--text-main)] truncate">
                {t('আজকের তাগাদা', 'Due Payment Reminders')}
              </h2>
            </div>
            <span className="text-xs font-semibold text-[var(--warn-text)] shrink-0">
              {formatDigits(dueReminders.length)} {t('জন', '')}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {dueReminders.slice(0, 6).map(({ customer, bakiPoisha, isOverdue }) => {
              const waPhone = normalizeBdPhoneForWa(customer.phone);
              const reminderMsg = encodeURIComponent(
                isEn
                  ? `Hello ${customer.name}, your current due at ${displayShopName} is ${formatTaka(bakiPoisha)}. Please clear it at your convenience. Thank you.`
                  : `আসসালামু আলাইকুম ${customer.name}, ${displayShopName}-এ আপনার বর্তমান বাকি ${formatTaka(bakiPoisha)}। সুবিধামতো পরিশোধ করার অনুরোধ রইল। ধন্যবাদ।`
              );
              const waHref = waPhone
                ? `https://wa.me/${waPhone}?text=${reminderMsg}`
                : `https://wa.me/?text=${reminderMsg}`;

              return (
                <div
                  key={customer.id}
                  onClick={() => onOpenCustomer(customer.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') onOpenCustomer(customer.id);
                  }}
                  className="p-3 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <CustomerAvatar
                      name={customer.name}
                      photoUrl={customer.photoDataUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-bold text-[var(--text-main)] truncate">
                        {customer.name}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 text-[11px]">
                        <span
                          className={
                            isOverdue
                              ? 'text-[var(--due-text)] font-medium'
                              : 'text-[var(--warn-text)] font-medium'
                          }
                        >
                          {isOverdue
                            ? t(
                                `সময় পেরিয়েছে (${formatBanglaDate(customer.dueDate || '')})`,
                                `Overdue (${formatBanglaDate(customer.dueDate || '')})`
                              )
                            : t('আজ দেওয়ার কথা', 'Due today')}
                        </span>
                        <span className="font-bold text-[var(--due-text)] tabular-nums">
                          · {formatTaka(bakiPoisha)}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {customer.phone && (
                      <a
                        href={`tel:${customer.phone}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`${customer.name} ${t('কল করুন', 'Call')}`}
                        className="w-9 h-9 rounded-lg bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--paid-text)] flex items-center justify-center"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                    )}
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`${customer.name} WhatsApp`}
                      className="w-9 h-9 rounded-lg bg-[var(--paid-soft)] border border-[var(--paid-border)] text-[var(--paid-text)] flex items-center justify-center"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 7-Day Baki vs Joma Chart */}
      <SevenDayChart
        transactions={allTransactions}
        onOpenRecentTransactions={(selectedYmd) => {
          setRecentFilterYmd(selectedYmd ?? 'ALL');
          setRecentModalOpen(true);
        }}
      />

      {/* Today's Baki / Joma Customer Breakdown Modal */}
      {todayModalType && (
        <div
          className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setTodayModalType(null)}
        >
          <div
            className="modal-enter w-full sm:max-w-lg bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[85vh] flex flex-col space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Drag Handle */}
            <div className="w-10 h-1 bg-[var(--border-subtle)] rounded-full mx-auto sm:hidden -mt-1" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[var(--text-main)]">
                  {todayModalType === 'BAKI'
                    ? t('আজকের বাকি হিসাব', "Today's Due Breakdown")
                    : t('আজকের জমা হিসাব', "Today's Paid Breakdown")}
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {formatBanglaDate(todayYmd, true)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTodayModalType(null)}
                aria-label={t('বন্ধ করুন', 'Close')}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Type Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-2xl">
              <button
                type="button"
                onClick={() => setTodayModalType('BAKI')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  todayModalType === 'BAKI'
                    ? 'bg-[var(--surface-card)] text-[var(--due-text)] shadow-sm'
                    : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
                }`}
              >
                {t('আজকের বাকি', "Today's Due")} · {formatTaka(metrics.todayBakiPoisha)}
              </button>
              <button
                type="button"
                onClick={() => setTodayModalType('JOMA')}
                className={`py-2.5 px-3 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  todayModalType === 'JOMA'
                    ? 'bg-[var(--surface-card)] text-[var(--paid-text)] shadow-sm'
                    : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
                }`}
              >
                {t('আজকের জমা', "Today's Paid")} · {formatTaka(metrics.todayJomaPoisha)}
              </button>
            </div>

            {/* Summary Strip */}
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[var(--surface-sub)] text-xs">
              <span className="text-[var(--text-body)]">
                {todayModalType === 'BAKI'
                  ? t(
                      `আজ বাকি নিয়েছেন: ${formatDigits(activeModalList.length)} জন`,
                      `Customers with due today: ${formatDigits(activeModalList.length)}`
                    )
                  : t(
                      `আজ জমা দিয়েছেন: ${formatDigits(activeModalList.length)} জন`,
                      `Customers who paid today: ${formatDigits(activeModalList.length)}`
                    )}
              </span>
              <span
                className={`font-bold tabular-nums text-sm ${
                  todayModalType === 'BAKI' ? 'text-[var(--due-text)]' : 'text-[var(--paid-text)]'
                }`}
              >
                {formatTaka(activeModalTotalPoisha)}
              </span>
            </div>

            {/* Customer List */}
            <div className="overflow-y-auto flex-1 space-y-2.5 pr-0.5">
              {activeModalList.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                  {todayModalType === 'BAKI'
                    ? t('আজকে কোনো কাস্টমার বাকি নেননি।', 'No customer took due today.')
                    : t('আজকে কোনো কাস্টমার টাকা জমা দেননি।', 'No customer paid today.')}
                </div>
              ) : (
                activeModalList.map(({ customerId, customer, totalPoisha, entries }) => {
                  const name = customer?.name ?? t('অজানা কাস্টমার', 'Unknown Customer');
                  return (
                    <div
                      key={customerId}
                      className="rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setTodayModalType(null);
                          if (customer) onOpenCustomer(customer.id);
                        }}
                        className="w-full p-3.5 hover:bg-[var(--surface-hover)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <CustomerAvatar
                            name={name}
                            photoUrl={customer?.photoDataUrl}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-[var(--text-main)] truncate">
                              {name}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {customer?.phone ? `${customer.phone} · ` : ''}
                              {t(
                                `${formatDigits(entries.length)}টি এন্ট্রি`,
                                `${formatDigits(entries.length)} entries`
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-base font-bold tabular-nums ${
                              todayModalType === 'BAKI' ? 'text-[var(--due-text)]' : 'text-[var(--paid-text)]'
                            }`}
                          >
                            {formatTaka(totalPoisha)}
                          </span>
                          <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                        </div>
                      </button>

                      {/* Individual entries for today */}
                      <div className="border-t border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] bg-[var(--surface-card)]/40">
                        {entries.map((entry) => (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => {
                              setTodayModalType(null);
                              onSelectTransaction(entry);
                            }}
                            className="w-full px-3.5 py-2 hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2 text-left text-xs cursor-pointer"
                          >
                            <div className="text-[var(--text-muted)] truncate">
                              {formatBanglaTime(entry.createdTimestamp)}
                              {entry.description ? ` · ${entry.description}` : ''}
                            </div>
                            <div className="font-semibold tabular-nums text-[var(--text-main)] shrink-0">
                              {formatTaka(entry.amountPoisha)}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
      {/* 7-Day / Recent Transactions Modal */}
      {recentModalOpen && (
        <div
          className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setRecentModalOpen(false)}
        >
          <div
            className="modal-enter w-full sm:max-w-lg bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[85vh] flex flex-col space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Drag Handle */}
            <div className="w-10 h-1 bg-[var(--border-subtle)] rounded-full mx-auto sm:hidden -mt-1" />

            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-bold text-[var(--text-main)]">
                  {t('সাম্প্রতিক লেনদেন', 'Recent Transactions')}
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {recentFilterYmd === 'ALL'
                    ? t('সর্বশেষ লেনদেনের তালিকা', 'Latest recorded entries')
                    : formatBanglaDate(recentFilterYmd, true)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecentModalOpen(false)}
                aria-label={t('বন্ধ করুন', 'Close')}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Day Filter Strip */}
            <div className="flex items-center gap-1.5 p-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-2xl overflow-x-auto">
              <button
                type="button"
                onClick={() => setRecentFilterYmd('ALL')}
                className={`px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                  recentFilterYmd === 'ALL'
                    ? 'bg-[var(--surface-card)] text-[var(--accent-text)] shadow-sm'
                    : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
                }`}
              >
                {t('সব সাম্প্রতিক', 'All Recent')}
              </button>
              {sevenDayFilters.map((day) => (
                <button
                  key={day.ymd}
                  type="button"
                  onClick={() => setRecentFilterYmd(day.ymd)}
                  className={`px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    recentFilterYmd === day.ymd
                      ? 'bg-[var(--surface-card)] text-[var(--accent-text)] shadow-sm'
                      : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
                  }`}
                >
                  {day.label}
                </button>
              ))}
            </div>

            {/* Totals Strip */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--due-soft)]">
                <div className="text-[11px] text-[var(--due-text)]">
                  {t('মোট বাকি', 'Total Due')}
                </div>
                <div className="text-sm font-bold text-[var(--due-text)] tabular-nums mt-0.5">
                  {formatTaka(recentModalData.bakiPoisha)}
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-[var(--paid-soft)]">
                <div className="text-[11px] text-[var(--paid-text)]">
                  {t('মোট জমা', 'Total Paid')}
                </div>
                <div className="text-sm font-bold text-[var(--paid-text)] tabular-nums mt-0.5">
                  {formatTaka(recentModalData.jomaPoisha)}
                </div>
              </div>
            </div>

            {/* Transaction Entries List */}
            <div className="overflow-y-auto flex-1 divide-y divide-[var(--border-subtle)] pr-0.5">
              {recentModalData.list.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--text-muted)]">
                  {t('এই দিনে কোনো লেনদেন পাওয়া যায়নি।', 'No transactions found for this day.')}
                </div>
              ) : (
                recentModalData.list.map((txn) => {
                  const customer = customersMap.get(txn.customerId);
                  const isBaki = txn.type === 'BAKI';
                  const isCancelled = txn.status === 'CANCELLED';
                  return (
                    <div
                      key={txn.id}
                      onClick={() => {
                        setRecentModalOpen(false);
                        onSelectTransaction(txn);
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          setRecentModalOpen(false);
                          onSelectTransaction(txn);
                        }
                      }}
                      className="py-3 px-2 -mx-2 rounded-xl hover:bg-[var(--surface-sub)] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <CustomerAvatar
                          name={customer?.name ?? t('ক', 'C')}
                          photoUrl={customer?.photoDataUrl}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRecentModalOpen(false);
                                if (customer) onOpenCustomer(customer.id);
                              }}
                              className={`font-semibold text-sm truncate hover:underline text-left cursor-pointer ${
                                isCancelled
                                  ? 'text-[var(--text-muted)] line-through'
                                  : 'text-[var(--text-main)]'
                              }`}
                            >
                              {customer?.name ?? t('অজানা কাস্টমার', 'Unknown Customer')}
                            </button>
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
                          <div className="text-xs text-[var(--text-muted)] mt-0.5 flex flex-wrap items-center gap-1.5">
                            <span className={isBaki ? 'text-[var(--due-text)] font-medium' : 'text-[var(--paid-text)] font-medium'}>
                              {isBaki ? t('বাকি', 'Due') : t('জমা', 'Paid')}
                            </span>
                            <span>·</span>
                            <span>{formatBanglaDate(txn.transactionDate)}</span>
                            <span>·</span>
                            <span>{formatBanglaTime(txn.createdTimestamp)}</span>
                            {txn.description && (
                              <>
                                <span>·</span>
                                <span className="truncate max-w-[160px] text-[var(--text-body)]">
                                  {txn.description}
                                </span>
                              </>
                            )}
                          </div>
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
                          {isBaki ? '+' : '-'} {formatTaka(txn.amountPoisha)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Profile View & Editor Modal */}
      {profileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('দোকান ও প্রোফাইল তথ্য', 'Shop & Profile Info')}
          className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={closeProfileModal}
        >
          <div
            className="modal-enter w-full sm:max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 max-h-[90vh] overflow-y-auto space-y-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Mobile Drag Handle */}
            <div className="w-10 h-1 bg-[var(--border-subtle)] rounded-full mx-auto sm:hidden -mt-1" />

            {!editingProfile ? (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={safeOwnerPhoto}
                      alt={displayShopName}
                      referrerPolicy="no-referrer"
                      className="w-14 h-14 rounded-full object-cover ring-2 ring-[var(--paid-bg)]/65 ring-offset-2 ring-offset-[var(--surface-card)] shrink-0 bg-[var(--surface-sub)] shadow-[0_0_20px_rgba(0,208,132,0.22)]"
                    />
                    <div className="min-w-0">
                      <h3 className="text-lg font-bold text-[var(--text-main)] leading-snug break-words">
                        {displayShopName}
                      </h3>
                      {displayOwnerName && (
                        <p className="text-xs text-[var(--text-body)] truncate mt-0.5">
                          {displayOwnerName}
                        </p>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={closeProfileModal}
                    aria-label={t('বন্ধ করুন', 'Close')}
                    className="w-9 h-9 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {ownerPhone && (
                  <div className="rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] px-3.5 py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Phone className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                      <span className="text-sm font-semibold text-[var(--text-main)] font-mono-num truncate">
                        {ownerPhone}
                      </span>
                    </div>
                    <button
                      type="button"
                      data-ripple="paid"
                      onClick={handleCopyPhone}
                      className="press-btn min-h-[32px] px-2.5 rounded-lg bg-[var(--surface-card)] border border-[var(--border-subtle)] text-[11px] font-semibold text-[var(--accent-text)] flex items-center gap-1 shrink-0 cursor-pointer"
                    >
                      {phoneCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          {t('কপি হয়েছে', 'Copied')}
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          {t('কপি', 'Copy')}
                        </>
                      )}
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(businessCardText)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-ripple="paid"
                    className="press-btn min-h-[44px] px-3 rounded-xl bg-[var(--paid-soft)] border border-[var(--paid-border)] text-[var(--paid-text)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    {t('শেয়ার করুন', 'Share Card')}
                  </a>

                  {onSaveProfile && (
                    <button
                      type="button"
                      data-ripple="soft"
                      onClick={() => setEditingProfile(true)}
                      className="press-btn min-h-[44px] px-3 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5 shrink-0" />
                      {t('প্রোফাইল এডিট', 'Edit Profile')}
                    </button>
                  )}
                </div>
              </>
            ) : (
              <form onSubmit={handleSaveProfileSubmit} className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-base font-bold text-[var(--text-main)]">
                    <Store className="w-5 h-5 text-[var(--accent-text)]" />
                    {t('দোকান ও প্রোফাইল তথ্য', 'Shop & Profile Info')}
                  </div>
                  <button
                    type="button"
                    onClick={closeProfileModal}
                    aria-label={t('বন্ধ করুন', 'Close')}
                    className="w-9 h-9 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text-main)] shrink-0 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Profile Photo Picker */}
                <div className="flex flex-wrap items-center gap-3.5 p-3 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)]">
                  <CustomerAvatar
                    name={ownerNameInput || shopNameInput || t('দোকান', 'Shop')}
                    photoUrl={ownerPhotoInput}
                    size="lg"
                  />
                  <div className="flex-1 min-w-[180px] space-y-2">
                    <div className="text-xs font-semibold text-[var(--text-main)]">
                      {t('দোকান বা প্রোফাইল ছবি', 'Shop or Profile Photo')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={profilePhotoRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleProfilePhotoPick}
                        className="hidden"
                      />
                      <button
                        type="button"
                        data-ripple="paid"
                        onClick={() => profilePhotoRef.current?.click()}
                        className="press-btn min-h-[36px] px-3 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--paid-border)] text-xs font-semibold text-[var(--accent-text)] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        {ownerPhotoInput
                          ? t('ছবি পরিবর্তন', 'Change Photo')
                          : t('ছবি দিন', 'Upload Photo')}
                      </button>
                      {ownerPhotoInput && (
                        <button
                          type="button"
                          data-ripple="due"
                          onClick={handleRemoveProfilePhoto}
                          className="press-btn min-h-[36px] px-2.5 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--due-border)] text-xs font-medium text-[var(--due-text)] flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {t('সরান', 'Remove')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <label className="text-xs text-[var(--text-body)]">
                        {t('দোকান / অ্যাপের নাম', 'Shop / App Name')}
                      </label>
                      {shopName !== 'হিসাব বন্ধু' && (
                        <button
                          type="button"
                          onClick={handleResetShopName}
                          className="text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--accent-text)] cursor-pointer"
                        >
                          {t('ডিফল্ট নাম', 'Reset Name')}
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={shopNameInput}
                      onChange={(e) => setShopNameInput(e.target.value)}
                      placeholder={t('যেমন: মদিনা জেনারেল স্টোর', 'e.g., Madina General Store')}
                      maxLength={100}
                      className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-body)] mb-1">
                      {t('মালিকের নাম', 'Owner Name')}
                    </label>
                    <input
                      type="text"
                      value={ownerNameInput}
                      onChange={(e) => setOwnerNameInput(e.target.value)}
                      placeholder={t('যেমন: মোঃ করিম উদ্দিন', 'e.g., Md. Karim Uddin')}
                      maxLength={80}
                      className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-[var(--text-body)] mb-1">
                      {t('মোবাইল নম্বর', 'Mobile Number')}
                    </label>
                    <input
                      type="tel"
                      value={ownerPhoneInput}
                      onChange={(e) => setOwnerPhoneInput(e.target.value)}
                      placeholder={t('যেমন: 017XXXXXXXX', 'e.g., 017XXXXXXXX')}
                      maxLength={20}
                      className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    data-ripple="soft"
                    disabled={savingProfile}
                    onClick={() => setEditingProfile(false)}
                    className="press-btn min-h-[44px] px-3 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-bold text-[var(--text-body)] cursor-pointer"
                  >
                    {t('পিছনে যান', 'Back')}
                  </button>
                  <button
                    type="submit"
                    data-ripple="soft"
                    disabled={savingProfile}
                    className="press-btn min-h-[44px] px-3 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] disabled:opacity-60 text-[var(--paid-on-bg)] text-xs font-bold cursor-pointer"
                  >
                    {savingProfile
                      ? t('সংরক্ষণ হচ্ছে...', 'Saving...')
                      : t('সংরক্ষণ করুন', 'Save Profile')}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
