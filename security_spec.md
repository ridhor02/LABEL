# Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Master Gate & Ownership Invariant**: Every document in `/parts/{partId}` and `/label_transactions/{transactionId}` must be owned by the authenticated, email-verified user (`ownerId == request.auth.uid` and `request.auth.token.email_verified == true`).
2. **Schema & Boundary Invariant**: All required keys must be present, no extra/shadow fields are permitted (`hasAll` + `hasOnly`), string fields must adhere to strict `minLength`/`maxLength` boundaries and regex patterns where specified, and integer fields must remain within defined operational bounds.
3. **Path Variable Hardening**: Every single-document operation (`get`, `create`, `update`, `delete`) must validate `{partId}` and `{transactionId}` via `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
4. **Immutability & Temporal Integrity**: `ownerId` and `createdAt` are immutable after document creation. `createdAt` on create and `updatedAt` on create/update must equal `request.time`. `label_transactions` are immutable ledger records (`allow update: if false`).
5. **Query Enforcer**: All `allow list` rules explicitly verify `existing().ownerId == request.auth.uid` so unauthorized query scraping is rejected by the server rules.

## 2. The "Dirty Dozen" Payloads

1. **Payload 1 (Identity Spoofing on Part Create)**: `ownerId: "attacker_other_uid"` when `request.auth.uid == "user_123"`.
2. **Payload 2 (Unverified Email Spoof)**: Authenticated user with `email_verified: false` attempting to create a `Part`.
3. **Payload 3 (Shadow Field Injection on Part Create)**: Valid `Part` payload plus `"isAdmin": true`.
4. **Payload 4 (Oversized String DoW Attack)**: `partName` with 5,000 characters (exceeds `maxLength: 120`).
5. **Payload 5 (Invalid Part Number Pattern)**: `partNumber: "<script>alert(1)</script>"` failing regex `^[A-Za-z0-9_.\-/ ]+$`.
6. **Payload 6 (Client Timestamp Forgery)**: `createdAt` set to a past or future timestamp instead of `request.time`.
7. **Payload 7 (Path ID Poisoning)**: Creating a part at `/parts/invalid$id!with@spaces` failing `isValidId`.
8. **Payload 8 (Immutable Field Tampering on Part Update)**: Attempting to change `ownerId` or `createdAt` during an `update` on `/parts/{partId}`.
9. **Payload 9 (Value Poisoning on Whitelisted Update Key)**: Updating `standardPack` on `/parts/{partId}` with a negative integer `-50` or string `"many"`.
10. **Payload 10 (Invalid Enum on LabelTransaction)**: Creating a `LabelTransaction` with `transactionType: "HACKED_TYPE"`.
11. **Payload 11 (Unbounded Array Overflow on LabelTransaction)**: Creating a `LabelTransaction` with `partNumbers` containing 25 items (exceeds `size() <= 10`) or non-string first element.
12. **Payload 12 (Cross-Tenant List/Get Scraping)**: User `"user_123"` attempting to `get` or `list` documents where `resource.data.ownerId == "user_999"`.
