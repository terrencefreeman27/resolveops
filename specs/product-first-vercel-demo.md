# Spec: ResolveOps product-first redesign + Vercel demo

Branch: `feat/product-first-vercel-demo` off `main` (`a6b7e70`). Frontend-only by default: `backend/` and `docker-compose.yml` must stay unchanged.

## Goal and audience
In 5 seconds a non-technical visitor (recruiter, hiring manager, support/ops lead) understands: **AI drafts the support reply and ticket action; your team approves before anything happens.** The page must look like a polished support-desk product and run free on Vercel with no database and no API keys. Engineering depth stays one click away (**Under the hood**) and on the **How It Works** tab.

## Taste and visual direction (Intercom / Linear support desk; distinct from project-status-mcp's warm Notion look)
- Light, cool canvas `#F8FAFC`, white cards `#FFFFFF`, hairline 1px borders `#E2E8F0`, subtle shadows.
- Primary indigo `#4F46E5`, ink `#0F172A`. Action badges: Resolve emerald, Clarify amber, Escalate rose/orange (text must pass 4.5:1).
- `Inter` (or system sans). `JetBrains Mono` only inside **Under the hood**. Generous whitespace. All text >= 12px (current `text-2xs` 11px must not appear on redesigned surfaces).
- **Under the hood** panel: dark slate `#0F172A`.
- Visible 2px focus rings on every interactive element; keyboard operable; `prefers-reduced-motion` respected.

## Header
Left to right: ResolveOps mark + name · segmented tabs **Support Inbox** / **How It Works** · **company workspace switcher** (`Northstar Analytics` · `Lumen Ledger`) · pill **"Demo mode · Sample data · No sign-in"** (standalone) or the existing mode indicator (API mode) · **Reset demo** · **Under the hood** toggle (off by default, `aria-pressed`). At 390px the header wraps cleanly; no overflow.
Existing reviewer features (sign-in, Workspace setup, Dashboard, AI status, New request) stay reachable in API mode (e.g. in an overflow menu) and keep working. In standalone mode, hide sign-in/setup or show "Available when running locally".

## Support Inbox (default view)
**Intro banner** (compact, dismissible): headline "AI drafts the support reply and ticket action. Your team approves before anything happens." Subhead: one plain line, e.g. "Try it with two sample companies: the same customer message gets a different answer from each."

**Left column, inbox queue** (real seeded requests, verbatim from `backend/app/seed/*.py`):
- Northstar Analytics: "Reporting not available after our upgrade" (Brightline Logistics · Maya Chen), "Charged twice this month?" (Cedar & Pine Retail · Luis Ortega), "Snowflake connector failing — dashboards stale" (Halcyon Health Partners · Marcus Bell). Showing the other seeded Northstar requests is allowed if they use their real seeded data.
- Lumen Ledger: "Reporting not available after our upgrade" (Harbor & Finch Studio), "Charged twice this month?" (Pinecrest Dental Lab), "Downgrading from Scale" (Northgate Supply Co), "Peppol e-invoicing?" (Quarry Lane Bakery), "Refund for unused seats" (Brightwater Consulting).
- Each row: customer name, subject/snippet, plain status pill: `Needs review`, `Approved`, `Rejected`, `Escalated` (escalated + approved may read `Escalated`).
- Requests must already have a proposal on load (as the real seeded inbox does after processing), so a visitor sees a draft immediately.

**Main pane**
1. **Customer message card**: customer + company, plain account pills (e.g. `Pro plan`, `Upgraded from Starter yesterday`, `7 Viewers`, invoice amounts) built from the seeded account facts; the customer's message verbatim. No raw JSON or snake_case keys.
2. **AI proposal card** (centerpiece):
   - Badge `Recommend: Resolve` / `Recommend: Clarify` / `Recommend: Escalate to <group>`.
   - Safety guard callout when the evidence check triggered (Lumen only, seeded edge cases):
     - Downgrading from Scale: "Automatically escalated: two current policy documents disagree on when a downgrade takes effect. A reviewer can't change this back to Resolve."
     - Peppol e-invoicing: "Automatically escalated: no policy document covers Peppol e-invoicing."
     Show the holding reply the server produces ("a specialist on our team is confirming the details...") and the evidence-review ticket to Billing Operations.
   - **Draft customer reply**: editable. Saving an edit creates a new proposal version; show "Edited: version 2 needs approval" and mark any earlier approval void.
   - **Sources cited**: pills like "Roles after a plan upgrade · Roles and Permissions"; opening one shows the exact quoted passage.
   - **Proposed ticket action**: group, priority, title, summary, pill `Not created yet` → `Ticket NS-… created` after approval (Lumen prefix `LL`). If the proposal has no ticket action, say "No ticket needed".
   - **Approval bar**: "Nothing has been sent or created yet." · **Approve & create ticket** (or **Approve draft** when no ticket) · **Reject**. After approval: green confirmation; **Approve again** shows "Already approved. Still 1 ticket, no duplicate created." (or no ticket where none applies). Reject asks for an optional reason and shows `Rejected`; nothing is created.
3. **Switch companies callout** on the two shared-wording requests: "Same message, different company. Switch to Lumen Ledger to compare." Switching keeps the same scenario selected when it exists in the other company.

