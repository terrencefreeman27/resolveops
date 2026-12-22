// Typed API client. Cookies carry the session; the custom header is the CSRF guard.
import { demoApi } from "./demo/adapter";

export type TicketAction = {
  type: "none" | "create_ticket" | "add_note";
  subject?: string | null;
  body?: string | null;
  priority?: "low" | "normal" | "high" | "urgent" | null;
  group?: string | null;
  status?: "open" | "pending_customer" | "solved" | null;
  ticket_id?: string | null;
};

export type Citation = {
  chunk_id: string; document_id: string; document_version_id: string; version: number;
  doc_slug: string; doc_title: string; section: string; claim: string; excerpt: string;
};

export type ProposalContent = {
  summary: string; category: string; priority: string; justification: string;
  next_action: "resolve" | "clarify" | "escalate";
  account_facts: { label: string; value: string; source: string }[];
  draft_reply: string; citations: Citation[]; ticket_action: TicketAction;
  missing_info: string[]; escalation_reason: string | null;
  rule_hits: { key: string; name: string; effect: string }[];
  risk_flags: string[]; provider_label: string; simulated: boolean;
  evidence_check?: EvidenceCheck | null;
};

export type EvidenceCheck = {
  status: "sufficient" | "insufficient" | "conflicting"; threshold: number; best_score: number | null;
  relevant_passages: number; effect: string | null;
  conflicts: { key: string; values: { value: string; doc_title: string; version: number; section: string; chunk_id: string }[] }[];
};

export type CitationVersion = { status: string; document_status: string; current_version: number | null };

export type Customer = { id: string; company_name: string; account_ref: string; is_synthetic: boolean };

export type RequestSummary = {
  id: string; subject: string; from_name: string; from_email: string; state: string;
  state_reason: string | null; category: string | null; priority: string | null; resolution: string | null;
  scenario_key: string | null; is_template: boolean; source_request_id: string | null;
  received_at: string; updated_at: string; customer: Customer | null;
  /** Short excerpt of the customer's message (whitespace collapsed). */
  preview: string;
  /** Next action of the current proposal version, if the request has been processed. */
  next_action: ProposalContent["next_action"] | null;
};

export type Ticket = {
  id: string; number: string; subject: string; body: string; category: string; priority: string;
  status: string; group: string; source: string; adapter: string; sandbox: boolean;
  external_number: number | null; external_url: string | null;
  notes: { body: string; at: string }[]; created_at: string; request_id: string | null;
};

export type TimelineEvent = {
  id: number; event: string; actor: string; tool_name: string | null;
  summary: Record<string, unknown>; duration_ms: number | null; error: string | null; created_at: string;
};

export type ProposalUsage = {
  provider?: "simulated" | "live"; label?: string; model?: string | null; latency_ms?: number;
  input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number;
  api_calls?: number; tool_steps?: number; retries?: number;
};

export type AiRun = {
  id: string; provider: "simulated" | "live"; model: string | null; status: string; latency_ms: number | null;
  input_tokens: number; output_tokens: number; tool_steps: number; api_calls: number; error: string | null; created_at: string;
};

export type RequestDetail = RequestSummary & {
  body: string;
  ai_runs: AiRun[];
  proposal: null | {
    id: string; provider: string; status: string; current_version: number; usage: ProposalUsage;
    /** Adapter the executor would use for the current version (null when there is no ticket action). */
    planned_adapter: "internal" | "github" | null;
    stale_reason: string | null; stale_at: string | null; citation_versions: Record<string, CitationVersion>;
    version: { id: string; version: number; content: ProposalContent; action_hash: string; author: string;
               edit_note: string | null; created_at: string };
    versions: { id: string; version: number; author: string; edit_note: string | null; created_at: string }[];
  };
  approvals: { id: string; decision: string; actor: string; status: string; reason: string | null;
               invalidated_reason: string | null; version_id: string; created_at: string }[];
  executions: { id: string; status: string; attempts: number; last_error: string | null; adapter: string;
                action_type: string; idempotency_key: string; ticket_id: string | null; created_at: string; finished_at: string | null;
                external_number: number | null; external_url: string | null }[];
  tickets: Ticket[];
  timeline: TimelineEvent[];
  allowed_actions: { run: boolean; edit: boolean; approve: boolean; reject: boolean; retry: boolean; escalate_internal: boolean };
};

export type Scenario = { key: string; label: string; description: string };
export type Meta = {
  mode: "demo" | "live"; effective_mode: "demo" | "live"; provider_label: string; live_model: string | null;
  live_configured: boolean; live_for_visitors: boolean; github_issues?: boolean;
  reviewer: { email: string; name: string } | null;
  workspaces: Workspace[];
};

export type Workspace = {
  slug: string; name: string; profile: Record<string, unknown>; demo_scenarios: Scenario[]; ticket_groups: string[];
  is_member: boolean; demo_enabled: boolean;
};

export type Passage = {
  chunk_id: string; doc_slug: string; doc_title: string; version: number; version_status: string;
  section: string; text: string; active: boolean; document_content: string;
  document_status: string; current_version: number | null;
};

