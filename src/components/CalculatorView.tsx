import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Delete,
  History,
  Minus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { TransactionType } from '../types/ledger';
import { registerBackHandler } from '../utils/backNavigation';
import {
  playCalcClearTap,
  playCalcEqualsTap,
  playCalcNumberTap,
  playCalcOperatorTap,
} from '../utils/feedbackEffects';
import {
  formatBanglaTime,
  formatDigits,
  formatTaka,
  toEnglishDigits,
} from '../utils/formatters';
import { useLanguage } from '../utils/i18n';

interface CalcHistoryEntry {
  id: string;
  expression: string;
  result: number;
  createdAt: string;
}

interface CalculatorViewProps {
  soundEnabled: boolean;
  onBack?: () => void;
  onSendToLedger: (type: TransactionType, amountPoisha: number, note: string) => void;
  onNotify: (type: 'success' | 'error' | 'warning', text: string) => void;
}

const HISTORY_STORAGE_KEY = 'hb_calc_history_v1';
const MAX_HISTORY_ITEMS = 30;
const OPERATORS = new Set(['+', '-', '*', '/']);

function loadCalcHistory(): CalcHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CalcHistoryEntry =>
        item &&
        typeof item.id === 'string' &&
        typeof item.expression === 'string' &&
        typeof item.result === 'number' &&
        Number.isFinite(item.result) &&
        typeof item.createdAt === 'string'
    );
  } catch {
    return [];
  }
}

function saveCalcHistory(items: CalcHistoryEntry[]): void {
  try {
    localStorage.setItem(
      HISTORY_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_HISTORY_ITEMS))
    );
  } catch {
    // Ignore storage quota failures
  }
}

/**
 * Safely evaluates arithmetic expressions (+, -, *, /, %) without using eval().
 * Supports intuitive shopkeeper percentage math:
 * - `1000 - 10%` => `900`
 * - `1000 + 15%` => `1150`
 * - `200 * 10%`  => `20`
 * - `50%`        => `0.5`
 */
