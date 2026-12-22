// Unit-level checks for the shared status mapping and approval copy in src/labels.ts.
// Usage: node e2e/labels-check.mjs   (Node ≥ 22.18 / 23.6 runs the .ts module natively by stripping types)
import { accountPills, approvalCopy, completedTitle, plainReason, requestStatus } from "../src/labels.ts";

const results = [];
const check = (name, ok, detail = "") => { results.push(ok); console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`); };

// Approval copy per ticket action type and adapter.
const none = approvalCopy({ type: "none" }, null);
check("none: approve draft, no ticket", none.approveLabel === "Approve draft" && none.consequence.includes("No ticket is created"));
const create = approvalCopy({ type: "create_ticket", group: "Support Tier 1" }, "internal");
check("create_ticket (internal): names the ticket and its group",
  create.approveLabel === "Approve & create ticket" && create.consequence.includes("one ticket for Support Tier 1") && !/GitHub/.test(create.consequence));
const gh = approvalCopy({ type: "create_ticket", group: "Engineering" }, "github");
check("create_ticket (github): names the GitHub issue", gh.approveLabel === "Approve & open GitHub issue" && gh.consequence.includes("GitHub repository"));
const note = approvalCopy({ type: "add_note", ticket_id: "3f0e-uuid" }, "internal");
check("add_note: describes the note, no raw id", note.approveLabel === "Approve & add note" && note.consequence.includes("adds one note") && !note.consequence.includes("3f0e"));
check("every copy says the reply is for the team to send", [none, create, gh, note].every((c) => c.consequence.includes("for your team to send")));

// Plain-language account facts and policy reasons.
const pills = (facts, category, ws) => accountPills(facts, category, ws).map((p) => p.text).join(" | ");
check("account pills reword the server's facts", pills([
  { label: "Plan", value: "Pro · active · monthly" }, { label: "Plan change", value: "Starter → Pro, 1 day(s) ago" },
  { label: "Users without Reporting permission", value: "7: Ben Liu, Elena Ruiz" }, { label: "Plan features", value: "dashboards, saml_sso" }], "access", "northstar")
  === "Pro plan | Upgraded from Starter yesterday | 7 Viewers");
check("invoice pills carry kind, amount and age", pills([{ label: "Invoice INV-1", value: "seat_addon · $205.33 · 4d ago · paid" }], "billing", "northstar") === "Seat add-on $205.33, 4 days ago");
check("policy keys are replaced by what they mean", plainReason("disagree — plan_change.downgrade_effective: x; see eu.example") === "disagree — when a downgrade takes effect: x; see eu.example");

// Completed titles come from what actually executed.
check("completed titles reflect the executed action",
  completedTitle("none", []) === "Reply draft approved"
  && completedTitle("create_ticket", [{ number: "NS-1001" }]) === "Ticket NS-1001 created"
  && completedTitle("create_ticket", [{ number: "GH-7", external_number: 7 }]) === "GitHub issue #7 opened"
  && completedTitle("add_note", [{ number: "NS-903" }]) === "Note added to ticket NS-903"
  && completedTitle("add_note", [], "Ticket NS-903 updated") === "Ticket NS-903 updated");

// Status mapping: actual state + next action only.
const st = (state, next_action = null, extra = {}) => requestStatus({ state, is_template: false, next_action, ...extra });
check("template → Not processed (ready)", requestStatus({ state: "received", is_template: true }).label === "Not processed"
  && requestStatus({ state: "received", is_template: true }).key === "ready");
check("received → Ready to process", st("received").label === "Ready to process");
check("in-flight states → Processing", ["classified", "context_resolved", "retrieved", "approved", "executing"].every((s) => st(s).key === "processing"));
check("awaiting review → Needs review", ["resolve", "clarify", "escalate"].every((a) => st("awaiting_review", a).label === "Needs review"));
check("completed → Approved, or Escalated when it escalates", st("completed", "resolve").label === "Approved" && st("completed", "clarify").label === "Approved"
  && st("completed", "escalate").label === "Escalated" && st("completed", null, { resolution: "escalated" }).label === "Escalated");
check("rejected / failed / error / stale / unsupported map 1:1",
  st("rejected").key === "rejected" && st("failed").key === "failed" && st("error").key === "error"
  && st("stale").key === "stale" && st("unsupported").key === "unsupported");

const failed = results.filter((r) => !r).length;
console.log(`\n${results.length - failed}/${results.length} label checks passed`);
process.exit(failed ? 1 : 0);
