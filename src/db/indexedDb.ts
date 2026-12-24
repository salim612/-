import {
  AppSettings,
  AuditEntry,
  BackupMetadata,
  BackupPayload,
  Customer,
  Transaction,
  TransactionType,
} from '../types/ledger';
import { sha256Hex } from '../utils/crypto';
import { generateUniqueId, isFutureDate } from '../utils/formatters';

const DB_NAME = 'MyBakiKhataDB';
const DB_VERSION = 1;

const STORE_CUSTOMERS = 'customers';
const STORE_TRANSACTIONS = 'transactions';
const STORE_AUDIT = 'audit_history';
const STORE_SETTINGS = 'app_settings';
const STORE_BACKUP_META = 'backup_metadata';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (event) => {
      const db = req.result;
      const oldVersion = event.oldVersion;

      if (oldVersion < 1) {
        if (!db.objectStoreNames.contains(STORE_CUSTOMERS)) {
          const cs = db.createObjectStore(STORE_CUSTOMERS, { keyPath: 'id' });
          cs.createIndex('archived', 'archived', { unique: false });
          cs.createIndex('name', 'name', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_TRANSACTIONS)) {
          const ts = db.createObjectStore(STORE_TRANSACTIONS, { keyPath: 'id' });
          ts.createIndex('customerId', 'customerId', { unique: false });
          ts.createIndex('transactionDate', 'transactionDate', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_AUDIT)) {
          const as = db.createObjectStore(STORE_AUDIT, { keyPath: 'id' });
          as.createIndex('transactionId', 'transactionId', { unique: false });
          as.createIndex('customerId', 'customerId', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
          db.createObjectStore(STORE_SETTINGS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_BACKUP_META)) {
          db.createObjectStore(STORE_BACKUP_META, { keyPath: 'id' });
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('ডাটাবেস খোলা যায়নি।'));
  });
  return dbPromise;
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('ডাটাবেস অপারেশন ব্যর্থ হয়েছে।'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('ডাটাবেস লেনদেন ব্যর্থ হয়েছে।'));
    tx.onabort = () => reject(tx.error ?? new Error('ডাটাবেস লেনদেন বাতিল হয়েছে।'));
  });
}

export async function loadAllData(): Promise<{
  customers: Customer[];
  transactions: Transaction[];
  auditHistory: AuditEntry[];
  settings: AppSettings | null;
  backupMetadata: BackupMetadata[];
}> {
  const db = await openDatabase();
  const tx = db.transaction(
    [STORE_CUSTOMERS, STORE_TRANSACTIONS, STORE_AUDIT, STORE_SETTINGS, STORE_BACKUP_META],
    'readonly'
  );
  const [customers, transactions, auditHistory, settings, backupMetadata] = await Promise.all([
    reqToPromise<Customer[]>(tx.objectStore(STORE_CUSTOMERS).getAll()),
    reqToPromise<Transaction[]>(tx.objectStore(STORE_TRANSACTIONS).getAll()),
    reqToPromise<AuditEntry[]>(tx.objectStore(STORE_AUDIT).getAll()),
    reqToPromise<AppSettings | undefined>(tx.objectStore(STORE_SETTINGS).get('primary')),
    reqToPromise<BackupMetadata[]>(tx.objectStore(STORE_BACKUP_META).getAll()),
  ]);
  await txDone(tx);
  return {
    customers: customers ?? [],
    transactions: transactions ?? [],
    auditHistory: (auditHistory ?? []).sort((a, b) =>
      b.changedTimestamp.localeCompare(a.changedTimestamp)
    ),
    settings: settings ?? null,
    backupMetadata: (backupMetadata ?? []).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    ),
  };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_SETTINGS], 'readwrite');
  tx.objectStore(STORE_SETTINGS).put(settings);
  await txDone(tx);
}