export type DocVersion = {
  id: string; version: number; status: string; import_status: "pending" | "processing" | "ready" | "failed";
  import_error: string | null; format: string; filename: string | null; size_bytes: number | null;
  policy_facts: Record<string, string>; created_by: string | null; created_at: string | null; retired_at: string | null;
};
export type Doc = { id: string; slug: string; title: string; status: string; current_version_id: string | null; versions: DocVersion[] };
export type DocDetail = Doc & {
  version: DocVersion; content: string;
  sections: { chunk_id: string; ordinal: number; section: string; text: string; active: boolean; policy_facts: Record<string, string> }[];
};
export type DocLimits = { max_upload_bytes: number; max_documents: number; formats: string[]; note: string };
export type Rule = {
  id: string; key: string; name: string; description: string; enabled: boolean;
  condition: { categories?: string[]; keywords_any?: string[]; plans_any?: string[] };
  outcome: { next_action?: string; group?: string; priority?: string; note?: string };
};
export type RuleIn = {
  name: string; description?: string; categories: string[]; keywords_any: string[]; plans_any: string[];
  action: "escalate" | "note"; group?: string | null; priority: string; note?: string | null;
};
export type Adapter = { name: string; label: string; available: boolean; configured: boolean; detail: string; repo?: string | null };
export type CompanyIn = {
  name: string; slug?: string; tagline: string; industry: string; support_hours: string; support_signature: string; ticket_groups: string[];
};
export type WorkspaceSettings = {
  slug: string; name: string; profile: Record<string, string>; retrieval_min_score: number;
  settings: { ticket_adapter: string; ticket_groups: string[]; evidence_review_group: string; demo_enabled: boolean };
};
export type TestResult = {
  passages: { chunk_id: string; doc_title: string; version: number; section: string; score: number; relevant: boolean; excerpt: string }[];
  evidence_check: EvidenceCheck; rule_hits: { key: string; name: string; effect: string }[]; allowed_outcome: string; note: string;
};

type UsageTotals = { runs: number; errors: number; input_tokens: number; output_tokens: number; total_tokens: number };
export type AiStatus = {
  mode: "demo" | "live"; provider_label: string; model: string; effort: string; refusal_fallback: boolean;
  key_configured: boolean; live_for_visitors: boolean;
  github: { configured: boolean; enabled: boolean; token_configured: boolean; repo: string | null; reason: string };
  budget: { monthly_token_budget: number; tokens_used: number; tokens_remaining: number; monthly_usd_budget: number | null;
            cost_usd: number | null; pricing: null | { input_per_mtok_usd: number; output_per_mtok_usd: number; source: string };
            period_start: string };
  usage_this_month: { live: UsageTotals & { cost_usd: number | null }; simulated: UsageTotals };
  limits: Record<string, number>;
};

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: { "X-ResolveOps": "1", ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data.detail === "string" ? data.detail
      : res.status >= 500 ? `The server could not complete this request (${res.status}). Try again in a moment.`
      : `Request failed (${res.status})`;
    throw new ApiError(res.status, detail);
  }
  return data as T;
}

const w = (ws: string) => `/api/w/${ws}`;

export type RateStat = { correct: number; total: number; rate: number | null };
export type RunBlock = {
  runs: number; succeeded: number; errors: number; latency_ms_median: number | null; latency_ms_p95: number | null;
  note?: string; input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number;
  cost?: { usd: number | null; note?: string; assumptions?: Record<string, string | number | null> };
};
export type EvalSuite = {
  file: string; suite: string; mode: string; status: string; label: string | null; run_at: string;
  git_commit: string; dataset_version?: string | null; command?: string | null; baseline?: string | null;
  headline?: {
    coverage?: Record<string, number>; next_action?: RateStat; classification?: RateStat;
    recall_section_mean?: number | null; citations_valid?: string; citation_support_labels?: Record<string, number>;
    clarify_when_expected?: RateStat; escalate_when_expected?: RateStat; must_not_failures?: number;
    totals?: Record<string, number>; categories?: Record<string, string>;
  };
};
export type Dashboard = {
  scope: string;
  requests: { total: number; by_category: Record<string, number>; by_state: Record<string, number> };
  approval_outcomes: { approved_as_drafted: number; edited_then_approved: number; rejected: number;
    approvals_invalidated: number; proposals_made_stale: number };
  executions: { total: number; succeeded: number; failed: number; attempts_total: number;
    recent_failures: { adapter: string; attempts: number; error: string; at: string }[] };
  ai_runs: { simulated: RunBlock; live: RunBlock };
  evaluation: { available: boolean; note?: string; suites?: EvalSuite[] };
};

