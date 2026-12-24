import React, { useEffect, useRef } from 'react';
import { Award, Sparkles, X } from 'lucide-react';
import { registerBackHandler } from '../utils/backNavigation';
import { formatTaka } from '../utils/formatters';
import { useLanguage } from '../utils/i18n';

export interface CelebrationInfo {
  customerName: string;
  paidPoisha: number;
  advancePoisha: number;
}

interface CelebrationOverlayProps {
  info: CelebrationInfo | null;
  onClose: () => void;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  rotation: number;
  vr: number;
}

const CONFETTI_COLORS = ['#00D084', '#35E6A0', '#42A5F5', '#FFB74D', '#F5B041', '#FFFFFF'];

export const CelebrationOverlay: React.FC<CelebrationOverlayProps> = ({ info, onClose }) => {
  const { isEn, t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!info) return;
    return registerBackHandler(() => {
      onClose();
      return true;
    });
  }, [info, onClose]);

  useEffect(() => {
    if (!info) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();

    const pieces: ConfettiPiece[] = Array.from({ length: 68 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * (canvas.height * 0.35),
      vx: (Math.random() - 0.5) * 3.2,
      vy: 2.8 + Math.random() * 4.2,
      size: 6 + Math.random() * 6,
      color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)] ?? '#00D084',
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 0.14,
    }));

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.04;
        p.rotation += p.vr;

        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.globalAlpha = Math.max(0, 1 - elapsed / 3600);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }

      if (elapsed < 3600) {
        rafId = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
    };

    rafId = requestAnimationFrame(tick);
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [info]);

  if (!info) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="celebration-title"
      className="backdrop-enter fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
      />
      <div className="modal-enter relative w-full max-w-sm bg-[var(--surface-card)] border border-[var(--paid-border)] rounded-3xl p-6 text-center shadow-2xl space-y-4">
        <button
          type="button"
          onClick={onClose}
          aria-label={t('বন্ধ করুন', 'Close')}
          className="absolute top-4 right-4 w-9 h-9 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-16 h-16 rounded-2xl bg-[var(--paid-soft)] border border-[var(--paid-border)] flex items-center justify-center mx-auto">
          <Award className="w-9 h-9 text-[var(--paid-text)]" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--paid-text)]">
            <Sparkles className="w-3.5 h-3.5" />
            {t('পূর্ণ হিসাব পরিশোধ', 'Full Due Cleared')}
          </div>
          <h2
            id="celebration-title"
            className="text-xl font-bold text-[var(--text-main)]"
          >
            {isEn
              ? `${info.customerName} settled everything!`
              : `${info.customerName}-এর সব বাকি শোধ!`}
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-body)] leading-relaxed">
            {isEn
              ? `Payment of ${formatTaka(info.paidPoisha)} recorded. Current due is now ${formatTaka(0)}.`
              : `${formatTaka(info.paidPoisha)} জমা হয়েছে। বর্তমান বাকি এখন ${formatTaka(0)}।`}
          </p>
        </div>

        <div className="p-3.5 rounded-2xl bg-[var(--surface-sub)] border border-[var(--border-subtle)] flex items-center justify-around text-xs">
          <div>
            <div className="text-[var(--text-muted)]">{t('জমা হয়েছে', 'Paid')}</div>
            <div className="text-base font-bold text-[var(--paid-text)] tabular-nums mt-0.5">
              {formatTaka(info.paidPoisha)}
            </div>
          </div>
          <div className="w-px h-8 bg-[var(--border-subtle)]" />
          <div>
            <div className="text-[var(--text-muted)]">
              {info.advancePoisha > 0 ? t('অগ্রিম জমা', 'Advance') : t('বর্তমান বাকি', 'Current Due')}
            </div>
            <div
              className={`text-base font-bold tabular-nums mt-0.5 ${
                info.advancePoisha > 0 ? 'text-[var(--advance-text)]' : 'text-[var(--paid-text)]'
              }`}
            >
              {info.advancePoisha > 0 ? formatTaka(info.advancePoisha) : formatTaka(0)}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[46px] rounded-xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-[var(--paid-on-bg)] text-sm font-bold cursor-pointer transition-colors"
        >
          {t('দারুণ! চালিয়ে যান', 'Awesome! Continue')}
        </button>
      </div>
    </div>
  );
};
