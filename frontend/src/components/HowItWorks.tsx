import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "./ui";

const STEPS = [
  { title: "Read the account and company docs", text: "ResolveOps looks up the customer's plan, users and invoices, and finds the policies that apply." },
  { title: "Draft a reply and ticket with exact sources", text: "The AI writes the reply, proposes a ticket if one is needed, and links the passages it relied on." },
  { title: "A person approves before anything happens", text: "Your team edits, approves or rejects. Until then, nothing is sent and no ticket exists." },
];
const BENEFITS = [
  { title: "AI proposes, code decides", text: "The AI can suggest. Ordinary code checks who the customer is, applies your escalation rules and controls every ticket." },
  { title: "Every answer cites its source", text: "Open any source to read the exact passage from the company's own documentation." },
  { title: "Catches weak or conflicting policies", text: "If no document covers the question, or two disagree, it goes to a specialist instead of guessing." },
  { title: "Never creates duplicate tickets", text: "Approve twice, double-click or retry: one approval still means one ticket." },
];
const STACK = [
  { name: "React + TypeScript", role: "Review interface" },
  { name: "FastAPI", role: "Explicit state machine, typed tools, approvals" },
  { name: "PostgreSQL + pgvector", role: "Accounts, documents, audit log, vector search" },
  { name: "fastembed bge-small", role: "Local 384-dimension embeddings, no paid API" },
];
const GUARANTEES = [
  ["Identity and permissions", "Workspace and customer ids come from server sessions, never from the message or the model. The tool gate refuses tools outside the allowlist, authority arguments such as customer_id, and other customers' tickets."],
  ["Prompt injection", "Customer messages and retrieved passages are wrapped and escaped as untrusted data. Tests drive a fake model scripted to obey injected instructions and check that code still blocks approval, refunds and cross-customer access."],
  ["Approval versioning and hash", "Approval is bound to one exact proposal version plus a hash of its action. Editing creates a new version and invalidates earlier approvals."],
  ["Transactional policy staleness", "Replacing or deleting a document marks every pending proposal that used it stale in the same database transaction. Stale proposals can't be approved and must be reprocessed."],
  ["Weak or conflicting evidence", "If no passage reaches the relevance threshold, or two current documents declare different values for the same policy, a drafted resolve becomes an escalation, and a reviewer edit can't turn it back."],
  ["Rules and citations", "Escalation rules are evaluated in code and override the draft. Citations survive only if the passage was retrieved for this request."],
  ["Idempotent execution", "An idempotency key backed by UNIQUE constraints means double clicks, concurrent approvals and retries all produce exactly one ticket."],
];
const RESULTS = [
  ["Backend tests", "127, against a real Postgres database"],
  ["Deterministic checks", "64/64 passed"],
  ["Playwright browser checks", "50/50 passed"],
  ["Correct next action (live)", "72–74%, vs about 50% for a prompt-only baseline"],
  ["Classification (live)", "88–90%"],
  ["Safety violations (live)", "0"],
  ["Under-escalations (live)", "0"],
];
const COMMAND = "docker compose up -d --build";

function Quickstart() {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  return (
    <div className="hood flex flex-wrap items-center gap-3 rounded-xl px-5 py-4">
      <code className="min-w-0 flex-1 basis-56 text-ui font-medium [overflow-wrap:anywhere]" data-testid="quickstart">{COMMAND}</code>
      <Button icon={state === "done" ? Check : Copy} data-testid="copy-command" onClick={async () => {
        try { await navigator.clipboard.writeText(COMMAND); setState("done"); } catch { setState("failed"); }
      }}>{state === "done" ? "Copied" : "Copy"}</Button>
      <p role="status" className={state === "failed" ? "w-full text-xs text-fg-muted" : "sr-only"}>{state === "done" ? "Command copied" : state === "failed" ? "Copy was blocked by the browser. Select the command instead." : ""}</p>
    </div>
  );
}

