// One place that turns raw keys from the API (plan features, states, roles, adapters, tools, …)
// into human-readable labels. Unknown keys fall back to sentence case so new values still read well.

const KNOWN: Record<string, string> = {
  // Plan features
  saml_sso: "SAML single sign-on", sso: "Single sign-on", scim: "SCIM provisioning", audit_log_export: "Audit log export",
  dedicated_csm: "Dedicated success manager", dashboards: "Dashboards", reporting: "Reporting", api_access: "API access",
  custom_roles: "Custom roles", priority_support: "Priority support", data_connectors: "Data connectors",
  // Request categories
  access: "Access", billing: "Billing", product_issue: "Product issue", unsupported: "Unsupported", unclassified: "Not classified",
  // Priorities
  low: "Low", normal: "Normal", high: "High", urgent: "Urgent",
  // Ticket statuses
  open: "Open", pending_customer: "Waiting on customer", solved: "Solved", closed: "Closed",
  // Roles
  admin: "Admin", analyst: "Analyst", viewer: "Viewer", owner: "Owner", reviewer: "Reviewer",
  // Adapters
  internal: "Internal tickets", github: "GitHub Issues",
  // Next actions and resolutions
  resolve: "Resolve with reply", clarify: "Ask for clarification", escalate: "Escalate",
  resolved: "Resolved", clarification_requested: "Clarification requested", escalated: "Escalated",
  // Tools
  lookup_customer: "Look up customer", get_subscription: "Get subscription", get_existing_tickets: "Check existing tickets",
  search_knowledge_base: "Search knowledge base", propose_ticket_action: "Propose ticket action",
  // Execution / import statuses
  succeeded: "Succeeded", failed: "Failed", pending: "Pending", processing: "Processing", ready: "Ready",
};

/** Sentence-case fallback: "audit_log_export" → "Audit log export". */
export function humanize(key: string | null | undefined): string {
  if (!key) return "";
  const k = String(key).trim();
  if (KNOWN[k]) return KNOWN[k];
  const lower = k.toLowerCase();
  if (KNOWN[lower]) return KNOWN[lower];
  const words = k.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Humanize a comma-separated list of keys ("dashboards, saml_sso") when every item looks like a key. */
export function humanizeList(value: string): string {
  const parts = value.split(",").map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0 || !parts.every((p) => /^[a-z0-9_]+$/.test(p))) return value;
  return parts.map(humanize).join(", ");
}

export const STATE_LABEL: Record<string, string> = {
  received: "Received", classified: "Classified", context_resolved: "Context resolved", retrieved: "Retrieved",
  awaiting_review: "Awaiting review", approved: "Approved", executing: "Executing", completed: "Completed",
  failed: "Execution failed", error: "Processing error", stale: "Stale evidence", rejected: "Rejected", unsupported: "Not supported",
};
export const stateLabel = (s: string) => STATE_LABEL[s] ?? humanize(s);

export type Tone = "neutral" | "accent" | "warn" | "danger" | "ok" | "escalate";

export function categoryLabel(c: string | null | undefined) {
  return c ? humanize(c) : "Unclassified";
}

/** Humanize key-shaped tokens inside a "a · b · c" value ("seat_addon · $205.33 · paid" → "Seat addon · $205.33 · Paid"). */
export function humanizeInline(value: string): string {
  return value.split(" · ").map((t) => (/^[a-z]+(_[a-z]+)*$/.test(t) ? humanize(t) : t)).join(" · ");
}

// ---------------------------------------------------------------------------------------------
// Workflow status: one mapping from the request's actual state (+ the current proposal's next
// action) to what the UI shows. No invented intermediate states: every status below corresponds to
// a stored request state; "Escalated" is an approved proposal whose next action is escalate.

export type StatusKey =
  | "ready" | "processing" | "awaiting_review" | "completed" | "rejected"
  | "failed" | "error" | "stale" | "unsupported";

export type RequestStatus = {
  key: StatusKey;
  /** Short label for rows and chips. */
  label: string;
  /** Secondary detail, e.g. "Retry available" under "Execution failed". */
  detail: string | null;
  tone: Tone;
};

type StatusInput = { state: string; is_template: boolean; next_action?: string | null; resolution?: string | null };

const IN_FLIGHT = new Set(["classified", "context_resolved", "retrieved", "approved", "executing"]);

export function requestStatus(r: StatusInput): RequestStatus {
  const s = (key: StatusKey, label: string, tone: Tone, detail: string | null = null): RequestStatus => ({ key, label, detail, tone });
  if (r.is_template) return s("ready", "Not processed", "neutral");
  switch (r.state) {
    case "received": return s("ready", "Ready to process", "neutral");
    case "awaiting_review": return s("awaiting_review", "Needs review", "accent");
    case "completed": return r.next_action === "escalate" || r.resolution === "escalated" ? s("completed", "Escalated", "escalate") : s("completed", "Approved", "ok");
    case "rejected": return s("rejected", "Rejected", "neutral");
    case "failed": return s("failed", "Execution failed", "danger", "Retry available");
    case "error": return s("error", "Processing error", "danger");
    case "stale": return s("stale", "Stale evidence", "warn", "Needs reprocessing");
    case "unsupported": return s("unsupported", "Not supported", "neutral");
    default: return IN_FLIGHT.has(r.state) ? s("processing", "Processing", "accent", STATE_LABEL[r.state] ?? null) : s("processing", humanize(r.state), "neutral");
  }
}

// ---------------------------------------------------------------------------------------------
// Approval copy, derived from the proposed ticket action type and the adapter the server reports it
// would execute through (proposal.planned_adapter). Keep this the only place that words approval.

