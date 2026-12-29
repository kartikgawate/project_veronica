# Veronica Firestore Security Specification

## Scope & Zero-Login Architecture
Veronica's core workspace is zero-login. Saved briefs and immutable version snapshots are scoped under a high-entropy random capability identifier (`workspaceId`, 192-bit CSPRNG, matching `^ws_[a-zA-Z0-9_\-]{30,80}$`) held client-side in `localStorage` or shared via a Resume Link.

> Note: Because there is no login wall, anyone possessing a Workspace Resume Link can view/edit/delete briefs inside that specific workspace ID. Root workspace enumeration (`allow list` on `/workspaces`) is strictly denied.

## Core Data Invariants
1. **Default Deny**: Unmatched collections and paths (including `/test/connection` and `/workspaces`) reject all reads and writes.
2. **Workspace Scoping**: Every `get`, `list`, `create`, `update`, and `delete` enforces `isValidWorkspaceId(workspaceId)` and binds `workspaceId` / `briefId` document fields to the URL path.
3. **Immutable Version History**: `versions/{versionId}` sets `allow update: if false;`. Restores and edits must append a new snapshot (`v{N+1}`).
4. **Strict Keys & Types**: `create` and `update` verify `hasAll`, `hasOnly`, exact types, bounded sizes, allowed enums (`BLOCKED`, `CAUTION`, `READY`), and server timestamps (`request.time`).
5. **PII Redaction Guarantee**: Raw phones/emails/cards are redacted or tokenized (`[PHONE_1]`, `[EMAIL_1]`) before any Firestore write. Reversible mappings live only as AES-256-GCM ciphertext in server memory with a 24h TTL.

## Adversarial Payloads Rejected
1. Blanket write to `/workspaces/{id}` -> rejected (default deny).
2. Listing `/workspaces` to enumerate users -> rejected (`allow read, write: if false`).
3. Short/guessable `workspaceId` (e.g. `ws_demo`) -> rejected (`isValidWorkspaceId`).
4. Mutating an existing snapshot `versions/v1` -> rejected (`allow update: if false`).
5. Injecting a ghost field (`isAdmin: true`) into `briefs/{id}` -> rejected (`hasOnly`).
6. Creating a brief with `readinessScore: 150` -> rejected (range `0..100`).
7. Creating a brief with spoofed client timestamp -> rejected (`request.time`).
8. Creating an orphaned version without a parent brief -> rejected (`existsAfter`).
9. Changing `workspaceId`, `briefId`, or `createdAt` on update -> rejected (immutability checks).
10. Skipping or decrementing `latestVersion` on update -> rejected (`latestVersion == existing().latestVersion + 1`).
11. Injecting oversized strings (>25KB brief text, >160 char title) -> rejected (`.size()` checks).
12. Storing unredacted `rawMappings` inside Firestore -> rejected (`hasOnly`).
