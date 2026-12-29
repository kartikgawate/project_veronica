# Veronica — Evidence-Locked Requirements Verifier

**By Team Six Spartans** · Live App: [https://veronica0.ai.studio](https://veronica0.ai.studio)

Veronica converts messy, multilingual client project briefs (English, Hinglish, Marathi-English, Hindi/Devanagari, Spanish, French, German, Arabic, CJK, and physical/non-software scopes) into offset-locked EARS requirements, ambiguity flags, prioritized clarification questions, and a live 0–100 Readiness Gate — with **zero assumptions** (`"To be confirmed"` for every unstated fact) and **zero login walls**. Teams can inspect exact verbatim quote offsets, protect personal details before analysis with deterministic PII redaction and an optional encrypted 24-hour vault, save immutable version snapshots with side-by-side diffs, share SHA-256 tamper-evident client sign-off links, and export executive PDFs or tool-ready payloads.

---

## Core Working Features

- **Zero-Login Workspace:** Open `/` and start immediately — no login wall, signup modal, OTP, or mandatory Terms & Conditions checkbox. Includes 4 one-click **Try Sample Brief** buttons so anyone can explore the full flow without typing.
- **Multilingual Evidence-Locked Analysis:** Calls Gemini (`gemini-3.5-flash-lite` default server model, configurable via `GEMINI_MODEL`) through `POST /api/analyze-project` with strict Zod validation and exact UTF-16 `[char_start:char_end]` substring offset verification. Automatically falls back to the local deterministic rule-based engine when no API key is set or rate limits trigger.
- **Contextual Hard-Blocker Readiness Gate:** Computes live 0–100 readiness across `BLOCKED`, `CAUTION`, and `READY` zones. Any unresolved Foundational requirement blocks `READY` regardless of numeric score.
- **PII Redaction & Optional Encrypted 24h Vault:** Masks phones, emails, and 12–16 digit card/account numbers locally before analysis, storage, or sharing. Optional server-side AES-256-GCM vault (`server/piiVault.ts`) swaps raw PII for `[PII_TOKEN_n]` placeholders with 24-hour expiry and authorized re-export. Uses `PII_VAULT_KEY` when set or an ephemeral in-memory CSPRNG key otherwise.
- **Saved Briefs, Immutable Version History & Diff Viewer:** Saves briefs explicitly (never auto-saving per keystroke) under a random capability workspace ID (`ws_...`) in Firestore, with automatic **Local Session Mode** fallback when offline or over quota. Compare any two versions with Added / Modified / Removed diffs and **Restore as New Version**.
- **Scope-Creep Tripwire & Gap Simulator:** Compares follow-up client messages against the active brief baseline via `POST /api/tripwire/analyze` (with deterministic offline fallback) to classify *New Scope*, *Clarification*, and *Contradiction* with schedule/cost/scope risk ratings and 1-click Add-on logging.
- **Zero-Login Client Sign-Off Links (`/signoff/:token` & `#signoff/:token`):** Computes a real client-side SHA-256 digest over the canonical normalized scope snapshot. Direct hard refreshes on `/signoff/:token` serve `index.html` cleanly (no 404). Includes live **Verify Hash Integrity**, inline critical question answers, **Approve & Lock Sign-Off** (immutable once locked in `firestore.rules`), and **Request Changes**.
- **Guided Helpline & Escalation (`? Guide`):** Contextual plain-language walkthrough, 3 quick FAQs, and PII-redacted escalation tickets (`POST /api/helpline/escalate`) with honest `preview_only` receipts and safe `mailto:` fallback when email keys are unset.
- **Two-Level Field → Specialization Weighted Token Ledger:** Persistent pattern taxonomy with 6 primary + 6 secondary specializations (`Seed Baseline`), silent Firebase Anonymous Auth (`signInAnonymously()` with hashed local fallback), multilingual stop-word blocking, cross-field drift quarantine, 90-day half-life weight decay, and 24-hour vote capping.
- **Dual-Engine Branded PDF Export:**
  - **Download PDF (`POST /api/export/pdf`):** Server-generated white-and-cobalt executive A4 PDF via `pdfkit`. Normalizes non-WinAnsi symbols like `₹` → `INR` (signaling `X-Veronica-Normalized-Symbols`) and detects complex scripts (Devanagari, Arabic, CJK, etc.) to return `requiresPrintView: true` instead of emitting broken glyph boxes.
  - **Print / Multilingual PDF (`@media print`):** High-contrast white-paper print view styled with Noto Sans / Noto Sans Devanagari / Noto Sans Arabic / Noto Sans CJK SC so native `₹` and multilingual scripts render crisply.
- **Send to Tools Drawer:**
  - **Notion (`POST /api/integrations/notion`):** Targets `Notion-Version: 2026-12-01` with `markdown_version: "v2"`.
  - **Jira (`POST /api/integrations/jira`):** Creates issues or returns copyable/downloadable JSON + CSV with `[start:end]` offsets.
  - **Trello (`POST /api/integrations/trello`):** Turns blockers and deliverables into cards or returns JSON preview.
  - **Signed HTTPS Outbound Webhook (`POST /api/integrations/webhook`):** SSRF-guarded (HTTPS only, blocks localhost/private/cloud-metadata IPs and DNS resolutions) with HMAC-SHA256 `X-Veronica-Signature` when `WEBHOOK_SIGNING_SECRET` is configured.
  - **Manual WhatsApp Share:** Client-side `https://wa.me/?text=...` link containing strictly PII-redacted summary, open questions, and sign-off link.
  - **WhatsApp Business Webhook Sync & Webhook Tester:** Raw-body HMAC-SHA256 verification (`X-Hub-Signature-256`) with secret rotation (`WHATSAPP_APP_SECRET_PREVIOUS`), message ID deduplication, sender phone hashing, PII redaction, and workspace-scoped inbox delivery (`GET /api/webhooks/whatsapp/inbox` + manual **Check WhatsApp Inbox** pull) that saves drafts directly into **Saved Briefs** with an **Open Incoming Draft** prompt.
- **DPDP Privacy Controls:** Passive privacy footer notice, 1-click **Clear & Delete Brief** wipe, and per-brief DPDP delete inside Saved Briefs (deletes brief, versions, and associated PII vault entry).

---

## Architecture Summary

```text
+-------------------------------------------------------------------+
|                     Browser (React 19 + Vite 8)                   |
|  - Dark Blue Default UI (Tailwind CSS v4)                           |
|  - Deterministic PII Redactor & SHA-256 Sign-Off Hasher           |
|  - Offline Rule-Based Analyzer + Multilingual @media print View   |
|  - Routes: `/`, `/verify`, `/simulator`, `/tripwire`, `/briefs`,  |
|    `/ledger`, `/guide`, `/signoff/:token`                         |
+-------------------+---------------------------+-------------------+
                    |                           |
                    | HTTP /api/*               | Firebase Client SDK
                    v                           v
+-----------------------------------+   +---------------------------+
|      Express Server (server.ts)   |   |  Cloud Firestore + Auth   |
|  - /api/analyze-project           |   |  (Zero-login, strict      |
|  - /api/reanalyze-answers         |   |   firestore.rules,        |
|  - /api/tripwire/analyze          |   |   Anonymous Auth UID)     |
|  - /api/pii-vault/* (AES-256-GCM) |   |  - workspaces/{ws}/briefs |
|  - /api/send-to-builder           |   |  - .../versions (immut.)  |
|  - /api/helpline/escalate         |   |  - .../helplineTickets    |
|  - /api/token-ledger/*            |   |  - signoffs/{token}       |
|  - /api/export/pdf (pdfkit A4)    |   |  - token_ledger/{id}      |
|  - /api/integrations/*            |   |  - token_votes/{id}       |
|  - /api/webhooks/whatsapp (raw)   |   +---------------------------+
|  - SPA fallback -> index.html     |
+--------+-----------------+--------+
         |                 |
         v                 v
  Gemini API          Optional External APIs
  (gemini-3.5-        (Resend/SMTP, Notion, Jira, Trello,
   flash-lite)         Signed Webhook, Meta WhatsApp)
```

**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Express 4, Zod 4, `pdfkit`, `nodemailer`, `@google/genai`, Firebase JS SDK (Firestore + Anonymous Auth), Lucide Icons.

---

## Local Setup (Clone & Run)

1. **Clone the repository:**
   ```bash
   git clone <your-repo-url>
   cd veronica
   ```

2. **Install dependencies:**
   ```bash
   npm install
   ```

3. **Create your local environment file:**
   ```bash
   cp .env.example .env
   ```
   All variables in `.env.example` are optional placeholders. Never commit `.env` or real secrets.

4. **Run locally:**
   ```bash
   npm run dev        # Starts Express + Vite dev middleware on http://localhost:3000
   ```

5. **Build & lint:**
   ```bash
   npm run lint       # TypeScript type-check (tsc --noEmit)
   npm run build      # Production frontend bundle into dist/
   npm run start      # Serves production build with Express SPA fallback
   ```

### Offline / No-Key Fallback Behavior

Veronica works out of the box even with an empty `.env`:
- Without `GEMINI_API_KEY`: Uses deterministic local rule-based analysis for briefs and Scope-Creep Tripwire.
- Without Firebase credentials / when offline or over quota: Falls back to browser `localStorage` and shows an honest **Local Session Mode** badge.
- Without `PII_VAULT_KEY`: Uses an ephemeral in-memory CSPRNG AES-256-GCM key for the container lifecycle and labels it **Ephemeral Vault Mode**.
- Without `RESEND_API_KEY` / SMTP, `NOTION_API_KEY`, `JIRA_*`, `TRELLO_*`, or `WHATSAPP_*`: Displays **Preview / Offline Fallback** with copyable/downloadable payloads and never fakes `"Synced!"` or `"Sent!"`.

---

## Tools & AI Disclosure

- **Built with:** Google AI Studio, React 19, Vite 8, TypeScript, Tailwind CSS v4, Express 4.
- **AI Model:** Server-side `@google/genai` SDK calling **`gemini-3.5-flash-lite`** by default (overridable via `GEMINI_MODEL`). Client never sees API keys or makes direct LLM calls.
- **Database & Auth:** Firebase Cloud Firestore (client SDK with strict `firestore.rules`) and silent Firebase Anonymous Auth (`signInAnonymously()`). Zero Firebase Admin SDK IAM calls.
- **Key Libraries:** `zod` (request & LLM JSON validation), `pdfkit` (executive A4 PDF generation), `nodemailer` (optional SMTP delivery), `lucide-react` (icons), Node.js `crypto` (AES-256-GCM PII vault, HMAC-SHA256 webhooks, SHA-256 hashing).

---

## Architecture & Starter-Tier Disclosures

- **Node.js + Firestore vs PostgreSQL/Alembic:** Built on Express (`server.ts`) and Firebase Firestore (Starter Tier compatible) rather than a managed PostgreSQL/Alembic server so the app deploys cleanly with zero-login client persistence and no Admin SDK IAM requirements.
- **Zero-Login Capability Workspaces vs Full Workspace RBAC:** Workspaces are isolated via high-entropy random IDs (`ws_...`) stored in `localStorage` instead of user accounts/login walls so teams and reviewers can test every workflow immediately without creating accounts.
- **In-Memory WhatsApp Inbox:** Unacknowledged WhatsApp drafts live in a bounded, 24-hour TTL in-memory store scoped strictly by `workspaceId` (with sender phone numbers hashed and message bodies PII-redacted). Real Meta webhooks route to `WHATSAPP_DEFAULT_WORKSPACE_ID` when configured.

### Deferred Roadmap Items

- Bundled HarfBuzz/Noto TTF embedding directly inside `pdfkit` for native server-side Devanagari/Arabic/CJK PDF shaping (currently cleanly handled via the `@media print` multilingual view).
- Persistent database-backed WhatsApp webhook inbox and multi-workspace phone-number routing table.
- Full multi-user Workspace RBAC / OAuth login (intentionally deferred to keep the core workspace zero-login).
- Automated server-side scheduled token-ledger promotion jobs.

---

## Troubleshooting

- **Port 3000 already in use:** Set `PORT=3001` or stop the existing process before running `npm run dev`.
- **Devanagari / Arabic / CJK / `₹` in PDF:** Use **Print / Multilingual PDF** so Noto fonts render every native script and currency symbol cleanly without glyph boxes.
- **Hard refresh on `/signoff/:token` returns 404:** Always serve production builds via `npm run start` (`node server.ts`) so the Express SPA fallback serves `index.html`.
- **Webhook rejected with HTTP 400:** Outbound webhooks require public `https://` URLs; `http://`, `localhost`, private RFC1918 ranges, and cloud metadata IPs are intentionally blocked.
- **Meta WhatsApp webhook returns 503 or 401:** Set `WHATSAPP_VERIFY_TOKEN` and `WHATSAPP_APP_SECRET` in your server environment; requests without valid `X-Hub-Signature-256` against the raw body fail closed.

---

*Veronica — Clarify. Align. Build. | Team Six Spartans*