export async function createCustomerWithOptionalInitialBaki(input: {
  name: string;
  phone: string;
  address: string;
  photoDataUrl?: string;
  dueDate?: string;
  initialBakiPoisha: number;
  initialDescription: string;
  initialDate: string;
}): Promise<{ customer: Customer; initialTransaction?: Transaction }> {
  const cleanName = input.name.trim();
  if (!cleanName) {
    throw new Error('কাস্টমারের নাম অবশ্যই লিখতে হবে।');
  }
  if (input.initialBakiPoisha > 0 && isFutureDate(input.initialDate)) {
    throw new Error('ভবিষ্যতের তারিখ নির্বাচন করা যাবে না।');
  }

  const nowIso = new Date().toISOString();
  const cleanDue = input.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) ? input.dueDate : '';
  const customer: Customer = {
    id: generateUniqueId('CUST'),
    name: cleanName,
    phone: input.phone.trim(),
    address: input.address.trim(),
    photoDataUrl: input.photoDataUrl || '',
    dueDate: cleanDue,
    createdAt: nowIso,
    updatedAt: nowIso,
    archived: false,
  };

  let initialTransaction: Transaction | undefined;
  if (input.initialBakiPoisha > 0) {
    initialTransaction = {
      id: generateUniqueId('TXN'),
      customerId: customer.id,
      type: 'BAKI',
      amountPoisha: Math.trunc(input.initialBakiPoisha),
      transactionDate: input.initialDate,
      createdTimestamp: nowIso,
      updatedTimestamp: nowIso,
      description: input.initialDescription.trim() || 'প্রাথমিক বাকি',
      status: 'ACTIVE',
    };
  }

  const db = await openDatabase();
  const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readwrite');
  tx.objectStore(STORE_CUSTOMERS).add(customer);
  if (initialTransaction) {
    tx.objectStore(STORE_TRANSACTIONS).add(initialTransaction);
  }
  await txDone(tx);
  return { customer, initialTransaction };
}

export async function updateCustomerInfo(
  customerId: string,
  updates: {
    name: string;
    phone: string;
    address: string;
    photoDataUrl?: string;
    dueDate?: string;
  }
): Promise<Customer> {
  const cleanName = updates.name.trim();
  if (!cleanName) {
    throw new Error('কাস্টমারের নাম খালি রাখা যাবে না।');
  }
  const db = await openDatabase();
  const tx = db.transaction([STORE_CUSTOMERS], 'readwrite');
  const store = tx.objectStore(STORE_CUSTOMERS);
  const existing = await reqToPromise<Customer | undefined>(store.get(customerId));
  if (!existing) {
    throw new Error('কাস্টমার খুঁজে পাওয়া যায়নি।');
  }
  const cleanDue =
    updates.dueDate !== undefined
      ? updates.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(updates.dueDate)
        ? updates.dueDate
        : ''
      : existing.dueDate || '';
  const updated: Customer = {
    ...existing,
    name: cleanName,
    phone: updates.phone.trim(),
    address: updates.address.trim(),
    photoDataUrl:
      updates.photoDataUrl !== undefined
        ? updates.photoDataUrl
        : existing.photoDataUrl || '',
    dueDate: cleanDue,
    updatedAt: new Date().toISOString(),
  };
  store.put(updated);
  await txDone(tx);
  return updated;
}

export async function setCustomerArchived(
  customerId: string,
  archived: boolean
): Promise<Customer> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CUSTOMERS], 'readwrite');
  const store = tx.objectStore(STORE_CUSTOMERS);
  const existing = await reqToPromise<Customer | undefined>(store.get(customerId));
  if (!existing) {
    throw new Error('কাস্টমার খুঁজে পাওয়া যায়নি।');
  }
  const updated: Customer = {
    ...existing,
    archived,
    updatedAt: new Date().toISOString(),
  };
  store.put(updated);
  await txDone(tx);
  return updated;
}

export async function deleteCustomerCompletely(customerId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(
    [STORE_CUSTOMERS, STORE_TRANSACTIONS, STORE_AUDIT],
    'readwrite'
  );
  const custStore = tx.objectStore(STORE_CUSTOMERS);
  const txnStore = tx.objectStore(STORE_TRANSACTIONS);
  const auditStore = tx.objectStore(STORE_AUDIT);

  const [txnKeys, auditKeys] = await Promise.all([
    reqToPromise<IDBValidKey[]>(txnStore.index('customerId').getAllKeys(customerId)),
    reqToPromise<IDBValidKey[]>(auditStore.index('customerId').getAllKeys(customerId)),
  ]);

  for (const key of txnKeys ?? []) {
    txnStore.delete(key);
  }
  for (const key of auditKeys ?? []) {
    auditStore.delete(key);
  }
  custStore.delete(customerId);
  await txDone(tx);
}

