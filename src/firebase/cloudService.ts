import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ActivationCodeDoc,
  ADMIN_OWNER_EMAIL,
  CloudUserProfile,
  DEFAULT_APP_CONFIG,
  GlobalAppConfig,
  SubscriptionRequestDoc,
} from '../types/cloud';
import { AuditEntry, Customer, Transaction } from '../types/ledger';
import { CURRENT_APP_VERSION, SEMVER_PATTERN } from '../utils/appVersion';
import { generateUniqueId } from '../utils/formatters';
import { isSafeAvatarDataUrl, isSafeExternalUrl } from '../utils/imageUpload';
import { db, handleFirestoreError, OperationType } from './config';

export function isOwnerAdminEmail(email?: string | null, emailVerified?: boolean): boolean {
  return Boolean(
    email &&
      email.toLowerCase() === ADMIN_OWNER_EMAIL.toLowerCase() &&
      emailVerified === true
  );
}

export async function checkIsAdmin(user: User): Promise<boolean> {
  if (isOwnerAdminEmail(user.email, user.emailVerified)) return true;
  if (!user.emailVerified) return false;
  const adminPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function ensureCloudBootstrap(
  user: User,
  localShopName: string
): Promise<{ profile: CloudUserProfile; isAdmin: boolean; appConfig: GlobalAppConfig }> {
  const isOwner = isOwnerAdminEmail(user.email, user.emailVerified);
  const profilePath = `users/${user.uid}`;

  let profile: CloudUserProfile;
  try {
    const userRef = doc(db, 'users', user.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const payload: CloudUserProfile = {
        uid: user.uid,
        displayName: (user.displayName || user.email?.split('@')[0] || 'ব্যবসা মালিক').slice(0, 100),
        email: (user.email || '').slice(0, 150),
        shopName: (localShopName || 'হিসাব বন্ধু').slice(0, 120),
        phone: '',
        photoDataUrl: '',
        subscriptionStatus: isOwner ? 'lifetime' : 'free',
        accountStatus: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, payload);
      const createdSnap = await getDoc(userRef);
      profile = createdSnap.data() as CloudUserProfile;
    } else {
      profile = snap.data() as CloudUserProfile;
      // Ensure owner is always lifetime free
      if (isOwner && profile.subscriptionStatus !== 'lifetime') {
        await updateDoc(userRef, {
          subscriptionStatus: 'lifetime',
          accountStatus: 'active',
          updatedAt: serverTimestamp(),
        });
        profile = { ...profile, subscriptionStatus: 'lifetime', accountStatus: 'active' };
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, profilePath);
  }

  let isAdmin = isOwner;
  if (isOwner) {
    try {
      const adminRef = doc(db, 'admins', user.uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid: user.uid,
          email: user.email || ADMIN_OWNER_EMAIL,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `admins/${user.uid}`);
    }
  } else {
    isAdmin = await checkIsAdmin(user);
  }

  let appConfig: GlobalAppConfig = DEFAULT_APP_CONFIG;
  try {
    const cfgRef = doc(db, 'appConfig', 'global');
    const cfgSnap = await getDoc(cfgRef);
    if (cfgSnap.exists()) {
      appConfig = { ...DEFAULT_APP_CONFIG, ...(cfgSnap.data() as GlobalAppConfig) };
    } else if (isAdmin) {
      const initialCfg: GlobalAppConfig = {
        ...DEFAULT_APP_CONFIG,
        updatedAt: serverTimestamp(),
      };
      await setDoc(cfgRef, initialCfg);
      appConfig = DEFAULT_APP_CONFIG;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, 'appConfig/global');
  }

  return { profile, isAdmin, appConfig };
}

export async function fetchCloudLedger(uid: string): Promise<{
  customers: Customer[];
  transactions: Transaction[];
  auditHistory: AuditEntry[];
}> {
  try {
    const [cSnap, tSnap, aSnap] = await Promise.all([
      getDocs(query(collection(db, 'users', uid, 'customers'), limit(500))),
      getDocs(query(collection(db, 'users', uid, 'transactions'), limit(1500))),
      getDocs(query(collection(db, 'users', uid, 'auditHistory'), limit(1000))),
    ]);

    const customers = cSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        name: data.name,
        phone: data.phone,
        address: data.address,
        photoDataUrl: isSafeAvatarDataUrl(data.photoDataUrl) ? data.photoDataUrl : '',
        dueDate: typeof data.dueDate === 'string' ? data.dueDate : '',
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        archived: Boolean(data.archived),
      } as Customer;
    });

    const transactions = tSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        customerId: data.customerId,
        type: data.type,
        amountPoisha: Number(data.amountPoisha),
        transactionDate: data.transactionDate,
        createdTimestamp: data.createdTimestamp,
        updatedTimestamp: data.updatedTimestamp,
        description: data.description,
        status: data.status,
      } as Transaction;
    });

    const auditHistory = aSnap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        transactionId: data.transactionId,
        customerId: data.customerId,
        action: data.action,
        oldAmountPoisha: Number(data.oldAmountPoisha),
        newAmountPoisha: Number(data.newAmountPoisha),
        oldDate: data.oldDate,
        newDate: data.newDate,
        oldDescription: data.oldDescription,
        newDescription: data.newDescription,
        oldStatus: data.oldStatus,
        newStatus: data.newStatus,
        reason: data.reason,
        changedTimestamp: data.changedTimestamp,
        changedBy: data.changedBy,
      } as AuditEntry;
    });

    return { customers, transactions, auditHistory };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/ledger`);
  }
}

export async function pushCustomerToCloud(uid: string, customer: Customer): Promise<void> {
  const path = `users/${uid}/customers/${customer.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'customers', customer.id), {
      id: customer.id,
      ownerId: uid,
      name: customer.name.slice(0, 120),
      phone: customer.phone.slice(0, 30),
      address: customer.address.slice(0, 240),
      photoDataUrl: isSafeAvatarDataUrl(customer.photoDataUrl) ? customer.photoDataUrl : '',
      dueDate: customer.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(customer.dueDate) ? customer.dueDate : '',
      createdAt: customer.createdAt.slice(0, 40),
      updatedAt: customer.updatedAt.slice(0, 40),
      archived: customer.archived,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateCustomerInCloud(uid: string, customer: Customer): Promise<void> {
  const path = `users/${uid}/customers/${customer.id}`;
  try {
    await updateDoc(doc(db, 'users', uid, 'customers', customer.id), {
      name: customer.name.slice(0, 120),
      phone: customer.phone.slice(0, 30),
      address: customer.address.slice(0, 240),
      photoDataUrl: isSafeAvatarDataUrl(customer.photoDataUrl) ? customer.photoDataUrl : '',
      dueDate: customer.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(customer.dueDate) ? customer.dueDate : '',
      archived: customer.archived,
      updatedAt: customer.updatedAt.slice(0, 40),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteCustomerCompletelyFromCloud(
  uid: string,
  customerId: string
): Promise<void> {
  const path = `users/${uid}/customers/${customerId}`;
  try {
    const [txnSnap, auditSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'users', uid, 'transactions'),
          where('customerId', '==', customerId)
        )
      ),
      getDocs(
        query(
          collection(db, 'users', uid, 'auditHistory'),
          where('customerId', '==', customerId)
        )
      ),
    ]);

    const refsToDelete = [
      doc(db, 'users', uid, 'customers', customerId),
      ...txnSnap.docs.map((d) => d.ref),
      ...auditSnap.docs.map((d) => d.ref),
    ];

    // Customer document is always deleted in the first batch so Firestore rules'
    // !existsAfter(.../customers/{customerId}) check passes for child deletions.
    for (let i = 0; i < refsToDelete.length; i += 400) {
      const batch = writeBatch(db);
      for (const ref of refsToDelete.slice(i, i + 400)) {
        batch.delete(ref);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function pushTransactionToCloud(uid: string, txn: Transaction): Promise<void> {
  const path = `users/${uid}/transactions/${txn.id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'transactions', txn.id), {
      id: txn.id,
      ownerId: uid,
      customerId: txn.customerId,
      type: txn.type,
      amountPoisha: Math.trunc(txn.amountPoisha),
      transactionDate: txn.transactionDate.slice(0, 10),
      createdTimestamp: txn.createdTimestamp.slice(0, 40),
      updatedTimestamp: txn.updatedTimestamp.slice(0, 40),
      description: txn.description.slice(0, 300),
      status: txn.status,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function updateTransactionAndAuditInCloud(
  uid: string,
  txn: Transaction,
  audit: AuditEntry
): Promise<void> {
  const path = `users/${uid}/transactions/${txn.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'transactions', txn.id), {
      amountPoisha: Math.trunc(txn.amountPoisha),
      transactionDate: txn.transactionDate.slice(0, 10),
      description: txn.description.slice(0, 300),
      status: txn.status,
      updatedTimestamp: txn.updatedTimestamp.slice(0, 40),
    });
    batch.set(doc(db, 'users', uid, 'auditHistory', audit.id), {
      id: audit.id,
      ownerId: uid,
      transactionId: audit.transactionId,
      customerId: audit.customerId,
      action: audit.action,
      oldAmountPoisha: Math.trunc(audit.oldAmountPoisha),
      newAmountPoisha: Math.trunc(audit.newAmountPoisha),
      oldDate: audit.oldDate.slice(0, 16),
      newDate: audit.newDate.slice(0, 16),
      oldDescription: audit.oldDescription.slice(0, 300),
      newDescription: audit.newDescription.slice(0, 300),
      oldStatus: audit.oldStatus,
      newStatus: audit.newStatus,
      reason: audit.reason.slice(0, 300),
      changedTimestamp: audit.changedTimestamp.slice(0, 40),
      changedBy: audit.changedBy.slice(0, 100),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function syncLocalBatchToCloud(
  uid: string,
  customers: Customer[],
  transactions: Transaction[],
  auditHistory: AuditEntry[]
): Promise<void> {
  const commitOps = async (
    ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
    pathLabel: string
  ) => {
    try {
      for (let i = 0; i < ops.length; i += 400) {
        const batch = writeBatch(db);
        for (const op of ops.slice(i, i + 400)) {
          op(batch);
        }
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, pathLabel);
    }
  };

  // 1. Sync customers first
  const customerOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const c of customers) {
    if (!c.id || !c.name?.trim()) continue;
    customerOps.push((b) =>
      b.set(doc(db, 'users', uid, 'customers', c.id), {
        id: c.id,
        ownerId: uid,
        name: c.name.trim().slice(0, 120),
        phone: (c.phone || '').slice(0, 30),
        address: (c.address || '').slice(0, 240),
        photoDataUrl: isSafeAvatarDataUrl(c.photoDataUrl) ? c.photoDataUrl : '',
        dueDate: c.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(c.dueDate) ? c.dueDate : '',
        createdAt: (c.createdAt || new Date().toISOString()).slice(0, 40),
        updatedAt: (c.updatedAt || new Date().toISOString()).slice(0, 40),
        archived: Boolean(c.archived),
      })
    );
  }
  if (customerOps.length > 0) {
    await commitOps(customerOps, `users/${uid}/customers`);
  }

  // 2. Sync transactions second
  const txnOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const t of transactions) {
    const amount = Math.trunc(t.amountPoisha);
    if (!t.id || !t.customerId || amount <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(t.transactionDate || '')) {
      continue;
    }
    txnOps.push((b) =>
      b.set(doc(db, 'users', uid, 'transactions', t.id), {
        id: t.id,
        ownerId: uid,
        customerId: t.customerId,
        type: t.type,
        amountPoisha: amount,
        transactionDate: t.transactionDate.slice(0, 10),
        createdTimestamp: (t.createdTimestamp || new Date().toISOString()).slice(0, 40),
        updatedTimestamp: (t.updatedTimestamp || new Date().toISOString()).slice(0, 40),
        description: (t.description || '').slice(0, 300),
        status: t.status,
      })
    );
  }
  if (txnOps.length > 0) {
    await commitOps(txnOps, `users/${uid}/transactions`);
  }

  // 3. Sync audit history last
  const auditOps: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
  for (const a of auditHistory) {
    if (!a.id || !a.transactionId || !a.customerId || !a.reason?.trim()) continue;
    auditOps.push((b) =>
      b.set(doc(db, 'users', uid, 'auditHistory', a.id), {
        id: a.id,
        ownerId: uid,
        transactionId: a.transactionId,
        customerId: a.customerId,
        action: a.action,
        oldAmountPoisha: Math.max(1, Math.trunc(a.oldAmountPoisha)),
        newAmountPoisha: Math.max(1, Math.trunc(a.newAmountPoisha)),
        oldDate: (a.oldDate || '').slice(0, 16),
        newDate: (a.newDate || '').slice(0, 16),
        oldDescription: (a.oldDescription || '').slice(0, 300),
        newDescription: (a.newDescription || '').slice(0, 300),
        oldStatus: a.oldStatus,
        newStatus: a.newStatus,
        reason: a.reason.trim().slice(0, 300),
        changedTimestamp: (a.changedTimestamp || new Date().toISOString()).slice(0, 40),
        changedBy: (a.changedBy || 'অ্যাপ মালিক').slice(0, 100),
      })
    );
  }
  if (auditOps.length > 0) {
    await commitOps(auditOps, `users/${uid}/auditHistory`);
  }
}

export async function updateUserProfileShopName(
  uid: string,
  displayName: string,
  shopName: string,
  phone?: string,
  photoDataUrl?: string
): Promise<void> {
  try {
    const updates: Record<string, unknown> = {
      displayName: displayName.slice(0, 100),
      shopName: shopName.slice(0, 120),
      updatedAt: serverTimestamp(),
    };
    if (phone !== undefined) {
      updates.phone = phone.slice(0, 30);
    }
    if (photoDataUrl !== undefined) {
      updates.photoDataUrl = isSafeAvatarDataUrl(photoDataUrl) ? photoDataUrl : '';
    }
    await updateDoc(doc(db, 'users', uid), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function redeemActivationCode(
  uid: string,
  email: string,
  rawCode: string
): Promise<void> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  if (!code) throw new Error('সঠিক Activation Code লিখুন।');

  const codeRef = doc(db, 'activationCodes', code);
  let snap;
  try {
    snap = await getDoc(codeRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `activationCodes/${code}`);
  }

  if (!snap.exists()) {
    throw new Error('এই Activation Code-টি পাওয়া যায়নি।');
  }
  const data = snap.data() as ActivationCodeDoc;
  if (data.used) {
    throw new Error('এই Activation Code-টি ইতিমধ্যেই ব্যবহার করা হয়েছে।');
  }

  try {
    const batch = writeBatch(db);
    batch.update(codeRef, {
      used: true,
      usedByUid: uid,
      usedByEmail: email.slice(0, 150),
      usedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid), {
      subscriptionStatus: 'lifetime',
      activatedByCode: code,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `activationCodes/${code}`);
  }
}

export async function submitSubscriptionPaymentRequest(input: {
  uid: string;
  email: string;
  displayName: string;
  paymentMethod: SubscriptionRequestDoc['paymentMethod'];
  senderPhone: string;
  trxId: string;
  amountText: string;
}): Promise<SubscriptionRequestDoc> {
  const id = generateUniqueId('SUB');
  const reqDoc: SubscriptionRequestDoc = {
    id,
    uid: input.uid,
    email: input.email.slice(0, 150),
    displayName: input.displayName.slice(0, 100),
    paymentMethod: input.paymentMethod,
    senderPhone: input.senderPhone.trim().slice(0, 30),
    trxId: input.trxId.trim().slice(0, 80),
    amountText: input.amountText.trim().slice(0, 40) || '৳৪৯৯',
    status: 'pending',
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'subscriptionRequests', id), reqDoc);
    return reqDoc;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `subscriptionRequests/${id}`);
  }
}

export async function fetchUserSubscriptionRequests(
  uid: string
): Promise<SubscriptionRequestDoc[]> {
  try {
    const snap = await getDocs(
      query(
        collection(db, 'subscriptionRequests'),
        where('uid', '==', uid),
        limit(20)
      )
    );
    return snap.docs.map((d) => d.data() as SubscriptionRequestDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subscriptionRequests');
  }
}

// --- Admin Operations ---

export async function adminFetchAllUsers(): Promise<CloudUserProfile[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as CloudUserProfile);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminFetchSubscriptionRequests(): Promise<SubscriptionRequestDoc[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'subscriptionRequests'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as SubscriptionRequestDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subscriptionRequests');
  }
}

export async function adminFetchActivationCodes(): Promise<ActivationCodeDoc[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'activationCodes'), orderBy('createdAt', 'desc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as ActivationCodeDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'activationCodes');
  }
}

export async function adminGenerateActivationCode(
  adminUid: string,
  note: string
): Promise<ActivationCodeDoc> {
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(36).toUpperCase().padStart(2, '0'))
    .join('')
    .slice(0, 6);
  const code = `MBK-LIFE-${rand}`;
  const docData: ActivationCodeDoc = {
    code,
    used: false,
    usedByUid: '',
    usedByEmail: '',
    createdByUid: adminUid,
    note: note.trim().slice(0, 120),
    createdAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'activationCodes', code), docData);
    return docData;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `activationCodes/${code}`);
  }
}

