# Security Specification & Payload-First TDD — MyBakiKhata

## 1. Data Invariants
1. **Owner & Admin Privilege Isolation**: Only `lxsalimchowdury@gmail.com` (with `email_verified == true`) or UIDs present in `/admins/{uid}` have Admin privileges. Users cannot self-assign admin status or `subscriptionStatus: 'lifetime'`.
2. **Atomic Activation Code Redemption**: A normal user can transition `subscriptionStatus` from `'free'` to `'lifetime'` ONLY when atomically marking a valid, unused `/activationCodes/{codeId}` document as `used: true` in the same Firestore batch (`getAfter` verification on both documents).
3. **PII & Ledger Isolation**: Only the profile owner (`uid == request.auth.uid`) or Admin can read `/users/{userId}`. Only the verified active owner can read/write `/users/{userId}/customers`, `/transactions`, and `/auditHistory`.
4. **Immutable Audit History**: Documents in `/users/{userId}/auditHistory/{auditId}` can only be created—never updated, and only deleted atomically alongside their parent `/users/{userId}/customers/{customerId}` deletion.
5. **Terminal Transaction Lock**: Once a transaction's `status` becomes `'CANCELLED'`, it cannot be updated, and transactions can only be deleted atomically when their parent customer document is deleted.
6. **Master Gate**: Subcollection writes under `/users/{userId}/*` require the parent `/users/{userId}` document to exist with `accountStatus == 'active'`.
7. **Server Timestamps**: `createdAt` and `updatedAt` on `/users`, `/activationCodes`, `/subscriptionRequests`, and `/appConfig` must equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Upgrade Attack**: Normal user attempts `create` on `/users/{uid}` with `subscriptionStatus: 'lifetime'`.
2. **Profile Escalation Update**: Normal user attempts `update` on `/users/{uid}` changing `subscriptionStatus` to `'lifetime'` without a valid `activationCodes` atomic batch.
3. **Ghost Field Shadow Update**: Normal user attempts `update` on `/users/{uid}` adding `{ isAdmin: true }`.
4. **Email Spoofing Attack**: User with `email: 'lxsalimchowdury@gmail.com'` and `email_verified: false` attempts to write `/appConfig/global`.
5. **Cross-Tenant PII Read**: User A attempts `get` or `list` on `/users/{userB}` or `/users/{userB}/customers`.
6. **Code Reuse Attack**: User attempts to redeem an already `used: true` activation code.
7. **Non-Atomic Code Tampering**: User attempts to mark an activation code `used: true` without upgrading their own `/users/{uid}` in the same batch.
8. **Fake Payment Self-Approval**: User attempts `create` or `update` on `/subscriptionRequests/{id}` with `status: 'approved'`.
9. **Cancelled Transaction Resurrection**: User attempts `update` on a transaction whose `existing().status == 'CANCELLED'`.
10. **Audit Tampering**: User attempts `update` or `delete` on `/users/{uid}/auditHistory/{auditId}`.
11. **Blocked Account Write**: User with `accountStatus == 'blocked'` attempts to create a customer or transaction.
12. **Resource Poisoning / Invalid ID**: User attempts to write a document with a >128 char ID or invalid characters (`foo/bar` or 5KB string in `name`).
