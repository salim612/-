import React, { useEffect, useState } from 'react';
import { CheckCircle2, Crown, KeyRound, Send, X } from 'lucide-react';
import {
  fetchUserSubscriptionRequests,
  redeemActivationCode,
  submitSubscriptionPaymentRequest,
} from '../firebase/cloudService';
import {
  CloudUserProfile,
  GlobalAppConfig,
  SubscriptionRequestDoc,
} from '../types/cloud';
import { useLanguage } from '../utils/i18n';
import { registerBackHandler } from '../utils/backNavigation';

interface SubscriptionUpgradeModalProps {
  open: boolean;
  blockingMode: boolean;
  profile: CloudUserProfile;
  appConfig: GlobalAppConfig;
  onClose: () => void;
  onUpgraded: () => Promise<void>;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
  onLogout: () => void;
}

export const SubscriptionUpgradeModal: React.FC<SubscriptionUpgradeModalProps> = ({
  open,
  blockingMode,
  profile,
  appConfig,
  onClose,
  onUpgraded,
  onNotify,
  onLogout,
}) => {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'code' | 'payment'>('code');
  const [codeInput, setCodeInput] = useState('');
  const [paymentMethod, setPaymentMethod] =
    useState<SubscriptionRequestDoc['paymentMethod']>('bKash');
  const [senderPhone, setSenderPhone] = useState('');
  const [trxId, setTrxId] = useState('');
  const [requests, setRequests] = useState<SubscriptionRequestDoc[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setError('');
      fetchUserSubscriptionRequests(profile.uid)
        .then(setRequests)
        .catch(() => {});
    }
  }, [open, profile.uid]);

  useEffect(() => {
    if (!open || blockingMode) return;
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [open, blockingMode, onClose]);

  if (!open) return null;

  const handleRedeemCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!codeInput.trim()) {
      setError(t('Activation Key লিখুন।', 'Enter your Activation Key.'));
      return;
    }
    setBusy(true);
    try {
      await redeemActivationCode(profile.uid, profile.email, codeInput);
      await onUpgraded();
      onNotify(
        'success',
        t(
          'অভিনন্দন! আপনার লাইফটাইম সাবস্ক্রিপশন সক্রিয় হয়েছে।',
          'Congratulations! Your lifetime subscription is now active.'
        )
      );
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t('কোড যাচাই করা যায়নি।', 'Failed to verify code.')
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (senderPhone.trim().length < 6) {
      setError(t('সঠিক প্রেরকের মোবাইল নম্বর দিন।', 'Enter a valid sender mobile number.'));
      return;
    }
    if (trxId.trim().length < 3) {
      setError(t('সঠিক Transaction ID লিখুন।', 'Enter a valid Transaction ID.'));
      return;
    }
    setBusy(true);
    try {
      const created = await submitSubscriptionPaymentRequest({
        uid: profile.uid,
        email: profile.email,
        displayName: profile.displayName,
        paymentMethod,
        senderPhone,
        trxId,
        amountText: appConfig.lifetimePriceText,
      });
      setRequests((prev) => [created, ...prev]);
      setSenderPhone('');
      setTrxId('');
      onNotify(
        'success',
        t(
          'আপনার পেমেন্ট তথ্য অ্যাডমিনের কাছে পাঠানো হয়েছে। অনুমোদনের পর লাইফটাইম চালু হবে।',
          'Payment details sent to admin. Lifetime access will activate once approved.'
        )
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : t('রিকোয়েস্ট পাঠানো যায়নি।', 'Failed to submit request.')
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="modal-enter w-full max-w-lg bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-6 max-h-[92vh] overflow-y-auto space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[var(--paid-soft)] border border-[var(--paid-border)] flex items-center justify-center shrink-0">
              <Crown className="w-5 h-5 text-[var(--paid-text)]" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--text-main)]">
                {t('লাইফটাইম সাবস্ক্রিপশন', 'Lifetime Subscription')}
              </h2>
              <p className="text-xs text-[var(--accent-text)] font-semibold">
                {appConfig.lifetimePriceText}
              </p>
            </div>
          </div>

          {!blockingMode && (
            <button
              type="button"
              onClick={onClose}
              aria-label={t('বন্ধ করুন', 'Close')}
              className="p-2 rounded-xl text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        <div className="p-4 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-xs text-[var(--text-body)] leading-relaxed space-y-1.5">
          <div className="font-semibold text-[var(--text-main)]">
            {t('একবার কিনলেই আজীবন ব্যবহার:', 'Pay once, use forever:')}
          </div>
          <p>
            {t(
              '• সব বিজ্ঞাপন চিরতরে বন্ধ হবে ও সব প্রিমিয়াম সুবিধা আনলক হবে।',
              '• Removes all ads permanently and unlocks all premium features.'
            )}
          </p>
          <p className="text-[var(--accent-text)] pt-1">{appConfig.paymentInstructions}</p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-2xl">
          <button
            type="button"
            onClick={() => {
              setTab('code');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              tab === 'code'
                ? 'bg-[var(--surface-card)] text-[var(--accent-text)] shadow-sm'
                : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
            }`}
          >
            {t('Activation Key আছে', 'Have Activation Key')}
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('payment');
              setError('');
            }}
            className={`py-2.5 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              tab === 'payment'
                ? 'bg-[var(--surface-card)] text-[var(--accent-text)] shadow-sm'
                : 'text-[var(--text-body)] hover:text-[var(--text-main)]'
            }`}
          >
            {t('পেমেন্ট তথ্য পাঠান', 'Submit Payment Info')}
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-xs text-[var(--due-text)]">
            {error}
          </div>
        )}

        {tab === 'code' ? (
          <form onSubmit={handleRedeemCode} className="space-y-4">
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1.5">
                {t('Admin থেকে পাওয়া Activation Key লিখুন', 'Enter Activation Key from Admin')}
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-[var(--text-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="HB-LIFE-XXXXXX"
                  className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl pl-10 pr-4 py-3 text-sm font-mono-num text-[var(--text-main)] placeholder-[var(--text-muted)] uppercase focus:outline-none focus:border-[#00D084]"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <CheckCircle2 className="w-4 h-4" />
              {busy ? t('যাচাই হচ্ছে...', 'Verifying...') : t('লাইফটাইম সক্রিয় করুন', 'Activate Lifetime')}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSubmitPayment} className="space-y-3.5">
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('পেমেন্ট মাধ্যম', 'Payment Method')}
              </label>
              <select
                value={paymentMethod}
                onChange={(e) =>
                  setPaymentMethod(
                    e.target.value as SubscriptionRequestDoc['paymentMethod']
                  )
                }
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-3.5 py-2.5 text-sm text-[var(--text-main)] focus:outline-none focus:border-[#00D084]"
              >
                <option value="bKash">bKash</option>
                <option value="Nagad">Nagad</option>
                <option value="Rocket">Rocket</option>
                <option value="Bank">Bank Transfer</option>
                <option value="Other">{t('অন্যান্য', 'Other')}</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                {t('যে নম্বর থেকে টাকা পাঠিয়েছেন', 'Sender Mobile Number')}
              </label>
              <input
                type="tel"
                value={senderPhone}
                onChange={(e) => setSenderPhone(e.target.value)}
                placeholder="017XXXXXXXX"
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#00D084]"
              />
            </div>
            <div>
              <label className="block text-xs text-[var(--text-body)] mb-1">
                Transaction ID (TrxID)
              </label>
              <input
                type="text"
                value={trxId}
                onChange={(e) => setTrxId(e.target.value)}
                placeholder={t('যেমন: 9K7A2B1C', 'e.g. 9K7A2B1C')}
                className="w-full bg-[var(--surface-sub)] border border-[var(--border-subtle)] rounded-xl px-4 py-2.5 text-sm font-mono-num text-[var(--text-main)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[#00D084]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full h-12 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <Send className="w-4 h-4" />
              {busy ? t('পাঠানো হচ্ছে...', 'Submitting...') : t('অনুমোদনের জন্য পাঠান', 'Submit for Approval')}
            </button>
          </form>
        )}

        {requests.length > 0 && (
          <div className="pt-2 border-t border-[var(--border-subtle)] space-y-2">
            <div className="text-xs font-bold text-[var(--text-main)]">
              {t('আপনার পূর্বের রিকোয়েস্ট', 'Your Previous Requests')}
            </div>
            {requests.slice(0, 3).map((r) => (
              <div
                key={r.id}
                className="p-3 rounded-xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-xs flex items-center justify-between gap-2"
              >
                <div>
                  <div className="text-[var(--text-main)] font-semibold">
                    {r.paymentMethod} · {r.trxId}
                  </div>
                  {r.adminNote && (
                    <div className="text-[11px] text-[var(--text-muted)]">{r.adminNote}</div>
                  )}
                </div>
                <span
                  className={
                    r.status === 'approved'
                      ? 'text-[var(--paid-text)] font-bold'
                      : r.status === 'rejected'
                      ? 'text-[var(--due-text)] font-bold'
                      : 'text-[var(--warn-text)] font-bold'
                  }
                >
                  {r.status === 'approved'
                    ? t('অনুমোদিত', 'Approved')
                    : r.status === 'rejected'
                    ? t('বাতিল', 'Rejected')
                    : t('অপেক্ষমাণ', 'Pending')}
                </span>
              </div>
            ))}
          </div>
        )}

        {blockingMode && (
          <button
            type="button"
            onClick={onLogout}
            className="w-full py-2 text-xs text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
          >
            {t('অন্য অ্যাকাউন্ট দিয়ে লগইন করুন', 'Sign in with another account')}
          </button>
        )}
      </div>
    </div>
  );
};