export async function adminDeleteActivationCode(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'activationCodes', code));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `activationCodes/${code}`);
  }
}

export async function adminApproveSubscriptionRequest(
  requestId: string,
  targetUid: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'subscriptionRequests', requestId), {
      status: 'approved',
      adminNote: 'Admin কর্তৃক অনুমোদিত',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', targetUid), {
      subscriptionStatus: 'lifetime',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subscriptionRequests/${requestId}`);
  }
}

export async function adminRejectSubscriptionRequest(
  requestId: string,
  adminNote: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'subscriptionRequests', requestId), {
      status: 'rejected',
      adminNote: adminNote.trim().slice(0, 200) || 'তথ্য যাচাইয়ে মেলেনি',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `subscriptionRequests/${requestId}`);
  }
}

export async function adminUpdateUserAccess(
  targetUid: string,
  updates: { subscriptionStatus?: 'free' | 'lifetime'; accountStatus?: 'active' | 'blocked' }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', targetUid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

export async function adminSaveAppConfig(config: GlobalAppConfig): Promise<void> {
  const cleanVersion = config.latestAppVersion.trim();
  const safeVersion = SEMVER_PATTERN.test(cleanVersion) ? cleanVersion.slice(0, 24) : CURRENT_APP_VERSION;
  const cleanDownloadUrl = config.updateDownloadUrl.trim().slice(0, 500);
  const safeDownloadUrl =
    cleanDownloadUrl === '' || isSafeExternalUrl(cleanDownloadUrl) ? cleanDownloadUrl : '';

  try {
    await setDoc(doc(db, 'appConfig', 'global'), {
      requireSubscriptionForUse: config.requireSubscriptionForUse,
      lifetimePriceText: config.lifetimePriceText.slice(0, 100),
      paymentInstructions: config.paymentInstructions.slice(0, 500),
      adsEnabled: config.adsEnabled,
      adTitle: config.adTitle.slice(0, 120),
      adDescription: config.adDescription.slice(0, 300),
      adCtaText: config.adCtaText.slice(0, 60),
      adTargetUrl: config.adTargetUrl.slice(0, 300),
      adMobBannerId: config.adMobBannerId.slice(0, 120),
      adMobInterstitialId: config.adMobInterstitialId.slice(0, 120),
      latestAppVersion: safeVersion,
      updateDownloadUrl: safeDownloadUrl,
      updateReleaseNotes: config.updateReleaseNotes.trim().slice(0, 500),
      forceUpdate: Boolean(config.forceUpdate),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'appConfig/global');
  }
}
