import { getCurrentLanguage } from './i18n';

const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

const BANGLA_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const BANGLA_WEEKDAYS = [
  'রবিবার',
  'সোমবার',
  'মঙ্গলবার',
  'বুধবার',
  'বৃহস্পতিবার',
  'শুক্রবার',
  'শনিবার',
];

const ENGLISH_WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (digit) => BANGLA_DIGITS[Number(digit)] ?? digit);
}

export function toEnglishDigits(value: string): string {
  return value.replace(/[০-৯]/g, (ch) => {
    const idx = BANGLA_DIGITS.indexOf(ch);
    return idx >= 0 ? String(idx) : ch;
  });
}

export function formatDigits(value: string | number): string {
  const str = String(value);
  return getCurrentLanguage() === 'en' ? toEnglishDigits(str) : toBanglaDigits(str);
}

/**
 * Converts string/number Taka input cleanly into integer Poisha without float drift.
 */
export function toPoisha(input: string | number): number {
  const normalized = toEnglishDigits(String(input)).replace(/,/g, '').trim();
  if (!normalized || !/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return NaN;
  }
  const [wholePart, fracPart = ''] = normalized.split('.');
  const paddedFrac = (fracPart + '00').slice(0, 2);
  const whole = Number.parseInt(wholePart, 10);
  const frac = Number.parseInt(paddedFrac, 10);
  return whole * 100 + frac;
}

/**
 * Safely evaluates simple arithmetic expressions (+, -, *, /) with Bangla or
 * English digits and converts the final Taka result into integer Poisha.
 */
export function evaluateAmountExpressionToPoisha(input: string | number): {
  poisha: number;
  isExpression: boolean;
} {
  const raw = toEnglishDigits(String(input))
    .replace(/,/g, '')
    .replace(/[×xX]/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '');

  if (!raw) return { poisha: NaN, isExpression: false };

  // Fast path for a plain number
  if (/^\d+(\.\d{1,2})?$/.test(raw)) {
    return { poisha: toPoisha(raw), isExpression: false };
  }

  // Only allow arithmetic characters
  if (!/^[0-9.+\-*/()]+$/.test(raw)) {
    return { poisha: NaN, isExpression: false };
  }

  const isExpression = /[+\-*/]/.test(raw.slice(1)) || /[()*/]/.test(raw);

  // Recursive descent parser: expr -> term (('+' | '-') term)*
  let pos = 0;
  const parseExpr = (): number => {
    let val = parseTerm();
    while (pos < raw.length && (raw[pos] === '+' || raw[pos] === '-')) {
      const op = raw[pos++];
      const rhs = parseTerm();
      val = op === '+' ? val + rhs : val - rhs;
    }
    return val;
  };

  const parseTerm = (): number => {
    let val = parseFactor();
    while (pos < raw.length && (raw[pos] === '*' || raw[pos] === '/')) {
      const op = raw[pos++];
      const rhs = parseFactor();
      if (op === '/') {
        if (rhs === 0) throw new Error('div0');
        val = val / rhs;
      } else {
        val = val * rhs;
      }
    }
    return val;
  };

  const parseFactor = (): number => {
    if (raw[pos] === '+') {
      pos += 1;
      return parseFactor();
    }
    if (raw[pos] === '-') {
      pos += 1;
      return -parseFactor();
    }
    if (raw[pos] === '(') {
      pos += 1;
      const inner = parseExpr();
      if (raw[pos] !== ')') throw new Error('paren');
      pos += 1;
      return inner;
    }
    const start = pos;
    let seenDot = false;
    while (pos < raw.length && (/[0-9]/.test(raw[pos]) || (raw[pos] === '.' && !seenDot))) {
      if (raw[pos] === '.') seenDot = true;
      pos += 1;
    }
    if (pos === start) throw new Error('num');
    const numStr = raw.slice(start, pos);
    if (numStr === '.') throw new Error('dot');
    return Number.parseFloat(numStr);
  };

  try {
    const result = parseExpr();
    if (pos !== raw.length || !Number.isFinite(result) || result <= 0) {
      return { poisha: NaN, isExpression };
    }
    return { poisha: Math.round(result * 100), isExpression };
  } catch {
    return { poisha: NaN, isExpression };
  }
}