export async function addLedgerTransaction(input: {
  customerId: string;
  type: TransactionType;
  amountPoisha: number;
  transactionDate: string;
  description: string;
}): Promise<Transaction> {
  const amount = Math.trunc(input.amountPoisha);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('সঠিক টাকার পরিমাণ লিখুন।');
  }
  if (isFutureDate(input.transactionDate)) {
    throw new Error('ভবিষ্যতের তারিখ নির্বাচন করা যাবে না।');
  }

  const db = await openDatabase();
  const tx = db.transaction([STORE_CUSTOMERS, STORE_TRANSACTIONS], 'readwrite');
  const customer = await reqToPromise<Customer | undefined>(
    tx.objectStore(STORE_CUSTOMERS).get(input.customerId)
  );
  if (!customer) {
    throw new Error('কাস্টমার খুঁজে পাওয়া যায়নি।');
  }
  if (customer.archived) {
    throw new Error('Archive করা কাস্টমারের নামে নতুন লেনদেন যোগ করা যাবে না।');
  }

  const txnStore = tx.objectStore(STORE_TRANSACTIONS);
  const existingCustomerTxns = await reqToPromise<Transaction[]>(
    txnStore.index('customerId').getAll(input.customerId)
  );

  // Duplicate transaction guard (same type, amount, date, description within 4 seconds)
  const nowMs = Date.now();
  const descTrim = input.description.trim();
  const isDuplicate = (existingCustomerTxns ?? []).some((t) => {
    const createdMs = Date.parse(t.createdTimestamp);
    return (
      t.status !== 'CANCELLED' &&
      t.type === input.type &&
      t.amountPoisha === amount &&
      t.transactionDate === input.transactionDate &&
      t.description === descTrim &&
      !Number.isNaN(createdMs) &&
      Math.abs(nowMs - createdMs) < 4000
    );
  });

  if (isDuplicate) {
    throw new Error('একই লেনদেন ডুপ্লিকেট হিসেবে আটকানো হয়েছে।');
  }

  const nowIso = new Date(nowMs).toISOString();
  const newTxn: Transaction = {
    id: generateUniqueId('TXN'),
    customerId: input.customerId,
    type: input.type,
    amountPoisha: amount,
    transactionDate: input.transactionDate,
    createdTimestamp: nowIso,
    updatedTimestamp: nowIso,
    description: descTrim,
    status: 'ACTIVE',
  };

  txnStore.add(newTxn);
  await txDone(tx);
  return newTxn;
}

export async function editTransactionWithAudit(input: {
  transactionId: string;
  newAmountPoisha: number;
  newDate: string;
  newDescription: string;
  reason: string;
  changedBy: string;
}): Promise<{ transaction: Transaction; audit: AuditEntry }> {
  const amount = Math.trunc(input.newAmountPoisha);
  if (!Number.isFinite(amount) || amount <= 0) {
    throw new Error('সঠিক টাকার পরিমাণ দিন।');
  }
  if (isFutureDate(input.newDate)) {
    throw new Error('ভবিষ্যতের তারিখ নির্বাচন করা যাবে না।');
  }
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new Error('সংশোধনের কারণ অবশ্যই লিখতে হবে।');
  }

  const db = await openDatabase();
  const tx = db.transaction([STORE_TRANSACTIONS, STORE_AUDIT], 'readwrite');
  const txnStore = tx.objectStore(STORE_TRANSACTIONS);
  const existing = await reqToPromise<Transaction | undefined>(
    txnStore.get(input.transactionId)
  );
  if (!existing) {
    throw new Error('লেনদেন খুঁজে পাওয়া যায়নি।');
  }
  if (existing.status === 'CANCELLED') {
    throw new Error('বাতিল হওয়া লেনদেন সংশোধন করা যাবে না।');
  }

  const nowIso = new Date().toISOString();
  const updated: Transaction = {
    ...existing,
    amountPoisha: amount,
    transactionDate: input.newDate,
    description: input.newDescription.trim(),
    status: 'EDITED',
    updatedTimestamp: nowIso,
  };

  const audit: AuditEntry = {
    id: generateUniqueId('AUD'),
    transactionId: existing.id,
    customerId: existing.customerId,
    action: 'EDIT',
    oldAmountPoisha: existing.amountPoisha,
    newAmountPoisha: updated.amountPoisha,
    oldDate: existing.transactionDate,
    newDate: updated.transactionDate,
    oldDescription: existing.description,
    newDescription: updated.description,
    oldStatus: existing.status,
    newStatus: 'EDITED',
    reason: cleanReason,
    changedTimestamp: nowIso,
    changedBy: input.changedBy || 'অ্যাপ মালিক',
  };

  txnStore.put(updated);
  tx.objectStore(STORE_AUDIT).add(audit);
  await txDone(tx);
  return { transaction: updated, audit };
}

