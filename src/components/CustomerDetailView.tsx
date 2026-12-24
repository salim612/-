import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  Calendar,
  CalendarClock,
  Camera,
  Check,
  Copy,
  Edit3,
  FileImage,
  MapPin,
  MessageCircle,
  MessageSquare,
  Phone,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { Customer, CustomerBalanceSummary, Transaction } from '../types/ledger';
import { registerBackHandler } from '../utils/backNavigation';
import { evaluateCustomerTrust } from '../utils/customerTrust';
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
import { CustomerAvatar } from './CustomerAvatar';

interface CustomerDetailViewProps {
  shopName: string;
  ownerPhone?: string;
  ownerPhotoUrl?: string;
  customer: Customer;
  balance: CustomerBalanceSummary;
  transactions: Transaction[];
  onBack: () => void;
  onAddBaki: () => void;
  onAddJoma: () => void;
  onSelectTransaction: (txn: Transaction) => void;
  onUpdateCustomer: (updates: {
    name: string;
    phone: string;
    address: string;
    photoDataUrl?: string;
    dueDate?: string;
  }) => Promise<void>;
  onDeleteCustomer: () => Promise<void>;
  onToggleArchive?: (archived: boolean) => Promise<void>;
  onNotify?: (type: 'success' | 'error' | 'warning', text: string) => void;
}

function normalizeBdPhoneForWa(rawPhone: string): string {
  const digits = toEnglishDigits(rawPhone).replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('880')) return digits;
  if (digits.startsWith('01') && digits.length === 11) return `88${digits}`;
  return digits;
}