function evaluateCalculatorExpression(rawExpr: string): number | null {
  let expr = toEnglishDigits(rawExpr)
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  // Trim trailing operators for live preview
  while (expr.length > 0 && (OPERATORS.has(expr[expr.length - 1]) || expr.endsWith('.'))) {
    expr = expr.slice(0, -1);
  }
  if (!expr) return 0;

  if (!/^[0-9+\-*/.%]+$/.test(expr)) return null;

  // Tokenize into numbers (with optional trailing % flag) and operators
  type Token =
    | { kind: 'num'; value: number; isPercent: boolean }
    | { kind: 'op'; op: '+' | '-' | '*' | '/' };

  const tokens: Token[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];
    if (
      (ch === '-' || ch === '+') &&
      (tokens.length === 0 || tokens[tokens.length - 1].kind === 'op')
    ) {
      // Unary sign attached to a number
      let j = i + 1;
      let sawDot = false;
      while (j < expr.length && (/[0-9]/.test(expr[j]) || (expr[j] === '.' && !sawDot))) {
        if (expr[j] === '.') sawDot = true;
        j += 1;
      }
      if (j === i + 1) return null;
      const numVal = Number(expr.slice(i, j));
      if (!Number.isFinite(numVal)) return null;
      let isPercent = false;
      if (expr[j] === '%') {
        isPercent = true;
        j += 1;
      }
      tokens.push({ kind: 'num', value: numVal, isPercent });
      i = j;
      continue;
    }

    if (/[0-9.]/.test(ch)) {
      let j = i;
      let sawDot = false;
      while (j < expr.length && (/[0-9]/.test(expr[j]) || (expr[j] === '.' && !sawDot))) {
        if (expr[j] === '.') sawDot = true;
        j += 1;
      }
      const rawNum = expr.slice(i, j);
      if (rawNum === '.') return null;
      const numVal = Number(rawNum);
      if (!Number.isFinite(numVal)) return null;
      let isPercent = false;
      if (expr[j] === '%') {
        isPercent = true;
        j += 1;
      }
      tokens.push({ kind: 'num', value: numVal, isPercent });
      i = j;
      continue;
    }

    if (OPERATORS.has(ch)) {
      tokens.push({ kind: 'op', op: ch as '+' | '-' | '*' | '/' });
      i += 1;
      continue;
    }

    return null;
  }

  if (tokens.length === 0) return 0;

  // Step 1: resolve * and / left-to-right (treating % as /100)
  const values: number[] = [];
  const ops: Array<'+' | '-'> = [];

  const first = tokens[0];
  if (first.kind !== 'num') return null;
  let current = first.isPercent ? first.value / 100 : first.value;

  for (let idx = 1; idx < tokens.length; idx += 2) {
    const opTok = tokens[idx];
    const numTok = tokens[idx + 1];
    if (!opTok || opTok.kind !== 'op' || !numTok || numTok.kind !== 'num') {
      return null;
    }

    if (opTok.op === '*' || opTok.op === '/') {
      const rhs = numTok.isPercent ? numTok.value / 100 : numTok.value;
      if (opTok.op === '*') {
        current *= rhs;
      } else {
        if (rhs === 0) return null;
        current /= rhs;
      }
    } else {
      values.push(current);
      ops.push(opTok.op);
      if (numTok.isPercent) {
        // Compute base running subtotal for intuitive `base ± B%`
        let base = values[0];
        for (let k = 0; k < ops.length - 1; k += 1) {
          base = ops[k] === '+' ? base + values[k + 1] : base - values[k + 1];
        }
        current = (base * numTok.value) / 100;
      } else {
        current = numTok.value;
      }
    }
  }
  values.push(current);

  let total = values[0];
  for (let k = 0; k < ops.length; k += 1) {
    total = ops[k] === '+' ? total + values[k + 1] : total - values[k + 1];
  }

  if (!Number.isFinite(total)) return null;
  return Math.round(total * 10000) / 10000;
}