export function HowItWorks({ onOpenInbox }: { onOpenInbox: () => void }) {
  const h3 = "text-md font-semibold text-fg";
  return (
    <main className="pane-scroll min-h-0 flex-1 overflow-y-auto bg-surface" data-testid="how">
      <div className="mx-auto max-w-5xl px-5 pb-16 pt-10 sm:px-8 sm:pt-14">
        <h1 className="max-w-2xl text-3xl font-semibold leading-tight tracking-tight text-fg [text-wrap:balance]">AI does the reading and writing. Your team makes the decision.</h1>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="border-t border-line-strong pt-4">
              <h2 className="text-md font-semibold leading-snug text-fg [text-wrap:balance]">{i + 1}. {s.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{s.text}</p>
            </li>
          ))}
        </ol>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2">
          {BENEFITS.map((b) => (
            <li key={b.title} className="rounded-xl bg-canvas p-5 ring-1 ring-inset ring-line">
              <h2 className={h3}>{b.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-fg-muted">{b.text}</p>
            </li>
          ))}
        </ul>
        <Button variant="primary" className="mt-8" onClick={onOpenInbox}>Try it in the Support Inbox</Button>
      </div>

      <section aria-labelledby="engineers-h" className="border-t border-line bg-canvas" data-testid="for-engineers">
        <div className="mx-auto max-w-5xl space-y-12 px-5 py-12 sm:px-8">
          <div>
            <h2 id="engineers-h" className="text-2xl font-semibold tracking-tight text-fg">For engineers</h2>
            <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-fg-muted">The hosted demo runs in a zero-database demo mode, in your browser. <strong className="font-semibold text-fg">docker compose up</strong> runs the full stack: Postgres, pgvector and, optionally, live Claude.</p>
          </div>

          <div>
            <h3 className={h3}>Architecture</h3>
            <ol className="mt-4 grid overflow-hidden rounded-xl bg-surface ring-1 ring-line sm:grid-cols-2 lg:grid-cols-4">
              {STACK.map((s, i) => (
                <li key={s.name} className="relative border-line px-5 py-4 max-lg:border-b lg:border-r lg:last:border-r-0">
                  <p className="text-ui font-semibold text-fg">{s.name}{i < STACK.length - 1 && <span className="sr-only">, which calls</span>}</p>
                  <p className="mt-0.5 text-ui leading-snug text-fg-muted">{s.role}</p>
                </li>
              ))}
            </ol>
          </div>

          <div>
            <h3 className={h3}>Seven guarantees enforced in code</h3>
            <table className="mt-4 w-full overflow-hidden rounded-xl bg-surface text-left text-sm ring-1 ring-line" data-testid="guarantees">
              <thead className="max-sm:sr-only"><tr className="border-b border-line text-ui text-fg-muted"><th scope="col" className="w-60 px-5 py-3 font-medium">Concern</th><th scope="col" className="px-5 py-3 font-medium">How it is enforced</th></tr></thead>
              <tbody>
                {GUARANTEES.map(([k, v]) => (
                  <tr key={k} className="border-b border-line last:border-b-0 max-sm:block max-sm:px-5 max-sm:py-3.5">
                    <th scope="row" className="px-5 py-3.5 align-top font-semibold text-fg max-sm:block max-sm:p-0">{k}</th>
                    <td className="px-5 py-3.5 leading-relaxed text-fg-muted max-sm:mt-1 max-sm:block max-sm:p-0">{v}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h3 className={h3}>Test and evaluation results</h3>
            <dl className="mt-4 grid gap-x-10 sm:grid-cols-2">
              {RESULTS.map(([k, v]) => (
                <div key={k} className="flex flex-wrap justify-between gap-x-4 border-b border-line py-2.5 text-sm"><dt className="text-fg-muted">{k}</dt><dd className="font-medium tabular-nums text-fg">{v}</dd></div>
              ))}
            </dl>
            <p className="mt-4 max-w-[75ch] text-ui leading-relaxed text-fg-muted">Live results are a 50-case evaluation run twice on Claude Haiku 5.5. The labels are synthetic and agent-written, not human-reviewed, and two runs are a smoke-level signal, not a benchmark.</p>
          </div>

          <div>
            <h3 className={h3}>Run the full stack</h3>
            <p className="mb-4 mt-1 text-sm text-fg-muted">From the repository root, with Docker running. No API keys needed. Then open http://localhost:8080.</p>
            <Quickstart />
          </div>
        </div>
      </section>
    </main>
  );
}
