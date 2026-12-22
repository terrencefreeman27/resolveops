// Standalone demo: the review API, reproduced in the browser over the captured seeded run (seed.json).
//
// The proposals, citations, account facts and trace events are the real server's output for the data in
// backend/app/seed/ (see scripts/capture-demo-seed.mjs). This file only reproduces what a visitor can do to
// them, with the same rules and messages as backend/app/review.py: edit, approve, reject and reprocess.
import { ApiError, type Api, type Passage, type ProposalContent, type RequestDetail, type RequestSummary, type TicketAction, type TimelineEvent } from "../api";
import seedJson from "./seed.json";

type SeedWorkspace = { requests: RequestDetail[]; documents: Record<string, string>; passages: Record<string, Omit<Passage, "document_content">> };
const seed = seedJson as unknown as { captured_at: string; meta: Awaited<ReturnType<Api["meta"]>>; workspaces: Record<string, SeedWorkspace> };

const STORE = `ro_demo:${seed.captured_at}`;
const VISITOR = "visitor:browser";
const RESOLUTION = { resolve: "resolved", clarify: "awaiting_customer", escalate: "escalated" };

/** Requests this browser has acted on, plus the ticket number sequence (the server's starts at 1001). */
type Store = { nextTicket: number; requests: Record<string, RequestDetail> };
const emptyStore = (): Store => ({ nextTicket: 1001, requests: {} });
let memory: Store | null = null;
let openedAt = 0;

function store(): Store {
  if (!memory) {
    try { memory = JSON.parse(localStorage.getItem(STORE) ?? "null") as Store | null; } catch { /* storage blocked: memory only */ }
    memory ??= emptyStore();
  }
  return memory;
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(memory)); } catch { /* storage blocked: memory only */ }
}

const nowIso = () => new Date().toISOString();

/** A seeded request as it looked right after processing, with its timestamps moved to when the demo was opened. */
function pristine(d: RequestDetail): RequestDetail {
  openedAt ||= Date.now();
  const shift = openedAt - Date.parse(seed.captured_at);
  return JSON.parse(JSON.stringify(d), (key, v) =>
    key.endsWith("_at") && typeof v === "string" ? new Date(Date.parse(v) + shift).toISOString() : v) as RequestDetail;
}

function workspace(slug: string): SeedWorkspace {
  const w = seed.workspaces[slug];
  if (!w) throw new ApiError(404, "Workspace not found.");
  return w;
}
function find(slug: string, id: string): RequestDetail {
  const saved = store().requests[id];
  if (saved) return structuredClone(saved);
  const d = workspace(slug).requests.find((r) => r.id === id);
  if (!d) throw new ApiError(404, "Request not found.");
  return pristine(d);
}
function commit(d: RequestDetail): RequestDetail {
  const reviewing = d.state === "awaiting_review";
  d.updated_at = nowIso();
  d.next_action = d.proposal!.version.content.next_action;
  d.allowed_actions = { run: d.state === "rejected", edit: reviewing, approve: reviewing, reject: reviewing, retry: false, escalate_internal: false };
  store().requests[d.id] = d;
  save();
  return structuredClone(d);
}

function log(d: RequestDetail, event: string, summary: Record<string, unknown>, extra: Partial<TimelineEvent> = {}) {
  const id = Math.max(0, ...d.timeline.map((e) => e.id)) + 1;
  d.timeline.push({ id, event, actor: VISITOR, tool_name: null, summary, duration_ms: null, error: null, created_at: nowIso(), ...extra });
}
function transition(d: RequestDetail, to: string, reason: string | null = null) {
  log(d, "state.changed", { from: d.state, to, reason });
  d.state = to;
  d.state_reason = reason;
}