export async function cancelTransactionWithAudit(input: {
  transactionId: string;
  reason: string;
  changedBy: string;
}): Promise<{ transaction: Transaction; audit: AuditEntry }> {
  const cleanReason = input.reason.trim();
  if (!cleanReason) {
    throw new Error('বাতিলের কারণ অবশ্যই লিখতে হবে।');
  }

  const db = await openDatabase();
  const tx = db.transaction([STORE_TRANSACTIONS, STORE_AUDIT], 'readwrite');
  const txnStore = tx.objectStore(STORE_TRANSACTIONS);
  const existing = await reqToPromise<Transaction | undefined>(
    txnStore.get(input.transactionId)
  );
  if (!existing) {
    throw new Error('লেনদেন খুঁজে পাওয়া যায়নি।');
  }
  if (existing.status === 'CANCELLED') {
    throw new Error('লেনদেনটি আগেই বাতিল করা হয়েছে।');
  }

  const nowIso = new Date().toISOString();
  const updated: Transaction = {
    ...existing,
    status: 'CANCELLED',
    updatedTimestamp: nowIso,
  };

  const audit: AuditEntry = {
    id: generateUniqueId('AUD'),
    transactionId: existing.id,
    customerId: existing.customerId,
    action: 'CANCEL',
    oldAmountPoisha: existing.amountPoisha,
    newAmountPoisha: existing.amountPoisha,
    oldDate: existing.transactionDate,
    newDate: existing.transactionDate,
    oldDescription: existing.description,
    newDescription: existing.description,
    oldStatus: existing.status,
    newStatus: 'CANCELLED',
    reason: cleanReason,
    changedTimestamp: nowIso,
    changedBy: input.changedBy || 'অ্যাপ মালিক',
  };

  txnStore.put(updated);
  tx.objectStore(STORE_AUDIT).add(audit);
  await txDone(tx);
  return { transaction: updated, audit };
}

export async function buildVerifiedBackupPayload(): Promise<BackupPayload> {
  const all = await loadAllData();
  if (!all.settings) {
    throw new Error('সেটিংস পাওয়া যায়নি।');
  }
  const nowIso = new Date().toISOString();
  const { failedAttempts: _f, lockoutUntil: _l, ...cleanSettings } = all.settings;

  const dataBlock: BackupPayload['data'] = {
    customers: all.customers,
    transactions: all.transactions,
    auditHistory: all.auditHistory,
    settings: {
      ...cleanSettings,
      lastBackupDate: nowIso,
    },
    backupMetadata: all.backupMetadata,
  };

  const checksum = await sha256Hex(JSON.stringify(dataBlock));
  const payload: BackupPayload = {
    app: 'HisabBondhu',
    packageName: 'com.hisabbondhu',
    version: '2.0.0',
    schemaVersion: all.settings.schemaVersion,
    exportedAt: nowIso,
    checksum,
    data: dataBlock,
  };

  // Persist backup metadata & update lastBackupDate
  const meta: BackupMetadata = {
    id: generateUniqueId('BKP'),
    createdAt: nowIso,
    customerCount: all.customers.length,
    transactionCount: all.transactions.length,
    auditCount: all.auditHistory.length,
    checksum,
  };

  const db = await openDatabase();
  const tx = db.transaction([STORE_SETTINGS, STORE_BACKUP_META], 'readwrite');
  tx.objectStore(STORE_SETTINGS).put({
    ...all.settings,
    lastBackupDate: nowIso,
  });
  tx.objectStore(STORE_BACKUP_META).put(meta);
  await txDone(tx);

  return payload;
}

