import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  Camera,
  ChevronRight,
  Phone,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Customer, CustomerBalanceSummary } from '../types/ledger';
import { registerBackHandler } from '../utils/backNavigation';
import { evaluateCustomerTrust } from '../utils/customerTrust';
import {
  formatBanglaDate,
  formatDigits,
  formatTaka,
  getTodayYmd,
  toEnglishDigits,
  toPoisha,
} from '../utils/formatters';
import { useLanguage } from '../utils/i18n';
import { compressProfilePhoto } from '../utils/imageUpload';
import { CustomerAvatar } from './CustomerAvatar';

interface CustomersViewProps {
  customers: Customer[];
  balancesMap: Map<string, CustomerBalanceSummary>;
  initialFilter?: 'all' | 'due';
  onBack?: () => void;
  onSelectCustomer: (customerId: string) => void;
  onCreateCustomer: (input: {
    name: string;
    phone: string;
    address: string;
    photoDataUrl?: string;
    dueDate?: string;
    initialBakiPoisha: number;
    initialDescription: string;
    initialDate: string;
  }) => Promise<void>;
  onDeleteCustomer?: (customerId: string) => Promise<void>;
  showAddModal: boolean;
  onOpenAddModal: () => void;
  onCloseAddModal: () => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  customers,
  balancesMap,
  initialFilter = 'all',
  onBack,
  onSelectCustomer,
  onCreateCustomer,
  showAddModal,
  onOpenAddModal,
  onCloseAddModal,
}) => {
  const { isEn, t } = useLanguage();
  const [filterMode, setFilterMode] = useState<'all' | 'due' | 'archived'>(initialFilter);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setFilterMode(initialFilter);
  }, [initialFilter]);

  useEffect(() => {
    if (!showAddModal) return;
    return registerBackHandler(() => {
      onCloseAddModal();
      return true;
    });
  }, [showAddModal, onCloseAddModal]);

  // Add customer form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [initialBaki, setInitialBaki] = useState('');
  const [initialDesc, setInitialDesc] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const todayYmd = getTodayYmd();

  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.archived),
    [customers]
  );
  const archivedCustomers = useMemo(
    () => customers.filter((c) => Boolean(c.archived)),
    [customers]
  );
  const activeCount = activeCustomers.length;
  const archivedCount = archivedCustomers.length;

  const { dueCount, totalDuePoisha } = useMemo(() => {
    let count = 0;
    let sum = 0;
    for (const c of activeCustomers) {
      const baki = balancesMap.get(c.id)?.bakiPoisha ?? 0;
      if (baki > 0) {
        count += 1;
        sum += baki;
      }
    }
    return { dueCount: count, totalDuePoisha: sum };
  }, [activeCustomers, balancesMap]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const qDigits = toEnglishDigits(q);
    const pool = filterMode === 'archived' ? archivedCustomers : activeCustomers;
    return pool
      .filter((c) => {
        if (filterMode === 'due') {
          const baki = balancesMap.get(c.id)?.bakiPoisha ?? 0;
          if (baki <= 0) return false;
        }
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.toLowerCase().includes(qDigits) ||
          c.address.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const balA = balancesMap.get(a.id);
        const balB = balancesMap.get(b.id);
        const diff = (balB?.bakiPoisha ?? 0) - (balA?.bakiPoisha ?? 0);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, 'bn');
      });
  }, [activeCustomers, archivedCustomers, balancesMap, filterMode, searchQuery]);

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setFormError(t('কাস্টমারের নাম অবশ্যই লিখতে হবে।', 'Customer name is required.'));
      return;
    }

    let initialPoisha = 0;
    if (initialBaki.trim()) {
      const parsed = toPoisha(initialBaki);
      if (Number.isNaN(parsed) || parsed < 0) {
        setFormError(
          t('প্রাথমিক বাকি টাকার পরিমাণ সঠিক নয়।', 'Initial due amount is invalid.')
        );
        return;
      }
      initialPoisha = parsed;
    }

    setSaving(true);
    try {
      await onCreateCustomer({
        name: name.trim(),
        phone: phone.trim(),
        address: address.trim(),
        photoDataUrl: photoDataUrl || '',
        dueDate: dueDate || '',
        initialBakiPoisha: initialPoisha,
        initialDescription: initialDesc.trim(),
        initialDate: getTodayYmd(),
      });
      setName('');
      setPhone('');
      setAddress('');
      setPhotoDataUrl('');
      setDueDate('');
      setInitialBaki('');
      setInitialDesc('');
      onCloseAddModal();
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('কাস্টমার তৈরি করা যায়নি।', 'Failed to add customer.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSelectPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setFormError('');
    try {
      const compressed = await compressProfilePhoto(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : t('ছবি আপলোড করা যায়নি।', 'Failed to upload photo.')
      );
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t('হোমে ফিরুন', 'Back to Home')}
              className="min-h-[42px] min-w-[42px] rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-main)] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <div>
            <h1 className="text-2xl font-bold text-[var(--text-main)]">
              {filterMode === 'due'
                ? t('বাকি থাকা কাস্টমার', 'Customers With Due')
                : filterMode === 'archived'
                ? t('আর্কাইভ করা কাস্টমার', 'Archived Customers')
                : t('কাস্টমার তালিকা', 'Customers')}
            </h1>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {filterMode === 'due'
                ? t(
                    `মোট ${formatDigits(dueCount)} জনার কাছে বাকি · ${formatTaka(totalDuePoisha)}`,
                    `${formatDigits(dueCount)} customers owe · ${formatTaka(totalDuePoisha)}`
                  )
                : filterMode === 'archived'
                ? t(
                    `মোট আর্কাইভ: ${formatDigits(archivedCount)} জন`,
                    `Archived: ${formatDigits(archivedCount)}`
                  )
                : t(
                    `মোট কাস্টমার: ${formatDigits(activeCount)} জন · বাকি আছে: ${formatDigits(dueCount)} জনার কাছে`,
                    `Total: ${formatDigits(activeCount)} · With due: ${formatDigits(dueCount)}`
                  )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenAddModal}
          data-ripple="paid"
          className="press-btn min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm flex items-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <UserPlus className="w-4 h-4" />
          {t('নতুন কাস্টমার', 'New Customer')}
        </button>
      </div>

      {/* Filter Switcher */}
      <div className="relative grid grid-cols-3 p-1 bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc((100%-0.5rem)/3)] rounded-xl border transition-transform duration-200 ease-out ${
            filterMode === 'due'
              ? 'translate-x-full bg-[var(--due-soft)] border-[var(--due-border)]'
              : filterMode === 'archived'
              ? 'translate-x-[200%] bg-[var(--warn-soft)] border-[var(--warn-border)]'
              : 'translate-x-0 bg-[var(--surface-sub)] border-[var(--border-subtle)]'
          }`}
        />
        <button
          type="button"
          onClick={() => setFilterMode('all')}
          className={`relative z-10 py-2.5 px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            filterMode === 'all'
              ? 'text-[var(--text-main)]'
              : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
          }`}
        >
          {t(`সব (${formatDigits(activeCount)})`, `All (${formatDigits(activeCount)})`)}
        </button>
        <button
          type="button"
          onClick={() => setFilterMode('due')}
          className={`relative z-10 py-2.5 px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            filterMode === 'due'
              ? 'text-[var(--due-text)]'
              : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
          }`}
        >
          {t(`বাকি (${formatDigits(dueCount)})`, `Due (${formatDigits(dueCount)})`)}
        </button>
        <button
          type="button"
          onClick={() => setFilterMode('archived')}
          className={`relative z-10 py-2.5 px-2 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
            filterMode === 'archived'
              ? 'text-[var(--warn-text)]'
              : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
          }`}
        >
          {t(`আর্কাইভ (${formatDigits(archivedCount)})`, `Archived (${formatDigits(archivedCount)})`)}
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={t(
            'কাস্টমারের নাম অথবা মোবাইল নম্বর দিয়ে খুঁজুন...',
            'Search by customer name or phone number...'
          )}
          className="w-full bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl pl-11 pr-10 py-3 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label={t('খোঁজা মুছুন', 'Clear search')}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-main)] p-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Customer List */}
      {filteredCustomers.length === 0 ? (
        <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm text-[var(--text-body)]">
            {searchQuery
              ? t('এই নামে বা নম্বরে কোনো কাস্টমার পাওয়া যায়নি।', 'No matching customers found.')
              : filterMode === 'due'
              ? t('বর্তমানে কোনো কাস্টমারের কাছে বাকি নেই।', 'No customers currently have a due balance.')
              : filterMode === 'archived'
              ? t('কোনো কাস্টমার আর্কাইভ করা নেই।', 'No archived customers.')
              : t('এখনো কোনো কাস্টমার যোগ করা হয়নি।', 'No customers added yet.')}
          </p>
          {!searchQuery && filterMode === 'all' && (
            <button
              type="button"
              onClick={onOpenAddModal}
              className="min-h-[44px] px-5 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              {t('প্রথম কাস্টমার যোগ করুন', 'Add First Customer')}
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredCustomers.map((customer, idx) => {
            const bal = balancesMap.get(customer.id);
            const baki = bal?.bakiPoisha ?? 0;
            const adv = bal?.advancePoisha ?? 0;
            const trust = evaluateCustomerTrust(customer, bal, todayYmd);
            return (
              <div
                key={customer.id}
                onClick={() => onSelectCustomer(customer.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onSelectCustomer(customer.id);
                }}
                data-ripple="soft"
                style={{ animationDelay: `${Math.min(idx, 8) * 32}ms` }}
                className="press-card stagger-item bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] hover:border-[var(--paid-border)] rounded-2xl p-4 cursor-pointer flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <CustomerAvatar
                    name={customer.name}
                    photoUrl={customer.photoDataUrl}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-[var(--text-main)] truncate">
                        {customer.name}
                      </h3>
                      {customer.archived && (
                        <span className="text-[11px] text-[var(--warn-text)] shrink-0">
                          · {t('আর্কাইভ', 'Archived')}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span className={`font-semibold ${trust.textClass}`}>
                        {isEn ? trust.labelEn : trust.labelBn}
                      </span>
                      {customer.phone && (
                        <span className="inline-flex items-center gap-1 text-[var(--text-body)]">
                          · <Phone className="w-3 h-3 text-[var(--text-muted)]" />
                          {formatDigits(customer.phone)}
                        </span>
                      )}
                      {bal?.lastTransactionDate ? (
                        <span>
                          · {t('সর্বশেষ:', 'Last:')} {formatBanglaDate(bal.lastTransactionDate)}
                        </span>
                      ) : (
                        <span>· {t('লেনদেন নেই', 'No entries')}</span>
                      )}
                      {customer.dueDate && baki > 0 && (
                        <span
                          className={
                            customer.dueDate <= todayYmd
                              ? 'text-[var(--warn-text)] font-semibold'
                              : ''
                          }
                        >
                          · {t('তাগাদা:', 'Due:')} {formatBanglaDate(customer.dueDate)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right">
                    {baki > 0 ? (
                      <>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {t('বর্তমান বাকি', 'Current Due')}
                        </div>
                        <div className="text-base font-bold text-[var(--due-text)] tabular-nums">
                          {formatTaka(baki)}
                        </div>
                      </>
                    ) : adv > 0 ? (
                      <>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {t('বর্তমান অগ্রিম', 'Current Advance')}
                        </div>
                        <div className="text-base font-bold text-[var(--advance-text)] tabular-nums">
                          {formatTaka(adv)}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {t('হিসাব', 'Balance')}
                        </div>
                        <div className="text-sm font-semibold text-[var(--paid-text)] tabular-nums">
                          {formatTaka(0)}
                        </div>
                      </>
                    )}
                  </div>
                  <ChevronRight className="w-4 h-4 text-[var(--text-muted)]" />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Customer Modal */}
      {showAddModal && (
        <div className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="modal-enter w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-[var(--text-main)]">
                {t('নতুন কাস্টমার যোগ করুন', 'Add New Customer')}
              </h2>
              <button
                type="button"
                onClick={onCloseAddModal}
                aria-label={t('বন্ধ করুন', 'Close')}
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--surface-sub)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
                  {formError}
                </div>
              )}

              {/* Customer Profile Photo Upload */}
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)]">
                <CustomerAvatar
                  name={name || t('কাস্টমার', 'Customer')}
                  photoUrl={photoDataUrl}
                  size="lg"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-xs font-medium text-[var(--text-body)]">
                    {t('কাস্টমারের ছবি (ঐচ্ছিক)', 'Customer Photo (Optional)')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => photoInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--paid-border)] text-xs font-semibold text-[var(--accent-text)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {photoDataUrl
                        ? t('ছবি পরিবর্তন', 'Change Photo')
                        : t('ছবি আপলোড', 'Upload Photo')}
                    </button>
                    {photoDataUrl && (
                      <button
                        type="button"
                        onClick={() => setPhotoDataUrl('')}
                        className="px-3 py-1.5 rounded-xl bg-[var(--surface-card)] border border-[var(--due-border)] text-xs text-[var(--due-text)] flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {t('মুছুন', 'Remove')}
                      </button>
                    )}
                  </div>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleSelectPhoto}
                    className="hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1.5">
                  {t('কাস্টমারের নাম', 'Customer Name')} <span className="text-[var(--due-text)]">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t('যেমন: মো. করিম মিয়া', 'e.g., Md. Karim Mia')}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1.5">
                  {t('মোবাইল নম্বর (ঐচ্ছিক)', 'Mobile Number (Optional)')}
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="017XXXXXXXX"
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1.5">
                  {t('ঠিকানা (ঐচ্ছিক)', 'Address (Optional)')}
                </label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder={t('বাজার রোড, ঢাকা', 'Bazar Road, Dhaka')}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1.5">
                  {t('প্রাথমিক বাকি টাকা (ঐচ্ছিক)', 'Opening Due Amount (Optional)')}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={initialBaki}
                  onChange={(e) => setInitialBaki(e.target.value)}
                  placeholder="0"
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1.5">
                  {t('বিবরণ (ঐচ্ছিক)', 'Note (Optional)')}
                </label>
                <input
                  type="text"
                  value={initialDesc}
                  onChange={(e) => setInitialDesc(e.target.value)}
                  placeholder={t(
                    'পুরাতন খাতার জের বা পণ্যের বিবরণ',
                    'Previous balance or product note'
                  )}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1.5">
                  {t(
                    'টাকা দেওয়ার সম্ভাব্য তারিখ (ঐচ্ছিক তাগাদা)',
                    'Expected Payment Date (Optional Reminder)'
                  )}
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="date"
                    min={todayYmd}
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="hb-date-input w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                  />
                </div>
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCloseAddModal}
                  className="flex-1 h-12 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-medium text-[var(--text-body)] cursor-pointer"
                >
                  {t('বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 h-12 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-sm font-bold cursor-pointer"
                >
                  {saving ? t('সংরক্ষণ হচ্ছে...', 'Saving...') : t('সংরক্ষণ করুন', 'Save')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
