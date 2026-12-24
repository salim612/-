export type TransactionType = 'BAKI' | 'JOMA';

export type TransactionStatus = 'ACTIVE' | 'EDITED' | 'CANCELLED';

export interface Customer {
  id: string;
  name: string;
  phone: string;
  address: string;
  photoDataUrl?: string;
  dueDate?: string; // Optional YYYY-MM-DD payment promise/due date
  createdAt: string;
  updatedAt: string;
  archived: boolean;
}

export interface Transaction {
  id: string; // Unique Transaction ID (e.g., TXN-...)
  customerId: string;
  type: TransactionType;
  amountPoisha: number; // Always positive integer in Poisha (1 Taka = 100 Poisha)
  transactionDate: string; // YYYY-MM-DD (local date, never future)
  createdTimestamp: string; // ISO timestamp of actual creation
  updatedTimestamp: string; // ISO timestamp of last update
  description: string;
  status: TransactionStatus;
}

export interface AuditEntry {
  id: string;
  transactionId: string;
  customerId: string;
  action: 'EDIT' | 'CANCEL';
  oldAmountPoisha: number;
  newAmountPoisha: number;
  oldDate: string;
  newDate: string;
  oldDescription: string;
  newDescription: string;
  oldStatus: TransactionStatus;
  newStatus: TransactionStatus;
  reason: string;
  changedTimestamp: string;
  changedBy: string;
}

export type AppLanguage = 'bn' | 'en';

export interface AppSettings {
  id: 'primary';
  schemaVersion: number;
  pinHash: string;
  pinSalt: string;
  pinLength: number;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  requirePinOnLaunch?: boolean;
  autoLockMinutes: 0 | 1 | 5 | 15;
  recoveryCodeHash: string;
  recoveryCodeSalt: string;
  shopName: string;
  ownerName: string;
  ownerPhone?: string;
  ownerPhotoDataUrl?: string;
  theme?: 'dark' | 'light';
  language?: AppLanguage;
  soundEffectsEnabled?: boolean;
  lastBackupDate: string | null;
  failedAttempts: number;
  lockoutUntil: number | null;
}

export interface BackupMetadata {
  id: string;
  createdAt: string;
  customerCount: number;
  transactionCount: number;
  auditCount: number;
  checksum: string;
}

export interface BackupPayload {
  app: 'HisabBondhu' | 'MyBakiKhata';
  packageName: 'com.hisabbondhu' | 'com.mybakhikhata';
  version: string;
  schemaVersion: number;
  exportedAt: string;
  checksum: string;
  data: {
    customers: Customer[];
    transactions: Transaction[];
    auditHistory: AuditEntry[];
    settings: Omit<AppSettings, 'failedAttempts' | 'lockoutUntil'>;
    backupMetadata: BackupMetadata[];
  };
}

export interface CustomerBalanceSummary {
  customerId: string;
  bakiPoisha: number;
  advancePoisha: number;
  totalBakiPoisha: number;
  totalJomaPoisha: number;
  bakiCount: number;
  jomaCount: number;
  lastTransactionDate: string | null;
  lastTransactionTimestamp: string | null;
}

export interface DashboardMetrics {
  totalReceivablePoisha: number; // মোট পাওনা
  totalCollectedPoisha: number;  // মোট জমা
  totalAdvancePoisha: number;    // মোট অগ্রিম
  totalCustomers: number;        // মোট কাস্টমার (active)
  archivedCustomers: number;
  todayBakiPoisha: number;
  todayJomaPoisha: number;
  todayTransactionCount: number;
}