export const CustomerDetailView: React.FC<CustomerDetailViewProps> = ({
  shopName,
  ownerPhone,
  ownerPhotoUrl,
  customer,
  balance,
  transactions,
  onBack,
  onAddBaki,
  onAddJoma,
  onSelectTransaction,
  onUpdateCustomer,
  onDeleteCustomer,
  onToggleArchive,
  onNotify,
}) => {
  const { isEn, t } = useLanguage();
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [editName, setEditName] = useState(customer.name);
  const [editPhone, setEditPhone] = useState(customer.phone);
  const [editAddress, setEditAddress] = useState(customer.address);
  const [editPhoto, setEditPhoto] = useState(customer.photoDataUrl || '');
  const [editDueDate, setEditDueDate] = useState(customer.dueDate || '');
  const [editError, setEditError] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedReminder, setCopiedReminder] = useState(false);
  const [reminderTone, setReminderTone] = useState<'formal' | 'friendly' | 'halkhata'>('formal');
  const editPhotoInputRef = useRef<HTMLInputElement>(null);
  const todayYmd = getTodayYmd();
  const trustBadge = evaluateCustomerTrust(customer, balance, todayYmd);

  useEffect(() => {
    if (!showEditModal && !showDeleteConfirm) return;
    return registerBackHandler(() => {
      if (showDeleteConfirm) {
        if (!deleting) setShowDeleteConfirm(false);
        return true;
      }
      if (showEditModal) {
        if (!saving) setShowEditModal(false);
        return true;
      }
      return false;
    });
  }, [showEditModal, showDeleteConfirm, deleting, saving]);

  const sortedTransactions = useMemo(() => {
    return [...transactions].sort((a, b) => {
      if (a.transactionDate !== b.transactionDate) {
        return b.transactionDate.localeCompare(a.transactionDate);
      }
      return b.createdTimestamp.localeCompare(a.createdTimestamp);
    });
  }, [transactions]);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError('');
    if (!editName.trim()) {
      setEditError(t('কাস্টমারের নাম খালি রাখা যাবে না।', 'Customer name cannot be empty.'));
      return;
    }
    setSaving(true);
    try {
      await onUpdateCustomer({
        name: editName.trim(),
        phone: editPhone.trim(),
        address: editAddress.trim(),
        photoDataUrl: editPhoto,
        dueDate: editDueDate || '',
      });
      setShowEditModal(false);
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : t('তথ্য আপডেট করা যায়নি।', 'Failed to update customer.')
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSelectEditPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setEditError('');
    try {
      const compressed = await compressProfilePhoto(file);
      setEditPhoto(compressed);
    } catch (err) {
      setEditError(
        err instanceof Error
          ? err.message
          : t('ছবি আপলোড করা যায়নি।', 'Failed to upload photo.')
      );
    }
  };

  const handleDownloadStatementPng = async () => {
    const recentActive = sortedTransactions.filter((tx) => tx.status !== 'CANCELLED').slice(0, 8);
    const canvas = document.createElement('canvas');
    const width = 860;
    const rowHeight = 54;
    const height = 560 + Math.max(1, recentActive.length) * rowHeight + 80;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const activeShop = shopName || t('হিসাব বন্ধু', 'HisabBondhu');
    const shopPhone = ownerPhone ? formatDigits(ownerPhone) : '';

    // Background & card
    ctx.fillStyle = '#080B0A';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#111815';
    ctx.strokeStyle = '#26352D';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(36, 36, width - 72, height - 72, 28);
    ctx.fill();
    ctx.stroke();

    // Header banner
    ctx.fillStyle = '#087F52';
    ctx.beginPath();
    ctx.roundRect(36, 36, width - 72, 165, [28, 28, 0, 0]);
    ctx.fill();

    let titleY = 98;
    if (isSafeAvatarDataUrl(ownerPhotoUrl)) {
      try {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error('load failed'));
          el.src = ownerPhotoUrl;
        });
        ctx.save();
        ctx.beginPath();
        ctx.arc(106, 118, 36, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
        ctx.drawImage(img, 70, 82, 72, 72);
        ctx.restore();
        titleY = 96;
      } catch {
        // Fallback text header
      }
    }

    const leftX = isSafeAvatarDataUrl(ownerPhotoUrl) ? 162 : 76;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(activeShop, leftX, titleY);

    ctx.fillStyle = '#D7F9EA';
    ctx.font = '500 20px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(
      shopPhone
        ? isEn
          ? `Phone: ${shopPhone} · Customer Statement`
          : `মোবাইল: ${shopPhone} · কাস্টমার হিসাব বিবরণী`
        : isEn
        ? 'Customer Account Statement'
        : 'কাস্টমার হিসাব বিবরণী (Statement)',
      leftX,
      titleY + 38
    );

    ctx.textAlign = 'right';
    ctx.font = '500 18px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(
      `${isEn ? 'Date' : 'তারিখ'}: ${formatBanglaDate(todayYmd)}`,
      width - 76,
      174
    );

    // Customer identity & balance boxes
    ctx.textAlign = 'left';
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 26px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(customer.name, 76, 250);
    ctx.fillStyle = '#B8C5BD';
    ctx.font = '500 19px "Noto Sans Bengali", system-ui, sans-serif';
    const metaLine = [
      customer.phone
        ? `${isEn ? 'Phone' : 'মোবাইল'}: ${formatDigits(customer.phone)}`
        : '',
      customer.address || '',
    ]
      .filter(Boolean)
      .join(' · ');
    if (metaLine) {
      ctx.fillText(metaLine.slice(0, 56), 76, 282);
    }

    // 3 summary boxes
    const boxY = 312;
    const boxW = (width - 152 - 24) / 3;
    const cards = [
      {
        label:
          balance.advancePoisha > 0
            ? isEn
              ? 'Current Advance'
              : 'বর্তমান অগ্রিম'
            : isEn
            ? 'Current Due'
            : 'বর্তমান বাকি',
        value:
          balance.advancePoisha > 0
            ? formatTaka(balance.advancePoisha)
            : formatTaka(balance.bakiPoisha),
        color: balance.advancePoisha > 0 ? '#60A5FA' : '#FF6B6B',
      },
      {
        label: isEn ? 'Total Due' : 'সর্বমোট বাকি',
        value: formatTaka(balance.totalBakiPoisha),
        color: '#FF6B6B',
      },
      {
        label: isEn ? 'Total Paid' : 'সর্বমোট জমা',
        value: formatTaka(balance.totalJomaPoisha),
        color: '#35E6A0',
      },
    ];
    cards.forEach((c, idx) => {
      const bx = 76 + idx * (boxW + 12);
      ctx.fillStyle = '#17211B';
      ctx.strokeStyle = '#26352D';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(bx, boxY, boxW, 108, 16);
      ctx.fill();
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = '#B8C5BD';
      ctx.font = '500 18px "Noto Sans Bengali", system-ui, sans-serif';
      ctx.fillText(c.label, bx + boxW / 2, boxY + 38);
      ctx.fillStyle = c.color;
      ctx.font = 'bold 26px "Noto Sans Bengali", system-ui, sans-serif';
      ctx.fillText(c.value, bx + boxW / 2, boxY + 80);
    });

    // Recent transactions table header
    ctx.textAlign = 'left';
    ctx.fillStyle = '#B8C5BD';
    ctx.font = 'bold 20px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(
      isEn
        ? `Recent Transactions (Last ${recentActive.length})`
        : `সাম্প্রতিক লেনদেন (সর্বশেষ ${formatDigits(recentActive.length)}টি)`,
      76,
      468
    );

    let y = 516;
    if (recentActive.length === 0) {
      ctx.fillStyle = '#7F9186';
      ctx.font = '500 20px "Noto Sans Bengali", system-ui, sans-serif';
      ctx.fillText(isEn ? 'No active transactions.' : 'কোনো সক্রিয় লেনদেন নেই।', 76, y);
    } else {
      for (const txn of recentActive) {
        const isBaki = txn.type === 'BAKI';
        ctx.textAlign = 'left';
        ctx.fillStyle = isBaki ? '#FF6B6B' : '#35E6A0';
        ctx.font = 'bold 20px "Noto Sans Bengali", system-ui, sans-serif';
        ctx.fillText(isBaki ? (isEn ? 'Due' : 'বাকি') : isEn ? 'Paid' : 'জমা', 76, y);

        ctx.fillStyle = '#B8C5BD';
        ctx.font = '500 19px "Noto Sans Bengali", system-ui, sans-serif';
        const descText = `${formatBanglaDate(txn.transactionDate)}${
          txn.description ? ` · ${txn.description}` : ''
        }`;
        ctx.fillText(
          descText.length > 34 ? `${descText.slice(0, 32)}…` : descText,
          155,
          y
        );

        ctx.textAlign = 'right';
        ctx.fillStyle = isBaki ? '#FF6B6B' : '#35E6A0';
        ctx.font = 'bold 21px "Noto Sans Bengali", system-ui, sans-serif';
        ctx.fillText(
          `${isBaki ? '+' : '-'} ${formatTaka(txn.amountPoisha)}`,
          width - 76,
          y
        );

        ctx.strokeStyle = '#26352D';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(76, y + 18);
        ctx.lineTo(width - 76, y + 18);
        ctx.stroke();
        y += rowHeight;
      }
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#7F9186';
    ctx.font = '500 18px "Noto Sans Bengali", system-ui, sans-serif';
    ctx.fillText(
      `${activeShop} · ${isEn ? 'Digital Account Statement' : 'ডিজিটাল হিসাব বিবরণী'}`,
      width / 2,
      height - 68
    );

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `Statement-${customer.name.replace(/\s+/g, '_')}.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    onNotify?.(
      'success',
      t('কাস্টমার স্টেটমেন্ট কার্ড PNG ডাউনলোড হয়েছে।', 'Customer statement card PNG downloaded.')
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label={t('ফিরে যান', 'Go Back')}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-main)] cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <CustomerAvatar
            name={customer.name}
            photoUrl={customer.photoDataUrl}
            size="lg"
          />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl sm:text-2xl font-bold text-[var(--text-main)]">
                {customer.name}
              </h1>
              {customer.archived && (
                <span className="text-xs text-[var(--warn-text)]">· {t('আর্কাইভ করা', 'Archived')}</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-body)] mt-1">
              <span className={`font-semibold ${trustBadge.textClass}`}>
                {isEn ? trustBadge.labelEn : trustBadge.labelBn}
              </span>
              {customer.phone && (
                <span className="inline-flex items-center gap-1">
                  · <Phone className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  {formatDigits(customer.phone)}
                </span>
              )}
              {customer.address && (
                <span className="inline-flex items-center gap-1">
                  · <MapPin className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  {customer.address}
                </span>
              )}
              {customer.dueDate && balance.bakiPoisha > 0 && (
                <span
                  className={`inline-flex items-center gap-1 ${
                    customer.dueDate <= todayYmd ? 'text-[var(--warn-text)] font-semibold' : ''
                  }`}
                >
                  · <CalendarClock className="w-3.5 h-3.5" />
                  {t('তাগাদা:', 'Due date:')} {formatBanglaDate(customer.dueDate)}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {customer.phone && (
            <a
              href={`tel:${customer.phone}`}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center gap-1.5 text-xs font-medium text-[var(--paid-text)]"
            >
              <Phone className="w-4 h-4" /> {t('কল', 'Call')}
            </a>
          )}
          <button
            type="button"
            onClick={handleDownloadStatementPng}
            className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center gap-1.5 text-xs font-medium text-[var(--accent-text)] cursor-pointer whitespace-nowrap"
          >
            <FileImage className="w-4 h-4" /> {t('স্টেটমেন্ট কার্ড', 'Statement Card')}
          </button>
          <button
            type="button"
            onClick={() => {
              setEditName(customer.name);
              setEditPhone(customer.phone);
              setEditAddress(customer.address);
              setEditPhoto(customer.photoDataUrl || '');
              setEditDueDate(customer.dueDate || '');
              setEditError('');
              setShowEditModal(true);
            }}
            className="min-h-[44px] px-3.5 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center gap-1.5 text-xs font-medium text-[var(--text-main)] cursor-pointer"
          >
            <Edit3 className="w-4 h-4 text-[var(--text-body)]" /> {t('সম্পাদনা', 'Edit')}
          </button>
          {onToggleArchive && (
            <button
              type="button"
              disabled={archiving}
              onClick={async () => {
                setArchiving(true);
                try {
                  await onToggleArchive(!customer.archived);
                } finally {
                  setArchiving(false);
                }
              }}
              className="min-h-[44px] px-3.5 rounded-xl bg-[var(--warn-soft)] hover:brightness-95 border border-[var(--warn-border)] flex items-center gap-1.5 text-xs font-semibold text-[var(--warn-text)] cursor-pointer disabled:opacity-50"
            >
              {customer.archived ? (
                <>
                  <ArchiveRestore className="w-4 h-4" /> {t('পুনরুদ্ধার', 'Restore')}
                </>
              ) : (
                <>
                  <Archive className="w-4 h-4" /> {t('আর্কাইভ', 'Archive')}
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDeleteConfirm(true)}
            className="min-h-[44px] px-3.5 rounded-xl bg-[var(--due-soft)] hover:brightness-95 border border-[var(--due-border)] flex items-center gap-1.5 text-xs font-bold text-[var(--due-text)] cursor-pointer"
          >
            <Trash2 className="w-4 h-4" /> {t('ডিলিট', 'Delete')}
          </button>
        </div>
      </div>

      {/* Balance Card */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 sm:p-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="bg-[var(--due-soft)] rounded-xl p-4">
            <div className="text-xs font-medium text-[var(--due-text)]">
              {t('বর্তমান বাকি', 'Current Due')}
            </div>
            <div className="text-2xl font-bold text-[var(--due-text)] tabular-nums mt-1">
              {formatTaka(balance.bakiPoisha)}
            </div>
          </div>
          <div className="bg-[var(--advance-soft)] rounded-xl p-4">
            <div className="text-xs font-medium text-[var(--advance-text)]">
              {t('বর্তমান অগ্রিম', 'Current Advance')}
            </div>
            <div className="text-2xl font-bold text-[var(--advance-text)] tabular-nums mt-1">
              {formatTaka(balance.advancePoisha)}
            </div>
          </div>
          <div className="bg-[var(--surface-sub)] rounded-xl p-4">
            <div className="text-xs text-[var(--text-body)]">
              {t('মোট বাকি লেনদেন', 'Total Due Entries')}
            </div>
            <div className="text-lg font-bold text-[var(--text-main)] tabular-nums mt-1">
              {formatDigits(balance.bakiCount)}
              {t('টি', '')}
            </div>
            <div className="text-xs text-[var(--due-text)] tabular-nums font-medium">
              {formatTaka(balance.totalBakiPoisha)}
            </div>
          </div>
          <div className="bg-[var(--surface-sub)] rounded-xl p-4">
            <div className="text-xs text-[var(--text-body)]">
              {t('মোট জমা লেনদেন', 'Total Paid Entries')}
            </div>
            <div className="text-lg font-bold text-[var(--text-main)] tabular-nums mt-1">
              {formatDigits(balance.jomaCount)}
              {t('টি', '')}
            </div>
            <div className="text-xs text-[var(--paid-text)] tabular-nums font-medium">
              {formatTaka(balance.totalJomaPoisha)}
            </div>
          </div>
        </div>

        {/* Due / Paid Buttons */}
        {!customer.archived ? (
          <div className="grid grid-cols-2 gap-3 mt-5">
            <button
              type="button"
              onClick={onAddBaki}
              className="min-h-[52px] rounded-2xl bg-[var(--due-bg)] hover:bg-[var(--due-bg-hover)] text-[var(--due-on-bg)] font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-5 h-5" /> {t('বাকি', 'Due')}
            </button>
            <button
              type="button"
              onClick={onAddJoma}
              className="min-h-[52px] rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-5 h-5" /> {t('জমা', 'Paid')}
            </button>
          </div>
        ) : (
          <div className="mt-4 p-3 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn-border)] text-xs text-[var(--warn-text)]">
            {t(
              'এই কাস্টমার আর্কাইভ করা অবস্থায় আছেন। নতুন লেনদেন যোগ করতে প্রথমে পুনরুদ্ধার করুন।',
              'This customer is archived. Restore them first to add new transactions.'
            )}
          </div>
        )}
      </div>

      {/* One-Tap Baki Reminder */}
      {!customer.archived && balance.bakiPoisha > 0 && (() => {
        const activeShop = shopName || t('হিসাব বন্ধু', 'HisabBondhu');
        const amountText = formatTaka(balance.bakiPoisha);
        const dateText = formatBanglaDate(getTodayYmd());
        const reminderText =
          reminderTone === 'friendly'
            ? isEn
              ? `Hi ${customer.name}! Hope you are doing well 😊 Just a friendly reminder that your balance at ${activeShop} is ${amountText}. Drop by anytime to freshen up the ledger! Thank you.`
              : `আসসালামু আলাইকুম ${customer.name} ভাই, কেমন আছেন? 😊 ${activeShop}-এর খাতায় আপনার ${amountText} বাকি জমে আছে। চা-বিস্কুট তো অনেক হলো—সুবিধামতো একটু এসে খাতার পাতাটা হালকা করে দিয়ে যাবেন! ধন্যবাদ।`
            : reminderTone === 'halkhata'
            ? isEn
              ? `Warm greetings ${customer.name}! 🌸 Thank you for your wonderful bond with ${activeShop}. Your current ledger balance is ${amountText} (as of ${dateText}). We warmly welcome you to settle it and start a fresh page!`
              : `শুভ হালখাতা ও আন্তরিক শুভেচ্ছা ${customer.name}! 🌸 ${activeShop}-এর সাথে আপনার সুসম্পর্ক চিরদিন অটুট থাকুক। আপনার বর্তমান হিসাব ${amountText} (${dateText} পর্যন্ত)—সুযোগমতো পরিশোধ করে নতুন খাতায় যুক্ত হওয়ার আমন্ত্রণ রইল। ধন্যবাদ।`
            : isEn
            ? `Hello ${customer.name},\nYour current due at ${activeShop} is ${amountText} (as of ${dateText}).\nPlease clear the due at your convenience. Thank you.`
            : `আসসালামু আলাইকুম ${customer.name},\n${activeShop}-এ আপনার বর্তমান বাকি পরিমাণ ${amountText} (${dateText} পর্যন্ত)।\nসুবিধামতো বাকি টাকা পরিশোধ করার অনুরোধ রইল। ধন্যবাদ।`;
        const encodedText = encodeURIComponent(reminderText);
        const waPhone = normalizeBdPhoneForWa(customer.phone);
        const waHref = waPhone
          ? `https://wa.me/${waPhone}?text=${encodedText}`
          : `https://wa.me/?text=${encodedText}`;
        const smsPhone = toEnglishDigits(customer.phone).replace(/[^\d+]/g, '');
        const smsHref = smsPhone
          ? `sms:${smsPhone}?body=${encodedText}`
          : `sms:?body=${encodedText}`;

        return (
          <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-[var(--text-main)]">
                  {t('স্মার্ট বাকি রিমাইন্ডার পাঠান', 'Send Smart Due Reminder')}
                </h2>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  {t(
                    'পছন্দের ধরন বেছে নিয়ে WhatsApp বা SMS-এ পাঠান',
                    'Choose a message style and send via WhatsApp or SMS'
                  )}
                </p>
              </div>
              <span className="text-sm font-bold text-[var(--due-text)] tabular-nums">
                {amountText}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 p-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl">
              {(
                [
                  { id: 'formal', label: t('ভদ্র ও ফরমাল', 'Formal') },
                  { id: 'friendly', label: t('মিষ্টি তাগাদা', 'Friendly') },
                  { id: 'halkhata', label: t('হালখাতা শুভেচ্ছা', 'Hal-Khata') },
                ] as const
              ).map((tone) => (
                <button
                  key={tone.id}
                  type="button"
                  onClick={() => setReminderTone(tone.id)}
                  className={`min-h-[38px] px-2 rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer truncate ${
                    reminderTone === tone.id
                      ? 'bg-[var(--surface-card)] text-[var(--accent-text)] border border-[var(--paid-border)]'
                      : 'text-[var(--text-body)] hover:text-[var(--text-main)] border border-transparent'
                  }`}
                >
                  {tone.label}
                </button>
              ))}
            </div>

            <div className="p-3 rounded-xl bg-[var(--surface-sub)] text-xs text-[var(--text-body)] whitespace-pre-line leading-relaxed">
              {reminderText}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <a
                href={waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] px-4 rounded-xl bg-[var(--paid-soft)] hover:brightness-95 border border-[var(--paid-border)] text-xs font-bold text-[var(--paid-text)] flex items-center justify-center gap-2 transition-all whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                {t('WhatsApp রিমাইন্ডার', 'WhatsApp Reminder')}
              </a>

              <a
                href={smsHref}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--advance-soft)] hover:brightness-95 border border-[var(--advance-border)] text-xs font-bold text-[var(--advance-text)] flex items-center justify-center gap-2 transition-all whitespace-nowrap"
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                {t('SMS পাঠান', 'Send SMS')}
              </a>

              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(reminderText);
                    setCopiedReminder(true);
                    setTimeout(() => setCopiedReminder(false), 2000);
                    onNotify?.(
                      'success',
                      t('রিমাইন্ডার মেসেজ কপি করা হয়েছে।', 'Reminder message copied.')
                    );
                  } catch {
                    onNotify?.(
                      'warning',
                      t('কপি করা সম্ভব হয়নি।', 'Could not copy message.')
                    );
                  }
                }}
                className="min-h-[44px] px-4 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-main)] flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedReminder ? (
                  <>
                    <Check className="w-4 h-4 text-[var(--paid-text)]" /> {t('কপি হয়েছে', 'Copied')}
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 text-[var(--text-body)]" />
                    {t('মেসেজ কপি করুন', 'Copy Message')}
                  </>
                )}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Transaction History */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-2xl p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-[var(--text-main)]">
            {t('লেনদেনের ইতিহাস', 'Transaction History')}
          </h2>
          <span className="text-xs text-[var(--text-muted)]">
            {t('মোট', 'Total')} {formatDigits(sortedTransactions.length)}
            {t('টি রেকর্ড', ' records')}
          </span>
        </div>

        {sortedTransactions.length === 0 ? (
          <div className="py-10 text-center text-sm text-[var(--text-muted)]">
            {t('এই কাস্টমারের এখনো কোনো লেনদেন নেই।', 'No transactions for this customer yet.')}
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-subtle)]">
            {sortedTransactions.map((txn) => {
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
                  className="py-3.5 px-2 -mx-2 rounded-xl hover:bg-[var(--surface-sub)] transition-colors flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <span
                        className={
                          isCancelled
                            ? 'text-[var(--text-muted)] line-through'
                            : isBaki
                            ? 'text-[var(--due-text)]'
                            : 'text-[var(--paid-text)]'
                        }
                      >
                        {isBaki ? t('বাকি', 'Due') : t('জমা', 'Paid')}
                      </span>
                      <span className="text-xs font-normal text-[var(--text-muted)]">
                        ·{' '}
                        {txn.status === 'ACTIVE'
                          ? t('সক্রিয়', 'Active')
                          : txn.status === 'EDITED'
                          ? t('সংশোধিত', 'Edited')
                          : t('বাতিল', 'Cancelled')}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-body)] mt-0.5">
                      {formatBanglaDate(txn.transactionDate)} ·{' '}
                      {formatBanglaTime(txn.createdTimestamp)}
                    </div>
                    {txn.description && (
                      <div className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                        {txn.description}
                      </div>
                    )}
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
            })}
          </div>
        )}
      </div>

      {/* Edit Customer Modal */}
      {showEditModal && (
        <div className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="modal-enter w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-[var(--text-main)]">
                {t('কাস্টমারের তথ্য সংশোধন', 'Edit Customer Info')}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              {editError && (
                <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
                  {editError}
                </div>
              )}
              <div className="flex items-center gap-4 p-3 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)]">
                <CustomerAvatar
                  name={editName || customer.name}
                  photoUrl={editPhoto}
                  size="lg"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="text-xs font-medium text-[var(--text-body)]">
                    {t('কাস্টমারের প্রোফাইল ছবি', 'Customer Profile Photo')}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => editPhotoInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-hover)] border border-[var(--paid-border)] text-xs font-semibold text-[var(--accent-text)] flex items-center gap-1.5 cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {editPhoto
                        ? t('ছবি পরিবর্তন', 'Change Photo')
                        : t('ছবি আপলোড', 'Upload Photo')}
                    </button>
                    {editPhoto && (
                      <button
                        type="button"
                        onClick={() => setEditPhoto('')}
                        className="px-3 py-1.5 rounded-xl bg-[var(--surface-card)] border border-[var(--due-border)] text-xs text-[var(--due-text)] flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> {t('মুছুন', 'Remove')}
                      </button>
                    )}
                  </div>
                  <input
                    ref={editPhotoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleSelectEditPhoto}
                    className="hidden"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('নাম *', 'Name *')}
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('মোবাইল নম্বর', 'Mobile Number')}
                </label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>
              <div>
                <label className="block text-xs text-[var(--text-body)] mb-1">
                  {t('ঠিকানা', 'Address')}
                </label>
                <input
                  type="text"
                  value={editAddress}
                  onChange={(e) => setEditAddress(e.target.value)}
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs text-[var(--text-body)]">
                    {t('টাকা দেওয়ার সম্ভাব্য তারিখ (তাগাদা)', 'Expected Due Date')}
                  </label>
                  {editDueDate && (
                    <button
                      type="button"
                      onClick={() => setEditDueDate('')}
                      className="text-[11px] text-[var(--due-text)] hover:underline cursor-pointer"
                    >
                      {t('তারিখ মুছুন', 'Clear Date')}
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-[var(--text-muted)] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="hb-date-input w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[var(--paid-bg)]"
                  />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="flex-1 h-11 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm text-[var(--text-body)] cursor-pointer"
                >
                  {t('বাতিল', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-sm font-bold cursor-pointer"
                >
                  {saving ? t('সংরক্ষণ...', 'Saving...') : t('আপডেট করুন', 'Update')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permanent Customer Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="modal-enter w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[var(--due-text)]">
              <Trash2 className="w-5 h-5 shrink-0" />
              <h3 className="text-lg font-bold text-[var(--text-main)]">
                {t('কাস্টমার ডিলিট করুন', 'Delete Customer')}
              </h3>
            </div>
            <p className="text-sm text-[var(--text-body)] leading-relaxed">
              {isEn ? (
                <>
                  Are you sure you want to permanently delete{' '}
                  <span className="font-bold text-[var(--text-main)]">
                    &ldquo;{customer.name}&rdquo;
                  </span>
                  ? Their profile and{' '}
                  {transactions.length > 0
                    ? `all ${transactions.length} transactions & history`
                    : 'all information'}{' '}
                  will be permanently removed from this device and the cloud.
                </>
              ) : (
                <>
                  আপনি কি নিশ্চিত যে{' '}
                  <span className="font-bold text-[var(--text-main)]">
                    &ldquo;{customer.name}&rdquo;
                  </span>
                  -কে স্থায়ীভাবে ডিলিট করতে চান? এতে এই কাস্টমারের প্রোফাইল এবং{' '}
                  {transactions.length > 0
                    ? `সকল ${formatDigits(transactions.length)}টি লেনদেন ও ইতিহাস`
                    : 'সকল তথ্য'}{' '}
                  ডিভাইস ও ক্লাউড থেকে সম্পূর্ণভাবে মুছে যাবে।
                </>
              )}
            </p>
            <div className="flex gap-3 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 h-11 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-sm text-[var(--text-body)] cursor-pointer"
              >
                {t('বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await onDeleteCustomer();
                    setShowDeleteConfirm(false);
                  } finally {
                    setDeleting(false);
                  }
                }}
                className="flex-1 h-11 rounded-xl bg-[var(--due-bg)] hover:bg-[var(--due-bg-hover)] disabled:opacity-60 text-[var(--due-on-bg)] font-bold text-sm flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {deleting
                  ? t('ডিলিট হচ্ছে...', 'Deleting...')
                  : t('হ্যাঁ, সব ডিলিট করুন', 'Yes, Delete All')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
