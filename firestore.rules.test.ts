/**
 * Security Rules Verification Suite (Dirty Dozen Adversarial Payloads)
 * Documents the 12 mandatory PERMISSION_DENIED invariants enforced by firestore.rules.
 */
export const DIRTY_DOZEN_SPECS = [
  {
    id: 1,
    name: 'Self-Upgrade Attack on Create',
    targetPath: '/users/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'Non-admin create enforces subscriptionStatus == "free".',
  },
  {
    id: 2,
    name: 'Profile Escalation Update without Atomic Code',
    targetPath: '/users/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'getAfter(/activationCodes/{code}).used == true && usedByUid == uid required.',
  },
  {
    id: 3,
    name: 'Ghost Field Shadow Update',
    targetPath: '/users/userA',
    expected: 'PERMISSION_DENIED',
    reason: 'keys().hasOnly(...) and affectedKeys().hasOnly(...) reject unknown keys.',
  },
  {
    id: 4,
    name: 'Email Spoofing Attack (unverified admin email)',
    targetPath: '/appConfig/global',
    expected: 'PERMISSION_DENIED',
    reason: 'isAdmin() requires request.auth.token.email_verified == true.',
  },
  {
    id: 5,
    name: 'Cross-Tenant PII Read',
    targetPath: '/users/userB/customers',
    expected: 'PERMISSION_DENIED',
    reason: 'isOwner(userId) enforces request.auth.uid == userId.',
  },
  {
    id: 6,
    name: 'Activation Code Reuse Attack',
    targetPath: '/activationCodes/MBK-TEST-1',
    expected: 'PERMISSION_DENIED',
    reason: 'existing().used == false enforced before redemption.',
  },
  {
    id: 7,
    name: 'Non-Atomic Code Tampering',
    targetPath: '/activationCodes/MBK-TEST-1',
    expected: 'PERMISSION_DENIED',
    reason: 'getAfter(/users/{uid}).subscriptionStatus == "lifetime" enforced.',
  },
  {
    id: 8,
    name: 'Fake Payment Self-Approval',
    targetPath: '/subscriptionRequests/req1',
    expected: 'PERMISSION_DENIED',
    reason: 'Create enforces status == "pending"; update enforces isAdmin().',
  },
  {
    id: 9,
    name: 'Cancelled Transaction Resurrection',
    targetPath: '/users/userA/transactions/txn1',
    expected: 'PERMISSION_DENIED',
    reason: 'existing().status != "CANCELLED" enforces terminal state lock.',
  },
  {
    id: 10,
    name: 'Audit History Tampering',
    targetPath: '/users/userA/auditHistory/aud1',
    expected: 'PERMISSION_DENIED',
    reason: 'allow update: if false; allow delete only if parent customer document is deleted.',
  },
  {
    id: 11,
    name: 'Blocked Account Write',
    targetPath: '/users/blockedUser/customers/c1',
    expected: 'PERMISSION_DENIED',
    reason: 'isActiveUserAccount(userId) checks parent accountStatus == "active".',
  },
  {
    id: 12,
    name: 'Resource Poisoning / Invalid ID',
    targetPath: '/users/userA/customers/' + 'x'.repeat(200),
    expected: 'PERMISSION_DENIED',
    reason: 'isValidId enforces size <= 128 and ^[a-zA-Z0-9_\\-]+$.',
  },
];