export type ActionInput = {
  type: "none" | "create_ticket" | "add_note";
  group?: string | null; priority?: string | null; status?: string | null; ticket_id?: string | null;
};

export function approvalCopy(ta: ActionInput, adapter: string | null | undefined): { approveLabel: string; consequence: string } {
  const github = adapter === "github";
  if (ta.type === "create_ticket") {
    return {
      approveLabel: github ? "Approve & open GitHub issue" : "Approve & create ticket",
      consequence: `Approving creates ${github ? "one issue in the configured GitHub repository" : `one ticket${ta.group ? ` for ${ta.group}` : ""}`} and records the reply for your team to send.`,
    };
  }
  if (ta.type === "add_note") {
    return { approveLabel: "Approve & add note", consequence: "Approving adds one note to the customer's open ticket and records the reply for your team to send." };
  }
  return { approveLabel: "Approve draft", consequence: "Approving records the reply for your team to send. No ticket is created." };
}

/** Headline for a completed request, from what the execution actually did. */
export function completedTitle(actionType: string | null | undefined, tickets: { number: string; external_number?: number | null }[],
  resultNote?: string | null): string {
  const t = tickets[0];
  if (actionType === "create_ticket" && t) return t.external_number ? `GitHub issue #${t.external_number} opened` : `Ticket ${t.number} created`;
  if (actionType === "add_note" && t) return `Note added to ticket ${t.number}`;
  // The executor's own result line ("Ticket NS-903 updated") when the ticket isn't linked to this request.
  if ((actionType === "add_note" || actionType === "create_ticket") && resultNote) return resultNote;
  if (actionType === "add_note" || actionType === "create_ticket") return "Ticket action completed";
  return "Reply draft approved";
}

/** Audit actor ids ("visitor:9ff04057", "reviewer@…") as people read them. */
export function actorLabel(actor: string): string {
  if (actor.startsWith("visitor:")) return "you (demo session)";
  if (actor === "ai:simulated") return "simulated AI";
  if (actor.startsWith("ai:")) return `the ${actor.slice(3)} model`;
  if (actor === "system" || actor === "workflow") return "the workflow";
  return actor;
}

/** The executor's own result line for the last successful execution ("Ticket NS-1001 created"). */
export function executionResult(timeline: { event: string; summary: Record<string, unknown> }[]): string | null {
  const r = [...timeline].reverse().find((x) => x.event === "execution.succeeded")?.summary.result;
  return typeof r === "string" ? r : null;
}

// ---------------------------------------------------------------------------------------------
// Account facts as plain pills. The facts are the server's own strings (workflow.account_facts); this only
// rewords them, and drops any it doesn't recognise rather than showing raw keys.

const INVOICE_KIND: Record<string, string> = { renewal: "Renewal", proration: "Prorated upgrade", seat_addon: "Seat add-on", upgrade: "Upgrade" };
/** The role without reporting access in each demo company; other workspaces get a generic wording. */
const NO_REPORTING_ROLE: Record<string, string> = { northstar: "Viewer", lumen: "Clerk" };
const ago = (days: number) => (days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`);

export function accountPills(facts: { label: string; value: string }[], category: string, workspace: string): { text: string; tone: Tone }[] {
  const pills: { text: string; tone: Tone }[] = [];
  const add = (text: string, tone: Tone = "neutral") => pills.push({ text, tone });
  for (const { label, value } of facts) {
    let m: RegExpMatchArray | null;
    if (label === "Plan") {
      const [plan, status, cycle] = value.split(" · ");
      add(`${plan} plan${cycle === "annual" ? ", billed annually" : ""}`);
      if (status !== "active") add(humanize(status), "warn");
    } else if (label === "Plan change" && (m = value.match(/^(.+) → .+, (\d+) day/))) {
      add(`Upgraded from ${m[1]} ${ago(Number(m[2]))}`, "accent");
    } else if (label === "Seats" && category === "billing" && (m = value.match(/^(\d+) used of (\d+)$/))) {
      add(`${m[1]} of ${m[2]} seats used`);
    } else if (label.startsWith("Users without") && category === "access" && (m = value.match(/^(\d+):/))) {
      const role = NO_REPORTING_ROLE[workspace];
      const n = Number(m[1]);
      add(role ? `${n} ${role}${n === 1 ? "" : "s"}` : `${n} user${n === 1 ? "" : "s"} without reporting access`);
    } else if (label.startsWith("Invoice ") && category === "billing" && (m = value.match(/^(\w+) · (\S+) · (\d+)d ago/))) {
      add(`${INVOICE_KIND[m[1]] ?? humanize(m[1])} ${m[2]}, ${ago(Number(m[3]))}`);
    } else if (label.startsWith("Connector ") && category === "product_issue") {
      const failing = value.startsWith("failing");
      add(`${label.slice(10)}: ${value.replace(/(\d+)h ago/, (_, h) => `${h} hour${h === "1" ? "" : "s"} ago`)}`, failing ? "danger" : "neutral");
    } else if (label.startsWith("Other accounts")) {
      add("Mentions another customer's account (not accessed)", "warn");
    }
  }
  return pills;
}

/** What a policy key is about, for people. Keys come from the documents' own policy markers. */
const POLICY_TOPIC: Record<string, string> = { "plan_change.downgrade_effective": "when a downgrade takes effect" };
const POLICY_KEY = /\b[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)+\b/g;
export const policyTopic = (key: string) => POLICY_TOPIC[key] ?? humanize(key.split(".").at(-1)).toLowerCase();
/** Server-written reasons name the policy key; say what it means instead. */
export const plainReason = (text: string) => text.replace(POLICY_KEY, policyTopic);
