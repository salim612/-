import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { getCurrentLanguage } from '../utils/i18n';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '',
    };
  }

  render() {
    if (this.state.hasError) {
      const isEn = getCurrentLanguage() === 'en';
      let friendly =
        this.state.message ||
        (isEn ? 'An unexpected error occurred.' : 'অপ্রত্যাশিত একটি ত্রুটি ঘটেছে।');
      if (friendly.includes('permission') || friendly.includes('PERMISSION_DENIED')) {
        friendly = isEn
          ? 'Permission or security verification failed. Please try again.'
          : 'অনুমতি বা নিরাপত্তা যাচাইয়ে সমস্যা হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।';
      }
      return (
        <div className="min-h-screen bg-[var(--surface-canvas)] text-[var(--text-main)] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[var(--surface-card)] border border-[var(--due-border)] rounded-3xl p-6 text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-[var(--due-soft)] flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6 text-[var(--due-text)]" />
            </div>
            <h2 className="text-lg font-bold text-[var(--text-main)]">
              {isEn ? 'Something Went Wrong' : 'সমস্যা দেখা দিয়েছে'}
            </h2>
            <p className="text-sm text-[var(--text-body)] leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full h-11 rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] font-bold text-sm flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              {isEn ? 'Reload App' : 'পুনরায় লোড করুন'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