/**
 * Formats integer Poisha in Bangladeshi Taka grouping (e.g., ৳১,২৫,০০০ or ৳1,25,000).
 */
export function formatBangladeshiNumber(numInt: number): string {
  const str = String(Math.abs(Math.trunc(numInt)));
  if (str.length <= 3) return formatDigits(str);
  const lastThree = str.slice(-3);
  const rest = str.slice(0, -3);
  const groupedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return formatDigits(`${groupedRest},${lastThree}`);
}

export function formatTaka(poisha: number, withSymbol = true): string {
  const safePoisha = Math.max(0, Math.round(poisha));
  const wholeTaka = Math.floor(safePoisha / 100);
  const remPoisha = safePoisha % 100;
  const formattedWhole = formatBangladeshiNumber(wholeTaka);
  const fracStr =
    remPoisha > 0 ? `.${formatDigits(String(remPoisha).padStart(2, '0'))}` : '';
  return `${withSymbol ? '৳' : ''}${formattedWhole}${fracStr}`;
}

export function getTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isFutureDate(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return true;
  return ymd > getTodayYmd();
}

export function formatBanglaDate(ymdOrIso: string, includeWeekday = false): string {
  if (!ymdOrIso) return '—';
  const ymd = ymdOrIso.slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) return ymdOrIso;
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dateObj = new Date(year, monthIdx, day);

  if (getCurrentLanguage() === 'en') {
    const monthEn = ENGLISH_MONTHS[monthIdx] ?? '';
    if (includeWeekday) {
      const weekday = ENGLISH_WEEKDAYS[dateObj.getDay()] ?? '';
      return `${weekday}, ${day} ${monthEn} ${year}`;
    }
    return `${day} ${monthEn} ${year}`;
  }

  const dayBn = toBanglaDigits(day);
  const monthBn = BANGLA_MONTHS[monthIdx] ?? '';
  const yearBn = toBanglaDigits(year);
  if (includeWeekday) {
    const weekday = BANGLA_WEEKDAYS[dateObj.getDay()] ?? '';
    return `${weekday}, ${dayBn} ${monthBn} ${yearBn}`;
  }
  return `${dayBn} ${monthBn} ${yearBn}`;
}

export function formatBanglaTime(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const hours = d.getHours();
  const mins = String(d.getMinutes()).padStart(2, '0');
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;

  if (getCurrentLanguage() === 'en') {
    const ampm = hours >= 12 ? 'PM' : 'AM';
    return `${hour12}:${mins} ${ampm}`;
  }

  let period = 'সকাল';
  if (hours >= 12 && hours < 16) period = 'দুপুর';
  else if (hours >= 16 && hours < 19) period = 'বিকাল';
  else if (hours >= 19 || hours < 4) period = 'রাত';
  return `${period} ${toBanglaDigits(hour12)}:${toBanglaDigits(mins)}`;
}

export function formatBanglaDateTime(isoString: string): string {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${formatBanglaDate(`${y}-${m}-${day}`)} · ${formatBanglaTime(isoString)}`;
}

export function getBanglaMonthName(monthIndexZeroBased: number): string {
  if (getCurrentLanguage() === 'en') {
    return ENGLISH_MONTHS[monthIndexZeroBased] ?? '';
  }
  return BANGLA_MONTHS[monthIndexZeroBased] ?? '';
}

export function generateUniqueId(prefix: string): string {
  const now = Date.now().toString(36).toUpperCase();
  const rand =
    typeof crypto !== 'undefined' && crypto.getRandomValues
      ? Array.from(crypto.getRandomValues(new Uint8Array(4)))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('')
          .toUpperCase()
      : Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${now}-${rand}`;
}
