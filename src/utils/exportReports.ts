import { Customer, Transaction } from '../types/ledger';
import { formatBanglaDate, formatBanglaDateTime, formatDigits, formatTaka } from './formatters';
import { getCurrentLanguage } from './i18n';
import { isSafeAvatarDataUrl } from './imageUpload';

export interface ReportExportOptions {
  title: string;
  subtitle: string;
  shopName: string;
  ownerPhone?: string;
  ownerPhotoDataUrl?: string;
  transactions: Transaction[];
  customersMap: Map<string, Customer>;
  summaryRows: Array<{ label: string; value: string }>;
}

function escapeCsvCell(value: string): string {
  const escaped = value.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportReportCsv(opts: ReportExportOptions): void {
  const headers = [
    'লেনদেন আইডি',
    'তারিখ',
    'কাস্টমার',
    'মোবাইল',
    'ধরন',
    'পরিমাণ (টাকা)',
    'অবস্থা',
    'বিবরণ',
    'তৈরির সময়',
  ];

  const rows = opts.transactions.map((txn) => {
    const customer = opts.customersMap.get(txn.customerId);
    const typeLabel = txn.type === 'BAKI' ? 'বাকি' : 'জমা';
    const statusLabel =
      txn.status === 'ACTIVE'
        ? 'সক্রিয়'
        : txn.status === 'EDITED'
        ? 'সংশোধিত'
        : 'বাতিল';
    const amountDecimal = (txn.amountPoisha / 100).toFixed(2);
    return [
      txn.id,
      txn.transactionDate,
      customer?.name ?? 'অজানা কাস্টমার',
      customer?.phone ?? '',
      typeLabel,
      amountDecimal,
      statusLabel,
      txn.description || '',
      txn.createdTimestamp,
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  const summaryLines = opts.summaryRows.map(
    (s) => `${escapeCsvCell(s.label)},${escapeCsvCell(s.value)}`
  );

  // UTF-8 BOM ensures Excel / Android spreadsheet apps render Bangla script cleanly
  const csvContent =
    '\uFEFF' +
    [
      `${escapeCsvCell(opts.shopName || 'হিসাব বন্ধু – HisabBondhu')}`,
      `${escapeCsvCell(opts.title)}`,
      `${escapeCsvCell(opts.subtitle)}`,
      '',
      ...summaryLines,
      '',
      headers.map(escapeCsvCell).join(','),
      ...rows,
    ].join('\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HisabBondhu-Report-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Generates a print-ready HTML document with full Bengali font shaping
 * (Hind Siliguri / Noto Sans Bengali) inside a hidden iframe and invokes browser print/Save-as-PDF
 * so conjuncts (যুক্তবর্ণ) never break in exported PDFs.
 */
export function exportReportPdf(opts: ReportExportOptions): { ok: boolean; error?: string } {
  const isEn = getCurrentLanguage() === 'en';
  try {
    const rowsHtml = opts.transactions
      .map((txn, idx) => {
        const customer = opts.customersMap.get(txn.customerId);
        const typeLabel =
          txn.type === 'BAKI'
            ? isEn
              ? 'Due (Baki)'
              : 'বাকি'
            : isEn
            ? 'Paid (Joma)'
            : 'জমা';
        const statusLabel =
          txn.status === 'ACTIVE'
            ? isEn
              ? 'Active'
              : 'সক্রিয়'
            : txn.status === 'EDITED'
            ? isEn
              ? 'Edited'
              : 'সংশোধিত'
            : isEn
            ? 'Cancelled'
            : 'বাতিল';
        return `
          <tr style="${txn.status === 'CANCELLED' ? 'opacity: 0.55; text-decoration: line-through;' : ''}">
            <td>${formatDigits(idx + 1)}</td>
            <td style="font-family: monospace; font-size: 11px;">${txn.id}</td>
            <td>${formatBanglaDate(txn.transactionDate)}</td>
            <td>${escapeHtml(customer?.name ?? (isEn ? 'Unknown' : 'অজানা'))}</td>
            <td>${typeLabel}</td>
            <td style="text-align: right; font-weight: 600;">${formatTaka(txn.amountPoisha)}</td>
            <td>${statusLabel}</td>
            <td>${escapeHtml(txn.description || '—')}</td>
          </tr>
        `;
      })
      .join('');

    const summaryHtml = opts.summaryRows
      .map(
        (row) => `
        <div class="summary-item">
          <div class="summary-label">${escapeHtml(row.label)}</div>
          <div class="summary-val">${escapeHtml(row.value)}</div>
        </div>
      `
      )
      .join('');

    const htmlDoc = `<!DOCTYPE html>
<html lang="${isEn ? 'en' : 'bn'}">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(opts.title)} - হিসাব বন্ধু</title>
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Bengali:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Noto Sans Bengali', system-ui, sans-serif;
      color: #111815;
      margin: 24px;
      line-height: 1.5;
    }
    .header {
      border-bottom: 2px solid #087F52;
      padding-bottom: 12px;
      margin-bottom: 16px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    h1 { margin: 0; font-size: 20px; color: #087F52; }
    .sub { font-size: 13px; color: #4A5B52; margin-top: 2px; }
    .meta { font-size: 12px; color: #4A5B52; text-align: right; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .summary-item {
      border: 1px solid #D0DDD5;
      border-radius: 8px;
      padding: 10px 12px;
      background: #F6FAF8;
    }
    .summary-label { font-size: 12px; color: #4A5B52; }
    .summary-val { font-size: 16px; font-weight: 700; color: #080B0A; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th {
      background: #111815;
      color: #FFFFFF;
      text-align: left;
      padding: 8px;
      font-weight: 600;
    }
    td {
      border-bottom: 1px solid #DCE5DF;
      padding: 7px 8px;
      vertical-align: top;
    }
    .footer {
      margin-top: 20px;
      font-size: 11px;
      color: #6B7B72;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="header">
    <div style="display:flex;align-items:center;gap:12px;">
      ${
        isSafeAvatarDataUrl(opts.ownerPhotoDataUrl)
          ? `<img src="${opts.ownerPhotoDataUrl}" alt="Shop Logo" style="width:48px;height:48px;border-radius:12px;object-fit:cover;border:1px solid #D0DDD5;" />`
          : ''
      }
      <div>
        <h1>${escapeHtml(opts.shopName || (isEn ? 'HisabBondhu' : 'হিসাব বন্ধু'))}</h1>
        <div class="sub">${escapeHtml(opts.title)} · ${escapeHtml(opts.subtitle)}${
          opts.ownerPhone
            ? ` · ${isEn ? 'Phone' : 'মোবাইল'}: ${escapeHtml(formatDigits(opts.ownerPhone))}`
            : ''
        }</div>
      </div>
    </div>
    <div class="meta">
      ${isEn ? 'Generated' : 'প্রস্তুতের সময়'}: ${formatBanglaDateTime(new Date().toISOString())}
    </div>
  </div>
  <div class="summary-grid">${summaryHtml}</div>
  <table>
    <thead>
      <tr>
        <th>${isEn ? '#' : 'ক্রম'}</th>
        <th>${isEn ? 'ID' : 'আইডি'}</th>
        <th>${isEn ? 'Date' : 'তারিখ'}</th>
        <th>${isEn ? 'Customer' : 'কাস্টমার'}</th>
        <th>${isEn ? 'Type' : 'ধরন'}</th>
        <th style="text-align: right;">${isEn ? 'Amount' : 'টাকা'}</th>
        <th>${isEn ? 'Status' : 'অবস্থা'}</th>
        <th>${isEn ? 'Note' : 'বিবরণ'}</th>
      </tr>
    </thead>
    <tbody>
      ${
        rowsHtml ||
        `<tr><td colspan="8" style="text-align:center;">${
          isEn ? 'No transactions found' : 'কোনো লেনদেন পাওয়া যায়নি'
        }</td></tr>`
      }
    </tbody>
  </table>
  <div class="footer">হিসাব বন্ধু – ${isEn ? 'Digital Baki Ledger' : 'সহজ হিসাব, বিশ্বস্ত সঙ্গী'} (com.hisabbondhu)</div>
</body>
</html>`;

    const androidBridge = (
      window as unknown as {
        AndroidBridge?: { printHtml?: (html: string, title: string) => void };
      }
    ).AndroidBridge;

    if (androidBridge?.printHtml) {
      androidBridge.printHtml(htmlDoc, opts.title || 'HisabBondhu-Report');
      return { ok: true };
    }

    const existing = document.getElementById('mbk-print-frame');
    if (existing) existing.remove();

    const iframe = document.createElement('iframe');
    iframe.id = 'mbk-print-frame';
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!doc) {
      return {
        ok: false,
        error: isEn ? 'Could not create PDF print frame.' : 'PDF প্রিন্ট ফ্রেম তৈরি করা যায়নি।',
      };
    }
    doc.open();
    doc.write(htmlDoc);
    doc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch {
        // Fallback download as printable HTML if iframe print blocked
        const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `HisabBondhu-Report-${new Date().toISOString().slice(0, 10)}.html`;
        a.click();
        URL.revokeObjectURL(url);
      }
    }, 450);

    return { ok: true };
  } catch {
    return {
      ok: false,
      error: isEn ? 'Failed to generate PDF.' : 'PDF তৈরি করতে সমস্যা হয়েছে।',
    };
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