function formatPrettyExpression(expr: string, isEn: boolean): string {
  const pretty = expr
    .replace(/\*/g, ' × ')
    .replace(/\//g, ' ÷ ')
    .replace(/(?<=[^\s])([+-])(?=[^\s])/g, ' $1 ')
    .replace(/ - /g, ' − ')
    .replace(/\s+/g, ' ')
    .trim();
  return isEn ? pretty : formatDigits(pretty);
}

function formatNumberDisplay(val: number, isEn: boolean): string {
  const rounded = Math.round(val * 100) / 100;
  const hasDecimals = Math.abs(rounded % 1) > 0.0001;
  const formatted = rounded.toLocaleString('en-IN', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return isEn ? formatted : formatDigits(formatted);
}

function getLastNumberSegment(expr: string): string {
  let i = expr.length - 1;
  while (i >= 0 && !OPERATORS.has(expr[i])) {
    i -= 1;
  }
  return expr.slice(i + 1);
}

export const CalculatorView: React.FC<CalculatorViewProps> = ({
  soundEnabled,
  onBack,
  onSendToLedger,
  onNotify,
}) => {
  const { isEn, t } = useLanguage();
  const [expression, setExpression] = useState<string>('');
  const [justEvaluated, setJustEvaluated] = useState<boolean>(false);
  const [history, setHistory] = useState<CalcHistoryEntry[]>(() => loadCalcHistory());
  const [historyOpen, setHistoryOpen] = useState<boolean>(false);

  const liveResult = useMemo(() => {
    if (!expression.trim()) return 0;
    return evaluateCalculatorExpression(expression);
  }, [expression]);

  const isError = expression.trim().length > 0 && liveResult === null;
  const numericResult = liveResult ?? 0;
  const amountPoisha = Math.round(Math.max(0, numericResult) * 100);
  const canSendToLedger = !isError && amountPoisha > 0;

  const numberTapFeedback = useCallback(() => {
    if (soundEnabled) playCalcNumberTap();
  }, [soundEnabled]);

  const operatorTapFeedback = useCallback(() => {
    if (soundEnabled) playCalcOperatorTap();
  }, [soundEnabled]);

  const clearTapFeedback = useCallback(() => {
    if (soundEnabled) playCalcClearTap();
  }, [soundEnabled]);

  const equalsTapFeedback = useCallback(() => {
    if (soundEnabled) playCalcEqualsTap();
  }, [soundEnabled]);

  useEffect(() => {
    if (!historyOpen) return;
    return registerBackHandler(() => {
      setHistoryOpen(false);
      return true;
    });
  }, [historyOpen]);

  const pushHistory = useCallback((exprText: string, resultValue: number) => {
    const entry: CalcHistoryEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      expression: exprText,
      result: Math.round(resultValue * 100) / 100,
      createdAt: new Date().toISOString(),
    };
    setHistory((prev) => {
      const next = [entry, ...prev].slice(0, MAX_HISTORY_ITEMS);
      saveCalcHistory(next);
      return next;
    });
  }, []);

  const handleDigit = useCallback(
    (digit: string) => {
      numberTapFeedback();
      setExpression((prev) => {
        const base = justEvaluated ? '' : prev;
        if (base.endsWith('%')) return base;
        if (digit === '.') {
          const seg = getLastNumberSegment(base);
          if (seg.includes('.')) return base;
          return seg === '' ? `${base}0.` : `${base}.`;
        }
        if (digit === '00') {
          const seg = getLastNumberSegment(base);
          if (!seg || seg === '0') return base || '0';
          return `${base}00`;
        }
        const seg = getLastNumberSegment(base);
        if (seg === '0' && digit !== '.') {
          return `${base.slice(0, -1)}${digit}`;
        }
        return `${base}${digit}`;
      });
      setJustEvaluated(false);
    },
    [justEvaluated, numberTapFeedback]
  );

  const handleOperator = useCallback(
    (op: '+' | '-' | '*' | '/') => {
      operatorTapFeedback();
      setExpression((prev) => {
        if (!prev) return op === '-' ? '-' : '0' + op;
        const last = prev[prev.length - 1];
        if (OPERATORS.has(last)) {
          return `${prev.slice(0, -1)}${op}`;
        }
        if (last === '.') {
          return `${prev.slice(0, -1)}${op}`;
        }
        return `${prev}${op}`;
      });
      setJustEvaluated(false);
    },
    [operatorTapFeedback]
  );

  const handlePercent = useCallback(() => {
    operatorTapFeedback();
    setExpression((prev) => {
      if (!prev) return prev;
      const last = prev[prev.length - 1];
      if (OPERATORS.has(last) || last === '%' || last === '.') return prev;
      return `${prev}%`;
    });
    setJustEvaluated(false);
  }, [operatorTapFeedback]);

  const handleClear = useCallback(() => {
    clearTapFeedback();
    setExpression('');
    setJustEvaluated(false);
  }, [clearTapFeedback]);

  const handleBackspace = useCallback(() => {
    clearTapFeedback();
    setExpression((prev) => (justEvaluated ? '' : prev.slice(0, -1)));
    setJustEvaluated(false);
  }, [justEvaluated, clearTapFeedback]);

  const handleEquals = useCallback(() => {
    if (!expression.trim()) return;
    equalsTapFeedback();
    const res = evaluateCalculatorExpression(expression);
    if (res === null) {
      onNotify('error', t('হিসাবটি সঠিক নয়।', 'Invalid calculation.'));
      return;
    }
    const cleanExpr = expression.replace(/[+\-*/.]+$/, '');
    if (cleanExpr && /[+\-*/%]/.test(cleanExpr)) {
      pushHistory(cleanExpr, res);
    }
    setExpression(String(Math.round(res * 100) / 100));
    setJustEvaluated(true);
  }, [equalsTapFeedback, expression, onNotify, pushHistory, t]);

  // Support physical keyboard input when focus is not inside a text field
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (historyOpen) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (/^[0-9.]$/.test(e.key)) {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === '+' || e.key === '-' || e.key === '*' || e.key === '/') {
        e.preventDefault();
        handleOperator(e.key);
      } else if (e.key === '%') {
        e.preventDefault();
        handlePercent();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        handleEquals();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        handleClear();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleBackspace,
    handleClear,
    handleDigit,
    handleEquals,
    handleOperator,
    handlePercent,
    historyOpen,
  ]);

  const handleSendAction = (type: TransactionType) => {
    if (!canSendToLedger) {
      onNotify('warning', t('আগে ০-এর বেশি একটি হিসাব করুন।', 'Calculate an amount greater than 0 first.'));
      return;
    }
    const prettyExpr = expression ? formatPrettyExpression(expression, isEn) : '';
    const note =
      prettyExpr && /[+−×÷%]/.test(prettyExpr)
        ? t(`ক্যালকুলেটর: ${prettyExpr}`, `Calculator: ${prettyExpr}`)
        : '';
    onSendToLedger(type, amountPoisha, note);
  };

  const handleDeleteHistoryItem = (id: string) => {
    setHistory((prev) => {
      const next = prev.filter((item) => item.id !== id);
      saveCalcHistory(next);
      return next;
    });
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveCalcHistory([]);
    onNotify('success', t('হিসাবের তালিকা মুছে ফেলা হয়েছে।', 'Calculation history cleared.'));
  };

  return (
    <div className="min-h-[calc(100dvh-7.5rem)] lg:min-h-0 flex flex-col justify-between gap-2.5 max-w-md mx-auto">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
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
            <h1 className="text-lg sm:text-xl font-bold text-[var(--text-main)] truncate leading-tight">
              {t('স্মার্ট ক্যালকুলেটর', 'Smart Calculator')}
            </h1>
            <p className="text-xs text-[var(--text-muted)] truncate">
              {t('হিসাব করে সরাসরি খাতায় পাঠান', 'Calculate and send straight to ledger')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          aria-label={t('হিসাবের তালিকা', 'History')}
          title={t('হিসাবের তালিকা', 'History')}
          className="relative min-h-[42px] min-w-[42px] px-3 rounded-xl bg-[var(--surface-card)] hover:bg-[var(--surface-sub)] border border-[var(--border-subtle)] text-[var(--text-body)] flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
        >
          <History className="w-4 h-4" />
          {history.length > 0 && (
            <span className="text-xs font-bold text-[var(--accent-text)] tabular-nums">
              {formatDigits(history.length)}
            </span>
          )}
        </button>
      </div>

      {/* Balanced Display Screen */}
      <div className="relative overflow-hidden flex-1 min-h-[124px] bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-2">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full bg-[#00D084]/12 blur-2xl"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#35E6A0]/45 to-transparent"
        />

        <div className="relative z-10 flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>{t('চলতি হিসাব', 'Expression')}</span>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                clearTapFeedback();
                setExpression(String(history[0].result));
                setJustEvaluated(true);
              }}
              className="text-xs text-[var(--accent-text)] hover:underline truncate max-w-[190px] cursor-pointer tabular-nums"
            >
              {t('সর্বশেষ:', 'Last:')} ৳{formatNumberDisplay(history[0].result, isEn)}
            </button>
          )}
        </div>

        <div className="relative z-10 space-y-1.5 my-auto">
          {/* Expression line */}
          <div className="min-h-[24px] text-right text-base sm:text-lg text-[var(--text-body)] tabular-nums break-all leading-snug">
            {expression ? formatPrettyExpression(expression, isEn) : formatDigits('0')}
          </div>

          {/* Live Result line */}
          <div
            key={`${expression}-${justEvaluated ? 'eq' : 'live'}`}
            className={`hb-num-pop text-right text-4xl sm:text-5xl font-bold tabular-nums break-all leading-tight ${
              isError ? 'text-[var(--due-text)]' : 'text-[var(--text-main)]'
            }`}
          >
            {isError
              ? t('ভুল হিসাব', 'Error')
              : `${numericResult < 0 ? '− ' : ''}৳${formatNumberDisplay(Math.abs(numericResult), isEn)}`}
          </div>
        </div>
      </div>

      {/* Send to Ledger Controls directly above Keypad */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          data-ripple="due"
          onClick={() => handleSendAction('BAKI')}
          disabled={!canSendToLedger}
          className="press-btn min-h-[48px] px-3.5 rounded-2xl bg-[var(--due-soft)] hover:brightness-105 disabled:opacity-45 border border-[var(--due-border)] text-[var(--due-text)] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('বাকিতে পাঠান', 'Send as Due')}</span>
        </button>
        <button
          type="button"
          data-ripple="paid"
          onClick={() => handleSendAction('JOMA')}
          disabled={!canSendToLedger}
          className="press-btn min-h-[48px] px-3.5 rounded-2xl bg-[var(--paid-soft)] hover:brightness-105 disabled:opacity-45 border border-[var(--paid-border)] text-[var(--paid-text)] text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Minus className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('জমায় পাঠান', 'Send as Paid')}</span>
        </button>
      </div>

      {/* 4x5 Calculator Keypad right above bottom navigation */}
      <div className="bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-3xl p-2.5 sm:p-3 grid grid-cols-4 gap-2">
        <button
          type="button"
          data-ripple="due"
          onClick={handleClear}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--due-soft)] hover:opacity-90 border border-[var(--due-border)] text-base sm:text-lg font-bold text-[var(--due-text)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          AC
        </button>
        <button
          type="button"
          data-ripple="soft"
          onClick={handleBackspace}
          aria-label={t('এক ঘর মুছুন', 'Backspace')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-[var(--text-main)] flex items-center justify-center cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          <Delete className="w-5 h-5" />
        </button>
        <button
          type="button"
          data-ripple="advance"
          onClick={handlePercent}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-lg sm:text-xl font-bold text-[var(--advance-text)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          %
        </button>
        <button
          type="button"
          data-ripple="paid"
          onClick={() => handleOperator('/')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--paid-soft)]/60 hover:bg-[var(--paid-soft)] border border-[var(--paid-border)]/45 text-2xl font-semibold text-[var(--paid-text)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          ÷
        </button>

        {['7', '8', '9'].map((d) => (
          <button
            key={d}
            type="button"
            data-ripple="soft"
            onClick={() => handleDigit(d)}
            className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xl sm:text-2xl font-semibold text-[var(--text-main)] tabular-nums cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            {formatDigits(d)}
          </button>
        ))}
        <button
          type="button"
          data-ripple="paid"
          onClick={() => handleOperator('*')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--paid-soft)]/60 hover:bg-[var(--paid-soft)] border border-[var(--paid-border)]/45 text-2xl font-semibold text-[var(--paid-text)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          ×
        </button>

        {['4', '5', '6'].map((d) => (
          <button
            key={d}
            type="button"
            data-ripple="soft"
            onClick={() => handleDigit(d)}
            className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xl sm:text-2xl font-semibold text-[var(--text-main)] tabular-nums cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            {formatDigits(d)}
          </button>
        ))}
        <button
          type="button"
          data-ripple="paid"
          onClick={() => handleOperator('-')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--paid-soft)]/60 hover:bg-[var(--paid-soft)] border border-[var(--paid-border)]/45 text-2xl font-semibold text-[var(--paid-text)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          −
        </button>

        {['1', '2', '3'].map((d) => (
          <button
            key={d}
            type="button"
            data-ripple="soft"
            onClick={() => handleDigit(d)}
            className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xl sm:text-2xl font-semibold text-[var(--text-main)] tabular-nums cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          >
            {formatDigits(d)}
          </button>
        ))}
        <button
          type="button"
          data-ripple="paid"
          onClick={() => handleOperator('+')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--paid-soft)]/60 hover:bg-[var(--paid-soft)] border border-[var(--paid-border)]/45 text-2xl font-semibold text-[var(--paid-text)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
        >
          +
        </button>

        <button
          type="button"
          data-ripple="soft"
          onClick={() => handleDigit('00')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-lg sm:text-xl font-semibold text-[var(--text-main)] tabular-nums cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          {formatDigits('00')}
        </button>
        <button
          type="button"
          data-ripple="soft"
          onClick={() => handleDigit('0')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-xl sm:text-2xl font-semibold text-[var(--text-main)] tabular-nums cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          {formatDigits('0')}
        </button>
        <button
          type="button"
          data-ripple="soft"
          onClick={() => handleDigit('.')}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] text-2xl font-bold text-[var(--text-main)] cursor-pointer shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
        >
          .
        </button>
        <button
          type="button"
          data-ripple="soft"
          onClick={handleEquals}
          className="press-btn h-14 sm:h-15 rounded-2xl bg-[var(--paid-bg)] hover:bg-[var(--paid-bg-hover)] text-2xl font-bold text-[var(--paid-on-bg)] cursor-pointer shadow-[0_6px_16px_-4px_rgba(0,208,132,0.45)]"
        >
          =
        </button>
      </div>

      {/* History Modal */}
      {historyOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t('হিসাবের তালিকা', 'Calculation History')}
          className="backdrop-enter fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="modal-enter w-full max-w-md bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-t-3xl sm:rounded-3xl max-h-[80vh] flex flex-col shadow-2xl">
            <div className="px-5 py-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-[var(--accent-text)]" />
                <h2 className="text-base font-bold text-[var(--text-main)]">
                  {t('সাম্প্রতিক হিসাব', 'Calculation History')}
                </h2>
              </div>
              <div className="flex items-center gap-1.5">
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearHistory}
                    className="min-h-[34px] px-2.5 rounded-xl bg-[var(--due-soft)] border border-[var(--due-border)] text-[11px] font-semibold text-[var(--due-text)] cursor-pointer"
                  >
                    {t('সব মুছুন', 'Clear All')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setHistoryOpen(false)}
                  aria-label={t('বন্ধ করুন', 'Close')}
                  className="w-9 h-9 rounded-xl bg-[var(--surface-sub)] hover:bg-[var(--surface-hover)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-main)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto divide-y divide-[var(--border-subtle)]">
              {history.length === 0 ? (
                <div className="py-12 text-center text-sm text-[var(--text-muted)]">
                  {t('এখনো কোনো হিসাব সংরক্ষিত নেই।', 'No calculations saved yet.')}
                </div>
              ) : (
                history.map((item) => (
                  <div
                    key={item.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setExpression(String(item.result));
                        setJustEvaluated(true);
                        setHistoryOpen(false);
                      }}
                      className="min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="text-xs text-[var(--text-body)] tabular-nums truncate">
                        {formatPrettyExpression(item.expression, isEn)}
                      </div>
                      <div className="flex items-center gap-2 mt-0.5">
                        <span className="text-base font-bold text-[var(--text-main)] tabular-nums">
                          = ৳{formatNumberDisplay(item.result, isEn)}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {formatBanglaTime(item.createdAt)}
                        </span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteHistoryItem(item.id)}
                      aria-label={t('মুছে ফেলুন', 'Delete item')}
                      className="w-9 h-9 rounded-xl hover:bg-[var(--due-soft)] text-[var(--text-muted)] hover:text-[var(--due-text)] flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