export async function validateAndRestoreBackup(jsonText: string): Promise<{
  customerCount: number;
  transactionCount: number;
  auditCount: number;
}> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('ফাইলটি সঠিক JSON Backup ফরম্যাটে নেই।');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('অকার্যকর Backup ফাইল।');
  }

  const candidate = parsed as Partial<BackupPayload>;
  const validApp = candidate.app === 'HisabBondhu' || candidate.app === 'MyBakiKhata';
  const validPkg =
    candidate.packageName === 'com.hisabbondhu' || candidate.packageName === 'com.mybakhikhata';
  if (!validApp || !validPkg || !candidate.checksum || !candidate.data) {
    throw new Error('এটি হিসাব বন্ধু-এর বৈধ Backup ফাইল নয়।');
  }

  const { customers, transactions, auditHistory, settings, backupMetadata } = candidate.data;
  if (
    !Array.isArray(customers) ||
    !Array.isArray(transactions) ||
    !Array.isArray(auditHistory) ||
    !settings ||
    !settings.pinHash ||
    !settings.pinSalt
  ) {
    throw new Error('Backup ফাইলের প্রয়োজনীয় তথ্য অসম্পূর্ণ বা ক্ষতিগ্রস্ত।');
  }

  const expectedChecksum = await sha256Hex(JSON.stringify(candidate.data));
  if (expectedChecksum !== candidate.checksum) {
    throw new Error(
      'Backup ফাইলের Integrity চেক ব্যর্থ হয়েছে (ফাইলটি পরিবর্তিত বা ক্ষতিগ্রস্ত)।'
    );
  }

  const db = await openDatabase();
  const tx = db.transaction(
    [STORE_CUSTOMERS, STORE_TRANSACTIONS, STORE_AUDIT, STORE_SETTINGS, STORE_BACKUP_META],
    'readwrite'
  );

  const cStore = tx.objectStore(STORE_CUSTOMERS);
  const tStore = tx.objectStore(STORE_TRANSACTIONS);
  const aStore = tx.objectStore(STORE_AUDIT);
  const sStore = tx.objectStore(STORE_SETTINGS);
  const bStore = tx.objectStore(STORE_BACKUP_META);

  cStore.clear();
  tStore.clear();
  aStore.clear();
  bStore.clear();

  for (const c of customers) cStore.put(c);
  for (const t of transactions) tStore.put(t);
  for (const a of auditHistory) aStore.put(a);
  if (Array.isArray(backupMetadata)) {
    for (const m of backupMetadata) bStore.put(m);
  }

  sStore.put({
    ...settings,
    id: 'primary',
    failedAttempts: 0,
    lockoutUntil: null,
  });

  await txDone(tx);

  return {
    customerCount: customers.length,
    transactionCount: transactions.length,
    auditCount: auditHistory.length,
  };
}

export async function mergeCloudLedgerIntoLocal(cloud: {
  customers: Customer[];
  transactions: Transaction[];
  auditHistory: AuditEntry[];
}): Promise<{
  unsyncedCustomers: Customer[];
  unsyncedTransactions: Transaction[];
  unsyncedAudits: AuditEntry[];
}> {
  const local = await loadAllData();
  const cloudCustMap = new Map(cloud.customers.map((c) => [c.id, c]));
  const cloudTxnMap = new Map(cloud.transactions.map((t) => [t.id, t]));
  const cloudAuditIds = new Set(cloud.auditHistory.map((a) => a.id));

  const unsyncedCustomers = local.customers.filter((c) => {
    const remote = cloudCustMap.get(c.id);
    if (!remote) return true;
    return c.updatedAt > remote.updatedAt;
  });

  const unsyncedTransactions = local.transactions.filter((t) => {
    const remote = cloudTxnMap.get(t.id);
    if (!remote) return true;
    return t.updatedTimestamp > remote.updatedTimestamp;
  });

  const unsyncedAudits = local.auditHistory.filter((a) => !cloudAuditIds.has(a.id));

  const unsyncedCustIds = new Set(unsyncedCustomers.map((c) => c.id));
  const unsyncedTxnIds = new Set(unsyncedTransactions.map((t) => t.id));

  const db = await openDatabase();
  const tx = db.transaction(
    [STORE_CUSTOMERS, STORE_TRANSACTIONS, STORE_AUDIT],
    'readwrite'
  );
  const cStore = tx.objectStore(STORE_CUSTOMERS);
  const tStore = tx.objectStore(STORE_TRANSACTIONS);
  const aStore = tx.objectStore(STORE_AUDIT);

  for (const c of cloud.customers) {
    if (!unsyncedCustIds.has(c.id)) cStore.put(c);
  }
  for (const t of cloud.transactions) {
    if (!unsyncedTxnIds.has(t.id)) tStore.put(t);
  }
  for (const a of cloud.auditHistory) aStore.put(a);

  await txDone(tx);
  return { unsyncedCustomers, unsyncedTransactions, unsyncedAudits };
}