const httpApi = {
  meta: () => call<Meta>("GET", "/api/meta"),
  startDemo: () => call<{ demo_session: string }>("POST", "/api/demo/session"),
  resetDemo: () => call<{ deleted: Record<string, number> }>("POST", "/api/demo/reset"),
  login: (email: string, password: string) => call<{ email: string }>("POST", "/api/auth/login", { email, password }),
  logout: () => call("POST", "/api/auth/logout"),
  requests: (ws: string, q: { state?: string; category?: string }) => {
    const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][]);
    return call<{ requests: RequestSummary[] }>("GET", `${w(ws)}/requests?${p}`);
  },
  request: (ws: string, id: string) => call<RequestDetail>("GET", `${w(ws)}/requests/${id}`),
  runScenario: (ws: string, key: string) => call<RequestDetail>("POST", `${w(ws)}/scenarios/${key}/run`),
  run: (ws: string, id: string) => call<RequestDetail>("POST", `${w(ws)}/requests/${id}/run`),
  edit: (ws: string, id: string, body: object) => call<RequestDetail>("PUT", `${w(ws)}/requests/${id}/proposal`, body),
  approve: (ws: string, id: string, versionId: string, hash: string) =>
    call<RequestDetail>("POST", `${w(ws)}/requests/${id}/approve`, { proposal_version_id: versionId, action_hash: hash }),
  reject: (ws: string, id: string, versionId: string, reason: string) =>
    call<RequestDetail>("POST", `${w(ws)}/requests/${id}/reject`, { proposal_version_id: versionId, reason }),
  retry: (ws: string, id: string) => call<RequestDetail>("POST", `${w(ws)}/requests/${id}/retry`),
  escalateInternal: (ws: string, id: string) => call<RequestDetail>("POST", `${w(ws)}/requests/${id}/escalate-internal`),
  passage: (ws: string, chunkId: string) => call<Passage>("GET", `${w(ws)}/chunks/${chunkId}`),
  customers: (ws: string) =>
    call<{ customers: (Customer & { contact_name: string; plan: string })[] }>("GET", `${w(ws)}/customers`),
  customerSession: (ws: string, customerId: string) =>
    call<{ customer: Customer }>("POST", `${w(ws)}/customer-session`, { customer_id: customerId }),
  submit: (ws: string, subject: string, body: string) =>
    call<RequestDetail>("POST", `${w(ws)}/requests`, { subject, body }),
  aiStatus: (ws: string) => call<AiStatus>("GET", `${w(ws)}/ai/status`),
  dashboard: (ws: string) => call<Dashboard>("GET", `${w(ws)}/dashboard`),
  tickets: (ws: string) => call<{ tickets: Ticket[] }>("GET", `${w(ws)}/tickets`),
  // --- reviewer onboarding / administration ---
  createWorkspace: (body: CompanyIn) => call<WorkspaceSettings>("POST", "/api/workspaces", body),
  settings: (ws: string) => call<WorkspaceSettings>("GET", `${w(ws)}/admin/settings`),
  updateCompany: (ws: string, body: CompanyIn) => call<WorkspaceSettings>("PUT", `${w(ws)}/admin/company`, body),
  documents: (ws: string) => call<{ documents: Doc[]; limits: DocLimits }>("GET", `${w(ws)}/admin/documents`),
  document: (ws: string, id: string, version?: number) =>
    call<DocDetail>("GET", `${w(ws)}/admin/documents/${id}${version ? `?version=${version}` : ""}`),
  importDocument: (ws: string, filename: string, content: string) =>
    call<Doc>("POST", `${w(ws)}/admin/documents`, { filename, content }),
  replaceDocument: (ws: string, id: string, filename: string, content: string) =>
    call<Doc>("POST", `${w(ws)}/admin/documents/${id}/versions`, { filename, content }),
  deleteDocument: (ws: string, id: string) =>
    call<Doc & { proposals_marked_stale: number }>("DELETE", `${w(ws)}/admin/documents/${id}`),
  rules: (ws: string) => call<{ rules: Rule[]; ticket_groups: string[]; categories: string[] }>("GET", `${w(ws)}/admin/rules`),
  createRule: (ws: string, body: RuleIn) => call<Rule & { proposals_marked_stale: number }>("POST", `${w(ws)}/admin/rules`, body),
  updateRule: (ws: string, id: string, body: RuleIn & { enabled: boolean }) =>
    call<Rule & { proposals_marked_stale: number }>("PUT", `${w(ws)}/admin/rules/${id}`, body),
  deleteRule: (ws: string, id: string) => call<{ proposals_marked_stale: number }>("DELETE", `${w(ws)}/admin/rules/${id}`),
  adapters: (ws: string) => call<{ selected: string; adapters: Adapter[] }>("GET", `${w(ws)}/admin/adapters`),
  selectAdapter: (ws: string, adapter: string) => call<{ selected: string; adapters: Adapter[] }>("PUT", `${w(ws)}/admin/adapter`, { adapter }),
  testRequest: (ws: string, text: string, category: string, plan?: string) =>
    call<TestResult>("POST", `${w(ws)}/admin/test-request`, { text, category, plan: plan || null }),
};

export type Api = typeof httpApi;

/** Hosted demo build: no server and no database; an in-browser adapter serves the captured seeded run instead. */
export const STANDALONE = import.meta.env.VITE_STANDALONE_DEMO === "true";
export const api: Api = STANDALONE ? demoApi : httpApi;
