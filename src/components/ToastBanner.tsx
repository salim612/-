import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useLanguage } from '../utils/i18n';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'warning';
  text: string;
}

interface ToastBannerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export const ToastBanner: React.FC<ToastBannerProps> = ({ toasts, onDismiss }) => {
  const { t } = useLanguage();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none">
      {toasts.map((toast) => {
        const borderClass =
          toast.type === 'success'
            ? 'border-[var(--paid-border)]'
            : toast.type === 'error'
            ? 'border-[var(--due-border)]'
            : 'border-[var(--warn-border)]';

        return (
          <div
            key={toast.id}
            role="status"
            className={`toast-enter pointer-events-auto flex items-start gap-3 p-3.5 rounded-2xl bg-[var(--surface-card)] border shadow-xl text-[var(--text-main)] backdrop-blur-md ${borderClass}`}
          >
            {toast.type === 'success' && (
              <CheckCircle2 className="w-5 h-5 text-[var(--paid-text)] shrink-0 mt-0.5" />
            )}
            {toast.type === 'error' && (
              <AlertCircle className="w-5 h-5 text-[var(--due-text)] shrink-0 mt-0.5" />
            )}
            {toast.type === 'warning' && (
              <Info className="w-5 h-5 text-[var(--warn-text)] shrink-0 mt-0.5" />
            )}
            <p className="text-sm text-[var(--text-main)] flex-1 leading-snug">{toast.text}</p>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label={t('বন্ধ করুন', 'Close')}
              className="text-[var(--text-muted)] hover:text-[var(--text-main)] p-0.5 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
