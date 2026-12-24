import React, { useMemo, useRef, useState } from 'react';
import { Ban, Calculator, Download, Edit3, History, Receipt, X } from 'lucide-react';
import { AppSettings, AuditEntry, Customer, Transaction } from '../types/ledger';
import { registerBackHandler } from '../utils/backNavigation';
import {
  evaluateAmountExpressionToPoisha,
  formatBanglaDate,
  formatBanglaDateTime,
  formatDigits,
  formatTaka,
  getTodayYmd,
  isFutureDate,
} from '../utils/formatters';
import { useLanguage } from '../utils/i18n';
import { isSafeAvatarDataUrl } from '../utils/imageUpload';
import { PinConfirmModal } from './SecurityScreens';

interface TransactionDetailModalProps {
  transaction: Transaction | null;
  customer?: Customer;
  auditEntries: AuditEntry[];
  settings: AppSettings;
  onClose: () => void;
  onEditTransaction: (input: {
    transactionId: string;
    newAmountPoisha: number;
    newDate: string;
    newDescription: string;
    reason: string;
  }) => Promise<void>;
  onCancelTransaction: (input: {
    transactionId: string;
    reason: string;
  }) => Promise<void>;
}

export const TransactionDetailModal: React.FC<TransactionDetailModalProps> = ({
  transaction,
  customer,
  auditEntries,
  settings,
  onClose,
  onEditTransaction,
  onCancelTransaction,
}) => {
  const { isEn, t } = useLanguage();
  const [mode, setMode] = useState<'view' | 'edit' | 'cancel'>('view');
  const [amountInput, setAmountInput] = useState('');
  const [dateYmd, setDateYmd] = useState('');
  const [description, setDescription] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [pinModalAction, setPinModalAction] = useState<'edit' | 'cancel' | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const editAmountRef = useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (transaction) {
      setMode('view');
      setAmountInput((transaction.amountPoisha / 100).toString());
      setDateYmd(transaction.transactionDate);
      setDescription(transaction.description);
      setReason('');
      setError('');
      setPinModalAction(null);
      setShowReceipt(false);
    }
  }, [transaction]);

  React.useEffect(() => {
    if (!transaction) return;
    if (pinModalAction === null && mode === 'view' && !showReceipt) return;
    return registerBackHandler(() => {
      if (pinModalAction !== null) {
        setPinModalAction(null);
        return true;
      }
      if (mode !== 'view') {
        setMode('view');
        setError('');
        return true;
      }
      if (showReceipt) {
        setShowReceipt(false);
        return true;
      }
      return false;
    });
  }, [transaction, pinModalAction, mode, showReceipt]);

  const txAudits = useMemo(() => {
    if (!transaction) return [];
    return auditEntries
      .filter((a) => a.transactionId === transaction.id)
      .sort((a, b) => b.changedTimestamp.localeCompare(a.changedTimestamp));
  }, [auditEntries, transaction]);

  if (!transaction) return null;

  const isBaki = transaction.type === 'BAKI';
  const isCancelled = transaction.status === 'CANCELLED';
  const todayYmd = getTodayYmd();

  const { poisha: parsedEditPoisha, isExpression: isEditExpression } =
    evaluateAmountExpressionToPoisha(amountInput);
  const validEditAmount =
    !Number.isNaN(parsedEditPoisha) && parsedEditPoisha > 0 ? parsedEditPoisha : 0;

  const appendEditCalcToken = (token: '+' | '-' | '×' | '÷') => {
    setAmountInput((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return prev;
      if (/[+\-×÷*/]$/.test(trimmed)) {
        return `${trimmed.slice(0, -1)}${token}`;
      }
      return `${trimmed}${token}`;
    });
    editAmountRef.current?.focus();
  };

  const applyEditCalcEquals = () => {
    if (validEditAmount <= 0) return;
    const takaVal = validEditAmount / 100;
    const formatted = Number.isInteger(takaVal) ? String(takaVal) : takaVal.toFixed(2);
    setAmountInput(formatDigits(formatted));
    editAmountRef.current?.focus();
  };

  const validateAndTriggerPin = (action: 'edit' | 'cancel') => {
    setError('');
    if (!reason.trim()) {
      setError(
        action === 'edit'
          ? t('সংশোধনের কারণ অবশ্যই লিখতে হবে।', 'Please provide a reason for editing.')
          : t('লেনদেন বাতিলের কারণ অবশ্যই লিখতে হবে।', 'Please provide a reason for cancellation.')
      );
      return;
    }
    if (action === 'edit') {
      if (validEditAmount <= 0) {
        setError(t('সঠিক টাকার পরিমাণ লিখুন।', 'Enter a valid amount.'));
        return;
      }
      if (isFutureDate(dateYmd)) {
        setError(t('ভবিষ্যতের তারিখ নির্বাচন করা যাবে না।', 'Future dates are not allowed.'));
        return;
      }
    }
    setPinModalAction(action);
  };

  const handlePinVerified = async () => {
    const action = pinModalAction;
    setPinModalAction(null);
    if (!action) return;
    try {
      if (action === 'edit') {
        await onEditTransaction({
          transactionId: transaction.id,
          newAmountPoisha: validEditAmount,
          newDate: dateYmd,
          newDescription: description.trim(),
          reason: reason.trim(),
        });
      } else {
        await onCancelTransaction({
          transactionId: transaction.id,
          reason: reason.trim(),
        });
      }
      setMode('view');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('অপারেশন সম্পন্ন হয়নি।', 'Operation failed.')
      );
    }
  };

  const handleDownloadReceiptPng = async () => {
    const canvas = document.createElement('canvas');
    const width = 840;
    const height = 1080;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const shopTitle = settings.shopName || t('হিসাব বন্ধু', 'HisabBondhu');
    const shopPhone = settings.ownerPhone ? formatDigits(settings.ownerPhone) : '';
    const customerName = customer?.name ?? t('অজানা কাস্টমার', 'Unknown Customer');
    const customerPhone = customer?.phone ? formatDigits(customer.phone) : '—';
    const statusText =
      transaction.status === 'ACTIVE'
        ? isEn
          ? 'Active'
          : 'সক্রিয়'
        : transaction.status === 'EDITED'
        ? isEn
          ? 'Edited'
          : 'সংশোধিত'
        : isEn
        ? 'Cancelled'
        : 'বাতিলকৃত';

    // Dark emerald receipt background
    ctx.fillStyle = '#080B0A';
    ctx.fillRect(0, 0, width, height);

    // Card surface
    ctx.fillStyle = '#111815';
    ctx.strokeStyle = '#26352D';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(40, 40, width - 80, height - 80, 28);
    ctx.fill();
    ctx.stroke();

    // Accent header band (Option A: Due = Coral/Red, Paid = Emerald Green)
    ctx.fillStyle = isBaki ? '#B91C1C' : '#087F52';
    ctx.beginPath();
    ctx.roundRect(40, 40, width - 80, 195, [28, 28, 0, 0]);
    ctx.fill();

    // Optional shop profile photo in header
    let textStartY = 112;
    if (isSafeAvatarDataUrl(settings.ownerPhotoDataUrl)) {
      try {
        const logoImg = await new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = () => reject(new Error('load failed'));
          img.src = settings.ownerPhotoDataUrl!;
        });
        ctx.save();
        ctx.beginPath();
        ctx.arc(width / 2, 92, 34, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(logoImg, width / 2 - 34, 58, 68, 68);
        ctx.restore();
        ctx.strokeStyle = 'rgba(255,255,255,0.65)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(width / 2, 92, 34, 0, Math.PI * 2);
        ctx.stroke();
        textStartY = 162;
      } catch {
        // Fallback to text-only header
      }
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.font = 'bold 32px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(shopTitle, width / 2, textStartY);

    ctx.fillStyle = isBaki ? '#FEE2E2' : '#D7F9EA';
    ctx.font = '500 20px "Noto Sans Bengali", system-ui, sans-serif';
    const subHeader = shopPhone
      ? isEn
        ? `Phone: ${shopPhone} · Digital Receipt`
        : `মোবাইল: ${shopPhone} · ডিজিটাল রসিদ`
      : isEn
      ? 'Digital Transaction Receipt'
      : 'ডিজিটাল লেনদেনের রসিদ';
    ctx.fillText(subHeader, width / 2, textStartY + 42);

    // Amount highlight box
    ctx.fillStyle = '#17211B';
    ctx.strokeStyle = isBaki ? '#EF5350' : '#00D084';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(80, 265, width - 160, 145, 20);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#B8C5BD';
    ctx.font = '500 22px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(
      isBaki ? (isEn ? 'Due Amount' : 'বাকি পরিমাণ') : isEn ? 'Paid Amount' : 'জমা পরিমাণ',
      width / 2,
      315
    );

    ctx.fillStyle = isCancelled ? '#8FA197' : isBaki ? '#FF6B6B' : '#35E6A0';
    ctx.font = 'bold 50px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(formatTaka(transaction.amountPoisha), width / 2, 378);

    // Detail rows
    const rows: Array<[string, string]> = [
      [isEn ? 'Customer' : 'কাস্টমারের নাম', customerName],
      [isEn ? 'Phone' : 'মোবাইল নম্বর', customerPhone],
      [
        isEn ? 'Type' : 'লেনদেনের ধরন',
        isBaki ? (isEn ? 'Due (+)' : 'বাকি (+)') : isEn ? 'Paid (-)' : 'জমা (-)',
      ],
      [isEn ? 'Date' : 'তারিখ', formatBanglaDate(transaction.transactionDate, true)],
      [isEn ? 'Time' : 'সময়', formatBanglaDateTime(transaction.createdTimestamp)],
      [isEn ? 'Status' : 'অবস্থা', statusText],
      [isEn ? 'Note' : 'বিবরণ', transaction.description || '—'],
      [isEn ? 'Receipt ID' : 'রসিদ আইডি', transaction.id.slice(0, 18)],
    ];

    let y = 468;
    for (const [label, value] of rows) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#7F9186';
      ctx.font = '500 22px "Noto Sans Bengali", system-ui, sans-serif';
      ctx.fillText(label, 88, y);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 22px "Noto Sans Bengali", system-ui, sans-serif';
      const clipped = value.length > 34 ? `${value.slice(0, 32)}…` : value;
      ctx.fillText(clipped, width - 88, y);

      ctx.strokeStyle = '#26352D';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(88, y + 20);
      ctx.lineTo(width - 88, y + 20);
      ctx.stroke();
      y += 60;
    }

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = '#7F9186';
    ctx.font = '500 18px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(
      `${shopTitle} · ${isEn ? 'Automated Digital Receipt' : 'স্বয়ংক্রিয় ডিজিটাল খাতা রসিদ'}`,
      width / 2,
      height - 76
    );

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `Receipt-${transaction.id.slice(0, 12)}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <>
      <div className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="modal-enter w-full max-w-lg bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 max-h-[90vh] overflow-y-auto">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-[var(--text-main)]">
                {t('লেনদেনের বিস্তারিত', 'Transaction Details')}
              </h2>
              <p className="text-xs font-mono-num text-[var(--text-muted)]">{transaction.id}</p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('বন্ধ করুন', 'Close')}
              className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--surface-sub)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {mode === 'view' && (
            <div className="space-y-4">
              <div className="bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-2xl p-4 space-y-2.5 text-sm">
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">{t('কাস্টমার:', 'Customer:')}</span>
                  <span className="font-semibold text-[var(--text-main)]">
                    {customer?.name ?? t('অজানা কাস্টমার', 'Unknown Customer')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">{t('ধরন:', 'Type:')}</span>
                  <span
                    className={
                      isBaki
                        ? 'text-[var(--due-text)] font-bold'
                        : 'text-[var(--paid-text)] font-bold'
                    }
                  >
                    {isBaki ? t('বাকি', 'Due') : t('জমা', 'Paid')}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">
                    {t('টাকার পরিমাণ:', 'Amount:')}
                  </span>
                  <span
                    className={`font-bold tabular-nums text-base ${
                      isCancelled
                        ? 'text-[var(--text-muted)] line-through'
                        : isBaki
                        ? 'text-[var(--due-text)]'
                        : 'text-[var(--paid-text)]'
                    }`}
                  >
                    {formatTaka(transaction.amountPoisha)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">
                    {t('লেনদেনের তারিখ:', 'Date:')}
                  </span>
                  <span className="text-[var(--text-main)]">
                    {formatBanglaDate(transaction.transactionDate)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">
                    {t('তৈরির আসল সময়:', 'Created at:')}
                  </span>
                  <span className="text-[var(--text-body)] text-xs">
                    {formatBanglaDateTime(transaction.createdTimestamp)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--text-muted)]">{t('অবস্থা:', 'Status:')}</span>
                  <span
                    className={
                      transaction.status === 'ACTIVE'
                        ? 'text-[var(--paid-text)]'
                        : transaction.status === 'EDITED'
                        ? 'text-[var(--warn-text)]'
                        : 'text-[var(--due-text)]'
                    }
                  >
                    {transaction.status === 'ACTIVE'
                      ? t('সক্রিয়', 'Active')
                      : transaction.status === 'EDITED'
                      ? t('সংশোধিত', 'Edited')
                      : t('বাতিলকৃত', 'Cancelled')}
                  </span>
                </div>
                {transaction.description && (
                  <div className="pt-2 border-t border-[var(--border-subtle)]">
                    <div className="text-xs text-[var(--text-muted)]">
                      {t('বিবরণ:', 'Note:')}
                    </div>
                    <div className="text-sm text-[var(--text-main)] mt-0.5">
                      {transaction.description}
                    </div>
                  </div>
                )}
              </div>

              {!isCancelled && (
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setReason('');
                      setMode('edit');
                    }}
                    className="h-11 rounded-xl bg-[var(--warn-soft)] hover:brightness-95 border border-[var(--warn-border)] text-[var(--warn-text)] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" /> {t('সংশোধন করুন', 'Edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setReason('');
                      setMode('cancel');
                    }}
                    className="h-11 rounded-xl bg-[var(--due-soft)] hover:brightness-95 border border-[var(--due-border)] text-[var(--due-text)] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Ban className="w-4 h-4" /> {t('বাতিল করুন', 'Cancel Entry')}
                  </button>
                </div>
              )}

              {/* Digital Receipt Card Toggle & PNG Download */}
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setShowReceipt((s) => !s)}
                    className="h-11 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-main)] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Receipt className="w-4 h-4 text-[var(--accent-text)]" />
                    {showReceipt
                      ? t('রসিদ লুকান', 'Hide Receipt')
                      : t('ডিজিটাল রসিদ দেখুন', 'View Receipt')}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadReceiptPng}
                    className="h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-4 h-4" /> {t('রসিদ ডাউনলোড', 'Download Receipt')}
                  </button>
                </div>

                {showReceipt && (
                  <div className="rounded-2xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--surface-sub)]">
                    <div
                      className={`px-4 py-3 text-center flex flex-col items-center ${
                        isBaki ? 'bg-[#B91C1C]' : 'bg-[#087F52]'
                      }`}
                    >
                      {isSafeAvatarDataUrl(settings.ownerPhotoDataUrl) && (
                        <img
                          src={settings.ownerPhotoDataUrl}
                          alt={settings.shopName || t('দোকান', 'Shop')}
                          className="w-10 h-10 rounded-full object-cover border border-white/60 mb-1.5"
                        />
                      )}
                      <div className="text-sm font-bold text-white">
                        {settings.shopName || t('হিসাব বন্ধু', 'HisabBondhu')}
                      </div>
                      <div className="text-[11px] text-white/85">
                        {settings.ownerPhone
                          ? isEn
                            ? `Phone: ${formatDigits(settings.ownerPhone)} · Digital Receipt`
                            : `মোবাইল: ${formatDigits(settings.ownerPhone)} · ডিজিটাল রসিদ`
                          : t('ডিজিটাল লেনদেনের রসিদ', 'Digital Transaction Receipt')}
                      </div>
                    </div>
                    <div className="p-4 space-y-2.5 text-xs">
                      <div className="text-center py-2.5 rounded-xl bg-[var(--surface-card)] border border-[var(--border-subtle)]">
                        <div className="text-[var(--text-muted)]">
                          {isBaki
                            ? t('বাকি পরিমাণ', 'Due Amount')
                            : t('জমা পরিমাণ', 'Paid Amount')}
                        </div>
                        <div
                          className={`text-xl font-bold tabular-nums mt-0.5 ${
                            isCancelled
                              ? 'text-[var(--text-muted)] line-through'
                              : isBaki
                              ? 'text-[var(--due-text)]'
                              : 'text-[var(--paid-text)]'
                          }`}
                        >
                          {formatTaka(transaction.amountPoisha)}
                        </div>
                      </div>
                      <div className="flex justify-between text-[var(--text-body)]">
                        <span>{t('কাস্টমার:', 'Customer:')}</span>
                        <span className="text-[var(--text-main)] font-semibold">
                          {customer?.name ?? t('অজানা কাস্টমার', 'Unknown Customer')}
                        </span>
                      </div>
                      <div className="flex justify-between text-[var(--text-body)]">
                        <span>{t('তারিখ:', 'Date:')}</span>
                        <span className="text-[var(--text-main)]">
                          {formatBanglaDate(transaction.transactionDate)}
                        </span>
                      </div>
                      <div className="flex justify-between text-[var(--text-body)]">
                        <span>{t('রসিদ আইডি:', 'Receipt ID:')}</span>
                        <span className="font-mono-num text-[var(--accent-text)]">
                          {transaction.id.slice(0, 14)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Audit History */}
              <div className="pt-2">
                <div className="flex items-center gap-2 text-sm font-bold text-[var(--text-main)] mb-3">
                  <History className="w-4 h-4 text-[var(--warn-text)]" />
                  {t('অডিট ইতিহাস', 'Audit History')} ({formatDigits(txAudits.length)})
                </div>
                {txAudits.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    {t(
                      'এই লেনদেন এখনো কোনো পরিবর্তন বা সংশোধন করা হয়নি।',
                      'No edits or cancellations recorded for this entry.'
                    )}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {txAudits.map((aud) => (
                      <div
                        key={aud.id}
                        className="p-3.5 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-xs space-y-1"
                      >
                        <div className="flex justify-between font-semibold">
                          <span
                            className={
                              aud.action === 'CANCEL' ? 'text-[var(--due-text)]' : 'text-[var(--warn-text)]'
                            }
                          >
                            {aud.action === 'CANCEL'
                              ? t('লেনদেন বাতিল', 'Entry Cancelled')
                              : t('লেনদেন সংশোধন', 'Entry Edited')}
                          </span>
                          <span className="text-[var(--text-muted)]">
                            {formatBanglaDateTime(aud.changedTimestamp)}
                          </span>
                        </div>
                        {aud.action === 'EDIT' && (
                          <>
                            <div className="text-[var(--text-body)]">
                              {t('টাকা:', 'Amount:')} {formatTaka(aud.oldAmountPoisha)} →{' '}
                              <span className="text-[var(--text-main)] font-semibold">
                                {formatTaka(aud.newAmountPoisha)}
                              </span>
                            </div>
                            <div className="text-[var(--text-body)]">
                              {t('তারিখ:', 'Date:')} {formatBanglaDate(aud.oldDate)} →{' '}
                              <span className="text-[var(--text-main)]">
                                {formatBanglaDate(aud.newDate)}
                              </span>
                            </div>
                          </>
                        )}
                        <div className="text-[var(--text-body)]">
                          {t('কারণ:', 'Reason:')}{' '}
                          <span className="text-[var(--text-main)]">{aud.reason}</span>
                        </div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {t('সংশোধনকারী:', 'Changed by:')} {aud.changedBy}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === 'edit' && (
            <div className="space-y-4">
              {error && (
                <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
                  {error}
                </div>
              )}
              <div>
                <div className="flex items-center justify-between mb-1 gap-2">
                  <label className="block text-xs text-[var(--text-body)]">
                    {t('নতুন টাকার পরিমাণ (৳)', 'New Amount (৳)')}
                  </label>
                  {isEditExpression && validEditAmount > 0 && (
                    <span className="text-xs font-bold text-[var(--accent-text)] tabular-nums">
                      = {formatTaka(validEditAmount)}
                    </span>
                  )}
                </div>
                <input
                  ref={editAmountRef}
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  placeholder={t('যেমন: ৫২০ অথবা ১২০+৮৫', 'e.g., 520 or 120+85')}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm font-bold text-[var(--text-main)] tabular-nums focus:outline-none focus:border-[var(--paid-bg)]"
                />
                <div className="flex items-center justify-between gap-2 mt-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {(['+', '-', '×', '÷'] as const).map((op) => (
                      <button
                        key={op}
                        type="button"
                        onClick={() => appendEditCalcToken(op)}
                        aria-label={op}
                        className="min-h-[38px] min-w-[40px] px-2.5 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm font-bold text-[var(--text-main)] cursor-pointer transition-colors"
                      >
                        {op}
                      </button>
                    ))}
                    {isEditExpression && validEditAmount > 0 && (
                      <button
                        type="button"
                        onClick={applyEditCalcEquals}
                        className="min-h-[38px] px-3 rounded-xl bg-[var(--paid-soft)] border border-[var(--paid-border)] text-xs font-bold text-[var(--paid-text)] cursor-pointer whitespace-nowrap"
                      >
                        = {formatTaka(validEditAmount)}
                      </button>
                    )}
                  </div>
                  <span className="hidden sm:inline-flex items-center gap-1 text-[11px] text-[var(--text-muted)]">
                    <Calculator className="w-3.5 h-3.5" />
                    {t('দ্রুত হিসাব', 'Quick calc')}
                  </span>
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('নতুন তারিখ', 'New Date')}
                </label>
                <input
                  type="date"
                  max={todayYmd}
                  value={dateYmd}
                  onChange={(e) => setDateYmd(e.target.value)}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('বিবরণ', 'Note')}
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('সংশোধনের কারণ', 'Reason for Edit')}{' '}
                  <span className="text-[var(--due-text)]">*</span>
                </label>
                <textarea
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t(
                    'কেন পরিবর্তন করছেন তা লিখুন (অডিটে সংরক্ষিত থাকবে)',
                    'Explain why you are editing (saved in audit log)'
                  )}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--warn-text)]"
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="flex-1 h-11 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm text-[var(--text-body)] cursor-pointer"
                >
                  {t('ফিরে যান', 'Back')}
                </button>
                <button
                  type="button"
                  onClick={() => validateAndTriggerPin('edit')}
                  className="flex-1 h-11 rounded-xl bg-[var(--warn-text)] hover:brightness-110 text-white dark:text-[#080B0A] text-sm font-bold cursor-pointer"
                >
                  {t('PIN দিয়ে সংশোধন করুন', 'Save with PIN')}
                </button>
              </div>
            </div>
          )}

          {mode === 'cancel' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)] leading-relaxed">
                {t(
                  'লেনদেন বাতিল করলে এটি হিসাব থেকে বাদ যাবে, তবে অডিট নিরাপত্তার জন্য স্থায়ীভাবে মুছে ফেলা হবে না।',
                  'Cancelling excludes this entry from the balance while keeping an immutable audit trail.'
                )}
              </div>
              {error && (
                <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('বাতিলের কারণ', 'Reason for Cancellation')}{' '}
                  <span className="text-[var(--due-text)]">*</span>
                </label>
                <textarea
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t(
                    'যেমন: ভুল কাস্টমারের নামে এন্ট্রি হয়েছিল',
                    'e.g., Recorded under wrong customer'
                  )}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--due-bg)]"
                />
              </div>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setMode('view')}
                  className="flex-1 h-11 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm text-[var(--text-body)] cursor-pointer"
                >
                  {t('ফিরে যান', 'Back')}
                </button>
                <button
                  type="button"
                  onClick={() => validateAndTriggerPin('cancel')}
                  className="flex-1 h-11 rounded-xl bg-[var(--due-bg)] hover:bg-[var(--due-bg-hover)] text-[var(--due-on-bg)] text-sm font-bold cursor-pointer"
                >
                  {t('PIN দিয়ে বাতিল করুন', 'Cancel with PIN')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <PinConfirmModal
        open={pinModalAction !== null}
        title={
          pinModalAction === 'edit'
            ? t('সংশোধন নিশ্চিত করুন', 'Confirm Edit')
            : t('লেনদেন বাতিল নিশ্চিত করুন', 'Confirm Cancellation')
        }
        description={t(
          'আর্থিক নিরাপত্তার জন্য আপনার PIN দিন।',
          'Enter your PIN to confirm this ledger change.'
        )}
        settings={settings}
        onCancel={() => setPinModalAction(null)}
        onVerified={handlePinVerified}
      />
    </>
  );
};