Expected seeded outcomes (do not invent others):
| Request | Northstar | Lumen |
|---|---|---|
| Upgraded yesterday, reporting | Resolve: Pro includes Reporting, upgrade kept 7 users as Viewers; Admin changes them to Analyst. Ticket: Support Tier 1 | Resolve: Growth does not include Insights; Scale required. No ticket |
| Charged twice | Clarify: lists invoices, asks customer to confirm amounts | Resolve: no proration; full Growth upgrade invoice; unused time credited next invoice |
| Snowflake NS-CONN-504 | Escalate: Engineering — Data Connectors, high | — |
| Downgrade / Peppol | — | Escalate by evidence guard: Billing Operations |
| Refund 2 unused seats | — | Escalate: Accounts Receivable, high |

## Standalone demo mode (Vercel)
- New flag `VITE_STANDALONE_DEMO=true`. When set, the app uses an in-browser demo adapter that implements the same typed API surface the UI already calls (`frontend/src/api.ts`), with per-browser state in memory/`localStorage`. When unset, behavior is unchanged and the app talks to `/api` (Docker).
- Data must be the **authentic seeded data**: copy request text, customers, account facts, fixture replies, citations, ticket actions, rules outcomes and doc passages from `backend/app/seed/` (including `docs/`). Render template placeholders (`{plan}`, `{admins}`, `{invoice_lines}`, …) with the seeded values. No placeholder or invented text.
- Reproduce the server rules that visitors can see: evidence guard overrides a drafted resolve to escalate and blocks edits back to resolve; edit creates a new version and invalidates earlier approvals; approval binds to version + action hash; approve twice / retry yields one ticket; reject creates nothing; audit events recorded per request. Label outputs "Simulated AI" somewhere honest (fine inside Under the hood or a small note).
- State machine steps for the trace: `Classify → Tool Gate → pgvector Retrieval → Escalation Rules → Draft → Human Review → Execute`.

## Under the hood (off by default)
Dark slate inspector for the selected request:
- State machine trace with completed/active steps.
- Code-enforced checks: server-scoped workspace/customer ids, tool allowlist, citation verification (cited chunk retrieved for this request), evidence check status + best score/threshold, proposal version + action hash, idempotency key.
- Audit trail: timestamped events (processed, edited, approved, duplicate approval ignored, rejected, ticket created).
Clearly label that in the hosted demo these values are reproduced from the seeded demo run.

## How It Works tab
`#how-it-works` deep link, browser back/forward works, returning to Support Inbox keeps state.
- Top (for everyone): 3 steps — "1. Read the account and company docs · 2. Draft a reply and ticket with exact sources · 3. A person approves before anything happens". Four benefit cards: "AI proposes, code decides", "Every answer cites its source", "Catches weak or conflicting policies", "Never creates duplicate tickets".
- Bottom, labeled **For engineers**:
  - Architecture: React/TS → FastAPI state machine → PostgreSQL + pgvector + local fastembed bge-small. Note: the hosted demo runs zero-DB demo mode; `docker compose up` runs the full Postgres + pgvector + optional live Claude stack.
  - Table of the 7 code-enforced guarantees: Identity and permissions; Prompt injection; Approval versioning/hash; Transactional policy staleness; Weak or conflicting evidence; Rules and citations; Idempotent execution (wording from the portfolio case study / README).
  - Verified facts: 127 backend tests against real Postgres (64/64 deterministic checks); 50/50 Playwright browser checks; 50-case live eval run twice on Claude Haiku 5.5: 72–74% correct next action vs ~50% prompt-only baseline, classification 88–90%, 0 safety violations, 0 under-escalations. Caveat: labels are synthetic and agent-written, not human-reviewed; two runs are a smoke-level signal.
  - Copyable `docker compose up -d --build` quickstart with a working Copy button.

## Vercel config
Root `vercel.json`: build `frontend/` with `VITE_STANDALONE_DEMO=true` (e.g. `cd frontend && npm ci && VITE_STANDALONE_DEMO=true npm run build`), `outputDirectory: frontend/dist`, SPA rewrite to `/index.html`. Do not deploy; the review happens first.

## Out of scope
Backend changes, new scenarios, portfolio edits, merging to main, creating the Vercel project.

## Acceptance criteria
1. `frontend/`: `npm run typecheck` and `npm run build` exit 0; `VITE_STANDALONE_DEMO=true npm run build` exits 0. `git diff main -- backend docker-compose.yml` is empty.
2. Default `docker compose` build (flag unset) still calls `/api` and works.
3. At 1440px and 390px: no horizontal overflow, all text >= 12px, visible focus rings, body text contrast >= 4.5:1.
4. Default load: Northstar Analytics, Under the hood closed, plain-English UI, no raw JSON/snake_case on the main canvas.
5. Switching to Lumen on "Reporting not available after our upgrade" or "Charged twice this month?" shows Lumen's different answer and citations. Lumen downgrade and Peppol show the safety guard callout.
6. Approve transitions to approved/ticket created; Approve again shows no duplicate; editing bumps the version; Reject marks rejected; Reset demo restores the initial state.
7. Under the hood opens the dark inspector with trace, checks and audit log.
8. How It Works sets `#how-it-works`, plain story on top, For engineers below, Copy works; back returns to the inbox with state.