async function sha256(text: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** Same bytes as Python's json.dumps(value, sort_keys=True), so hashes match the server's. */
function pyJson(v: unknown): string {
  if (v && typeof v === "object") {
    return `{${Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${pyJson(k)}: ${pyJson(x)}`).join(", ")}}`;
  }
  return JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);
}
const NO_TICKET: TicketAction = { type: "none", subject: null, body: null, priority: null, group: null, status: null, ticket_id: null };
export const actionHash = (c: Pick<ProposalContent, "next_action" | "draft_reply" | "ticket_action">) =>
  sha256(pyJson({ next_action: c.next_action, draft_reply: c.draft_reply, ticket_action: { ...NO_TICKET, ...c.ticket_action } }));

type Edit = { base_version: number; draft_reply?: string; next_action?: ProposalContent["next_action"]; ticket_action?: TicketAction; note?: string };

const review = {
  async edit(slug: string, id: string, body: object) {
    const b = body as Edit;
    const d = find(slug, id);
    const p = d.proposal!;
    if (d.state !== "awaiting_review") throw new ApiError(409, `Proposals can only be edited while awaiting review or after a failed execution (state: ${d.state}).`);
    if (b.base_version !== p.current_version) throw new ApiError(409, `Edit is based on v${b.base_version} but the current version is v${p.current_version}. Reload and try again.`);
    const content = structuredClone(p.version.content);
    const changed = (["draft_reply", "next_action", "ticket_action"] as const).filter((k) => b[k] !== undefined && pyJson(b[k]) !== pyJson(content[k]));
    if (!changed.length) throw new ApiError(422, "No changes to save.");
    if (b.draft_reply === "") throw new ApiError(422, "The reply can't be empty.");
    Object.assign(content, Object.fromEntries(changed.map((k) => [k, b[k]])));
    const evidence = content.evidence_check;
    if (changed.includes("next_action") && content.next_action === "resolve" && evidence && evidence.status !== "sufficient") {
      throw new ApiError(422, `Evidence for this request is ${evidence.status}; it cannot be resolved with a confident answer. Fix the documentation, then reprocess.`);
    }
    const ta = content.ticket_action;
    if (ta.type === "create_ticket" && !(ta.subject && ta.body && ta.priority && ta.group && ta.status)) {
      throw new ApiError(422, "Ticket action is invalid: a new ticket needs a subject, body, priority, group and status.");
    }
    const version = p.current_version + 1;
    const next = { id: crypto.randomUUID(), version, author: VISITOR, edit_note: b.note ?? null, created_at: nowIso() };
    p.versions.push(next);
    p.version = { ...next, content, action_hash: await actionHash(content) };
    p.current_version = version;
    p.planned_adapter = ta.type === "none" ? null : "internal";
    const active = d.approvals.filter((a) => a.status === "active");
    for (const a of active) Object.assign(a, { status: "invalidated", invalidated_reason: `Proposal edited to v${version}` });
    transition(d, "awaiting_review", `Edited to v${version}; needs approval`);
    log(d, "proposal.edited", { version, changed, approvals_invalidated: active.length, note: b.note ?? null });
    return commit(d);
  },

  async approve(slug: string, id: string, versionId: string, hash: string) {
    const d = find(slug, id);
    const p = d.proposal!;
    if (d.state !== "awaiting_review") {
      if (d.state === "completed") { log(d, "approval.duplicate_ignored", { version: p.current_version, tickets: d.tickets.length }); commit(d); }
      throw new ApiError(409, `Request is not awaiting review (state: ${d.state}); nothing was executed.`);
    }
    if (versionId !== p.version.id) throw new ApiError(409, `Approval is for an outdated proposal version; current is v${p.current_version}.`);
    if (hash !== p.version.action_hash) throw new ApiError(409, "Action hash does not match the current proposal version.");
    const key = await sha256(`${versionId}:${hash}`);
    const at = nowIso();
    const c = p.version.content;
    const ta = c.ticket_action;
    d.approvals.push({ id: crypto.randomUUID(), decision: "approved", actor: VISITOR, status: "active", reason: null, invalidated_reason: null, version_id: versionId, created_at: at });
    transition(d, "approved", `v${p.current_version} approved`);
    log(d, "approval.granted", { version: p.current_version, action_hash: hash.slice(0, 12) });
    transition(d, "executing");
    let number: string | null = null;
    if (ta.type !== "none") {
      // A note goes on a private copy of the customer's open ticket, which keeps its number; new tickets take the next one.
      const existing = c.account_facts.find((f) => f.label === "Existing tickets")?.value.match(/open: (\S+) (.+)$/);
      const prefix = slug === "lumen" ? "LL" : "NS";
      number = ta.type === "add_note" && existing ? existing[1] : `${prefix}-${store().nextTicket++}`;
      d.tickets.push({
        id: crypto.randomUUID(), number, subject: ta.subject ?? existing?.[2] ?? c.summary, body: ta.body ?? "", category: c.category,
        priority: ta.priority ?? "normal", status: ta.status ?? "open", group: ta.group ?? "Support Tier 1", source: "execution", adapter: "internal",
        sandbox: true, external_number: null, external_url: null, notes: ta.type === "add_note" ? [{ body: ta.body ?? "", at }] : [], created_at: at, request_id: d.id,
      });
    }
    const result = number ? `Ticket ${number} ${ta.type === "create_ticket" ? "created" : "updated"}` : "No ticket change; reply draft approved (drafts are not sent in v1)";
    log(d, "execution.attempt", { attempt: 1, action: ta.type, ticket: number, created: number ? true : null }, { tool_name: "adapter.internal" });
    d.executions.push({ id: crypto.randomUUID(), status: "succeeded", attempts: 1, last_error: null, adapter: "internal", action_type: ta.type,
      idempotency_key: key.slice(0, 12), ticket_id: d.tickets.at(-1)?.id ?? null, created_at: at, finished_at: nowIso(), external_number: null, external_url: null });
    d.resolution = RESOLUTION[c.next_action];
    p.status = "closed";
    transition(d, "completed", result);
    log(d, "execution.succeeded", { result, resolution: d.resolution });
    return commit(d);
  },

  async reject(slug: string, id: string, versionId: string, reason: string) {
    const d = find(slug, id);
    const p = d.proposal!;
    if (d.state !== "awaiting_review") throw new ApiError(409, `Only proposals awaiting review can be rejected (state: ${d.state}).`);
    if (versionId !== p.version.id) throw new ApiError(409, "Rejection refers to an outdated proposal version.");
    d.approvals.push({ id: crypto.randomUUID(), decision: "rejected", actor: VISITOR, status: "active", reason, invalidated_reason: null, version_id: versionId, created_at: nowIso() });
    p.status = "closed";
    transition(d, "rejected", reason);
    log(d, "approval.rejected", { version: p.current_version, reason });
    return commit(d);
  },

  /** Reprocess a rejected request: the seeded run again, as a fresh proposal, keeping the history. */
  async run(slug: string, id: string) {
    const d = find(slug, id);
    if (d.state !== "rejected") throw new ApiError(409, `This request can't be processed again (state: ${d.state}).`);
    const fresh = pristine(workspace(slug).requests.find((r) => r.id === id)!);
    transition(d, "received", "Reprocess requested");
    for (const e of fresh.timeline) log(d, e.event, e.summary, { actor: e.actor, tool_name: e.tool_name, duration_ms: e.duration_ms, error: e.error });
    const versionId = crypto.randomUUID();
    Object.assign(fresh.proposal!, { id: crypto.randomUUID() });
    for (const v of [fresh.proposal!.version, fresh.proposal!.versions[0]]) Object.assign(v, { id: versionId, created_at: nowIso() });
    return commit({ ...fresh, received_at: d.received_at, approvals: d.approvals, timeline: d.timeline, ai_runs: [...d.ai_runs, ...fresh.ai_runs] });
  },
};

const supported: Partial<Api> = {
  meta: async () => seed.meta,
  startDemo: async () => ({ demo_session: "browser" }),
  resetDemo: async () => { memory = emptyStore(); openedAt = 0; save(); return { deleted: {} }; },
  requests: async (slug, q) => ({
    requests: workspace(slug).requests.map((r): RequestSummary => find(slug, r.id))
      .filter((r) => (!q.state || r.state === q.state) && (!q.category || r.category === q.category)),
  }),
  request: async (slug, id) => find(slug, id),
  passage: async (slug, chunkId) => {
    const w = workspace(slug);
    const p = w.passages[chunkId];
    if (!p) throw new ApiError(404, "Passage not found.");
    return { ...p, document_content: w.documents[p.doc_slug] };
  },
  ...review,
};

/** Everything else (sign-in, setup, dashboard, new requests) needs the server. */
export const demoApi: Api = new Proxy(supported, {
  get: (target, name) => target[name as keyof Api] ?? (async () => { throw new ApiError(501, "Available when running locally."); }),
}) as Api;
