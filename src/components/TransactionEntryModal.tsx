import React, { useMemo, useState } from 'react';
import { Calendar, Check, ChevronDown, Search, X } from 'lucide-react';
import { Customer, CustomerBalanceSummary, TransactionType } from '../types/ledger';
import { registerBackHandler } from '../utils/backNavigation';
import {
  evaluateAmountExpressionToPoisha,
  formatBanglaDate,
  formatDigits,
  formatTaka,
  getTodayYmd,
  isFutureDate,
  toEnglishDigits,
} from '../utils/formatters';
import { useLanguage } from '../utils/i18n';
import { previewTransactionImpact } from '../utils/ledgerEngine';
import { CustomerAvatar } from './CustomerAvatar';

interface TransactionEntryModalProps {
  open: boolean;
  initialType: TransactionType;
  preselectedCustomerId?: string;
  initialAmountPoisha?: number;
  initialDescription?: string;
  customers: Customer[];
  balancesMap: Map<string, CustomerBalanceSummary>;
  onClose: () => void;
  onSave: (input: {
    customerId: string;
    type: TransactionType;
    amountPoisha: number;
    transactionDate: string;
    description: string;
  }) => Promise<void>;
}

export const TransactionEntryModal: React.FC<TransactionEntryModalProps> = ({
  open,
  initialType,
  preselectedCustomerId,
  initialAmountPoisha,
  initialDescription,
  customers,
  balancesMap,
  onClose,
  onSave,
}) => {
  const { t } = useLanguage();
  const activeCustomers = useMemo(
    () => customers.filter((c) => !c.archived),
    [customers]
  );

  const [type, setType] = useState<TransactionType>(initialType);
  const [customerId, setCustomerId] = useState(
    preselectedCustomerId || activeCustomers[0]?.id || ''
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customerQuery, setCustomerQuery] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [dateYmd, setDateYmd] = useState(getTodayYmd());
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Sync props when opened
  React.useEffect(() => {
    if (open) {
      setType(initialType);
      setCustomerId(preselectedCustomerId || activeCustomers[0]?.id || '');
      setPickerOpen(false);
      setCustomerQuery('');
      if (initialAmountPoisha && initialAmountPoisha > 0) {
        const takaVal = initialAmountPoisha / 100;
        setAmountInput(Number.isInteger(takaVal) ? String(takaVal) : takaVal.toFixed(2));
      } else {
        setAmountInput('');
      }
      setDateYmd(getTodayYmd());
      setDescription(initialDescription || '');
      setError('');
    }
  }, [open, initialType, preselectedCustomerId, initialAmountPoisha, initialDescription, activeCustomers]);

  React.useEffect(() => {
    if (!open) return;
    return registerBackHandler(() => {
      if (pickerOpen) {
        setPickerOpen(false);
        return true;
      }
      if (!saving) onClose();
      return true;
    });
  }, [open, pickerOpen, saving, onClose]);

  const filteredCustomers = useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    const qDigits = toEnglishDigits(q);
    if (!q) return activeCustomers;
    return activeCustomers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(qDigits) ||
        c.address.toLowerCase().includes(q)
    );
  }, [activeCustomers, customerQuery]);

  if (!open) return null;

  const selectedCustomer = activeCustomers.find((c) => c.id === customerId);
  const todayYmd = getTodayYmd();
  const currentBal = balancesMap.get(customerId);
  const prevBaki = currentBal?.bakiPoisha ?? 0;
  const prevAdvance = currentBal?.advancePoisha ?? 0;
  const { poisha: parsedPoisha, isExpression } = evaluateAmountExpressionToPoisha(amountInput);
  const validAmount = !Number.isNaN(parsedPoisha) && parsedPoisha > 0 ? parsedPoisha : 0;

  const preview = previewTransactionImpact(prevBaki, prevAdvance, type, validAmount);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!customerId) {
      setError(t('অনুগ্রহ করে একজন কাস্টমার নির্বাচন করুন।', 'Please select a customer.'));
      return;
    }
    if (validAmount <= 0) {
      setError(
        t('সঠিক টাকার পরিমাণ লিখুন (০-এর বেশি)।', 'Enter a valid amount greater than 0.')
      );
      return;
    }
    if (isFutureDate(dateYmd)) {
      setError(
        t(
          'ভবিষ্যতের তারিখ নির্বাচন করা যাবে না। আজকের বা পূর্বের তারিখ দিন।',
          'Future dates are not allowed. Choose today or an earlier date.'
        )
      );
      return;
    }

    setSaving(true);
    try {
      await onSave({
        customerId,
        type,
        amountPoisha: validAmount,
        transactionDate: dateYmd,
        description: description.trim(),
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('লেনদেন সংরক্ষণ করা যায়নি।', 'Failed to save transaction.')
      );
    } finally {
      setSaving(false);
    }
  };

  const isBaki = type === 'BAKI';

  return (
    <div
      className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-2 sm:p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
    >
      <div
        className="modal-enter w-full max-w-lg bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Pinned Header + Type Switcher */}
        <div className="px-5 pt-5 pb-3.5 sm:px-6 sm:pt-6 border-b border-[var(--border-subtle)]/70 shrink-0 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-[var(--text-main)]">
              {isBaki ? t('বাকি যোগ করুন', 'Add Due (Baki)') : t('জমা যোগ করুন', 'Add Payment (Joma)')}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('বন্ধ করুন', 'Close')}
              className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--surface-sub)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="relative grid grid-cols-2 p-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-2xl">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-xl transition-transform duration-200 ease-out shadow-sm ${
                isBaki ? 'translate-x-0 bg-[var(--due-bg)]' : 'translate-x-full bg-[var(--paid-bg)]'
              }`}
            />
            <button
              type="button"
              onClick={() => setType('BAKI')}
              className={`relative z-10 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                isBaki ? 'text-[var(--due-on-bg)]' : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
              }`}
            >
              {t('বাকি (+)', 'Due (+)')}
            </button>
            <button
              type="button"
              onClick={() => setType('JOMA')}
              className={`relative z-10 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer ${
                !isBaki ? 'text-[var(--paid-on-bg)]' : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
              }`}
            >
              {t('জমা (-)', 'Paid (-)')}
            </button>
          </div>
        </div>

        {activeCustomers.length === 0 ? (
          <div className="p-5 sm:p-6">
            <div className="p-4 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn-border)] text-sm text-[var(--warn-text)]">
              {t(
                'লেনদেন যোগ করার জন্য আগে অন্তত একজন সক্রিয় কাস্টমার তৈরি করুন।',
                'Create at least one active customer before adding a transaction.'
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="flex-1 overflow-y-auto px-5 py-4 sm:px-6 space-y-3.5">
              {error && (
                <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
                  {error}
                </div>
              )}

              {/* Searchable Customer Picker */}
              <div className="relative">
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('কাস্টমার', 'Customer')}
                </label>

                {preselectedCustomerId ? (
                  <div className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 opacity-90">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CustomerAvatar
                        name={selectedCustomer?.name || '?'}
                        photoUrl={selectedCustomer?.photoDataUrl}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[var(--text-main)] truncate">
                          {selectedCustomer?.name}
                        </div>
                        {selectedCustomer?.phone && (
                          <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                            {formatDigits(selectedCustomer.phone)}
                          </div>
                        )}
                      </div>
                    </div>
                    {prevBaki > 0 ? (
                      <span className="text-xs font-bold text-[var(--due-text)] tabular-nums shrink-0">
                        {t('বাকি', 'Due')}: {formatTaka(prevBaki)}
                      </span>
                    ) : prevAdvance > 0 ? (
                      <span className="text-xs font-bold text-[var(--advance-text)] tabular-nums shrink-0">
                        {t('অগ্রিম', 'Adv')}: {formatTaka(prevAdvance)}
                      </span>
                    ) : null}
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setPickerOpen((v) => !v)}
                      className="w-full bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
                    >
                      {selectedCustomer ? (
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <CustomerAvatar
                            name={selectedCustomer.name}
                            photoUrl={selectedCustomer.photoDataUrl}
                            size="sm"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-bold text-[var(--text-main)] truncate">
                              {selectedCustomer.name}
                            </div>
                            {selectedCustomer.phone && (
                              <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                                {formatDigits(selectedCustomer.phone)}
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-sm text-[var(--text-muted)]">
                          {t('কাস্টমার নির্বাচন করুন...', 'Select customer...')}
                        </span>
                      )}
                      <ChevronDown
                        className={`w-4 h-4 text-[var(--text-muted)] shrink-0 transition-transform ${
                          pickerOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>

                    {pickerOpen && (
                      <div className="mt-2 rounded-2xl bg-[var(--surface-card)] border border-[var(--border-subtle)] shadow-xl overflow-hidden">
                        <div className="p-2 border-b border-[var(--border-subtle)] relative">
                          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-4 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={customerQuery}
                            onChange={(e) => setCustomerQuery(e.target.value)}
                            placeholder={t('নাম বা ফোন নম্বর লিখুন...', 'Search name or phone...')}
                            autoFocus
                            className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-9 pr-8 py-2 text-xs text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
                          />
                          {customerQuery && (
                            <button
                              type="button"
                              onClick={() => setCustomerQuery('')}
                              className="absolute right-4 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                        <div className="max-h-48 overflow-y-auto divide-y divide-[var(--border-subtle)]">
                          {filteredCustomers.length === 0 ? (
                            <div className="p-4 text-center text-xs text-[var(--text-muted)]">
                              {t('কোনো কাস্টমার পাওয়া যায়নি।', 'No matching customers.')}
                            </div>
                          ) : (
                            filteredCustomers.map((c) => {
                              const bal = balancesMap.get(c.id);
                              const baki = bal?.bakiPoisha ?? 0;
                              const adv = bal?.advancePoisha ?? 0;
                              const isSelected = c.id === customerId;
                              return (
                                <button
                                  key={c.id}
                                  type="button"
                                  onClick={() => {
                                    setCustomerId(c.id);
                                    setPickerOpen(false);
                                    setCustomerQuery('');
                                  }}
                                  className={`w-full px-3 py-2.5 flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer ${
                                    isSelected
                                      ? 'bg-[var(--surface-sub)]'
                                      : 'hover:bg-[var(--surface-sub)]/70'
                                  }`}
                                >
                                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                    <CustomerAvatar
                                      name={c.name}
                                      photoUrl={c.photoDataUrl}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="text-xs font-bold text-[var(--text-main)] truncate flex items-center gap-1">
                                        <span>{c.name}</span>
                                        {isSelected && (
                                          <Check className="w-3.5 h-3.5 text-[var(--paid-text)] shrink-0" />
                                        )}
                                      </div>
                                      {c.phone && (
                                        <div className="text-[11px] text-[var(--text-muted)] font-mono-num">
                                          {formatDigits(c.phone)}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    {baki > 0 ? (
                                      <span className="text-[11px] font-bold text-[var(--due-text)] tabular-nums">
                                        {formatTaka(baki)}
                                      </span>
                                    ) : adv > 0 ? (
                                      <span className="text-[11px] font-bold text-[var(--advance-text)] tabular-nums">
                                        {t('অগ্রিম', 'Adv')} {formatTaka(adv)}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] text-[var(--paid-text)] tabular-nums">
                                        {formatTaka(0)}
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-1 gap-2">
                  <label className="block text-xs text-[var(--text-body)]">
                    {t('টাকার পরিমাণ', 'Amount')}
                  </label>
                  {isExpression && validAmount > 0 && (
                    <span
                      className={`text-xs font-bold tabular-nums ${
                        isBaki ? 'text-[var(--due-text)]' : 'text-[var(--paid-text)]'
                      }`}
                    >
                      = {formatTaka(validAmount)}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className={`w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-xl font-bold text-[var(--text-main)] focus:outline-none tabular-nums transition-colors ${
                    isBaki ? 'focus:border-[var(--due-bg)]' : 'focus:border-[var(--paid-bg)]'
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('তারিখ', 'Date')}
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-[var(--accent-text)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    max={todayYmd}
                    required
                    value={dateYmd}
                    onChange={(e) => setDateYmd(e.target.value)}
                    className="hb-date-input relative w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2.5 text-sm font-medium text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                  />
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1">
                  {t('নির্বাচিত:', 'Selected:')} {formatBanglaDate(dateYmd)}
                </div>
              </div>

              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('বিবরণ (ঐচ্ছিক)', 'Note (Optional)')}
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder={t('পণ্যের নাম বা নোট', 'Item name or note')}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>

              {/* Live Balance Preview Before Saving */}
              <div className="bg-[var(--surface-sub)] border border-[var(--border-subtle)]/70 rounded-2xl p-3.5 space-y-1.5 text-xs">
                <div className="font-semibold text-[var(--text-body)]">
                  {t('হিসাবের পূর্বাভাস', 'Balance Preview')}
                </div>
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>{t('আগের বাকি:', 'Previous Due:')}</span>
                  <span className="tabular-nums text-[var(--text-main)]">{formatTaka(prevBaki)}</span>
                </div>
                {prevAdvance > 0 && (
                  <div className="flex justify-between text-[var(--text-muted)]">
                    <span>{t('আগের অগ্রিম:', 'Previous Advance:')}</span>
                    <span className="tabular-nums text-[var(--advance-text)]">{formatTaka(prevAdvance)}</span>
                  </div>
                )}
                <div className="flex justify-between text-[var(--text-muted)]">
                  <span>
                    {isBaki ? t('নতুন বাকি:', 'New Due:') : t('নতুন জমা:', 'New Paid:')}
                  </span>
                  <span
                    className={`tabular-nums font-semibold ${
                      isBaki ? 'text-[var(--due-text)]' : 'text-[var(--paid-text)]'
                    }`}
                  >
                    {formatTaka(validAmount)}
                  </span>
                </div>
                <div className="border-t border-[var(--border-subtle)] pt-2 mt-1.5 flex justify-between text-sm font-bold">
                  <span className="text-[var(--text-main)]">
                    {t('পরবর্তী বর্তমান বাকি:', 'Updated Due:')}
                  </span>
                  <span
                    className={`tabular-nums ${
                      preview.newBakiPoisha > 0 ? 'text-[var(--due-text)]' : 'text-[var(--paid-text)]'
                    }`}
                  >
                    {formatTaka(preview.newBakiPoisha)}
                  </span>
                </div>
                {preview.newAdvancePoisha > 0 && (
                  <div className="flex justify-between text-sm font-bold">
                    <span className="text-[var(--text-main)]">
                      {t('পরবর্তী অগ্রিম:', 'Updated Advance:')}
                    </span>
                    <span className="tabular-nums text-[var(--advance-text)]">
                      {formatTaka(preview.newAdvancePoisha)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Sticky Bottom Footer Actions */}
            <div className="px-5 py-3.5 sm:px-6 pb-safe border-t border-[var(--border-subtle)] bg-[var(--surface-card)] shrink-0 flex gap-3">
              <button
                type="button"
                onClick={onClose}
                className="press-btn flex-1 h-12 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-semibold text-[var(--text-body)] cursor-pointer"
              >
                {t('বাতিল', 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={saving}
                className={`press-btn flex-1 h-12 rounded-xl text-sm font-bold cursor-pointer ${
                  isBaki
                    ? 'bg-[var(--due-bg)] hover:bg-[var(--due-bg-hover)] text-[var(--due-on-bg)]'
                    : 'bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)]'
                }`}
              >
                {saving ? t('সংরক্ষণ হচ্ছে...', 'Saving...') : t('সংরক্ষণ করুন', 'Save')}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
