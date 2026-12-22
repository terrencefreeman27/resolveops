import { type ReactNode, useEffect, useRef } from "react";
import { Check, CircleDashed, X } from "lucide-react";
import { STANDALONE, type RequestDetail, type TimelineEvent } from "../api";
import { actorLabel, humanize } from "../labels";
import { EventLog, type Passage } from "./Timeline";
import { Disclosure, IconButton } from "./ui";

// The engineering view of the selected request, on dark slate. Everything here is read from the request's own
// record (audit log, proposal, approvals, executions); nothing is estimated.

const passagesOf = (events: TimelineEvent[]) =>
  events.filter((e) => e.tool_name === "search_knowledge_base").flatMap((e) => (e.summary as { result?: { passages: Passage[] } }).result?.passages ?? []);
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });

type StepState = "done" | "active" | "stopped" | "todo";

function trace(d: RequestDetail): { name: string; state: StepState; detail: string }[] {
  const events = d.timeline;
  const c = d.proposal?.version.content;
  const tools = events.filter((e) => e.event === "tool.call" && !["search_knowledge_base", "propose_ticket_action"].includes(e.tool_name ?? ""));
  const passages = passagesOf(events);
  const ran = !!c;
  const pre = (detail: string): { state: StepState; detail: string } => ran ? { state: "done", detail } : { state: "todo", detail: "Not run" };
  const reached = d.state === "completed";
  return [
    { name: "Classify", ...pre(`${humanize(c?.category)}, ${c?.priority} priority`) },
    { name: "Tool Gate", ...pre(`${tools.length} allowlisted calls: ${tools.map((e) => humanize(e.tool_name).toLowerCase()).join(", ")}`) },
    { name: "pgvector Retrieval", ...pre(`${new Set(passages.map((p) => p.chunk_id)).size} passages from ${events.filter((e) => e.tool_name === "search_knowledge_base").length} searches`) },
    { name: "Escalation Rules", ...pre(c?.rule_hits.length ? c.rule_hits.map((h) => `${h.name}: ${h.effect}`).join("; ") : "No rule matched") },
    { name: "Draft", ...pre(c?.evidence_check?.effect ?? `${humanize(c?.next_action)}, ${c?.citations.length} citations`) },
    { name: "Human Review", ...(!ran ? { state: "todo" as const, detail: "Not run" }
      : d.state === "awaiting_review" ? { state: "active" as const, detail: `Waiting for approval of version ${d.proposal!.current_version}` }
      : d.state === "rejected" ? { state: "stopped" as const, detail: "Rejected" }
      : d.state === "stale" ? { state: "stopped" as const, detail: "Stale: reprocess before approving" }
      : { state: "done" as const, detail: `Version ${d.proposal!.current_version} approved` }) },
    { name: "Execute", ...(reached ? { state: "done" as const, detail: d.state_reason ?? "Completed" }
      : d.state === "failed" ? { state: "stopped" as const, detail: "Failed; safe to retry" }
      : { state: "todo" as const, detail: "Runs only after approval" }) },
  ];
}

function Trace({ d }: { d: RequestDetail }) {
  const steps = trace(d);
  const mark: Record<StepState, string> = {
    done: "bg-ok-soft text-ok", active: "bg-accent text-surface", stopped: "bg-danger-soft text-danger", todo: "bg-sunken text-fg-subtle",
  };
  return (
    <ol data-testid="trace">
      {steps.map((s, i) => (
        <li key={s.name} data-state={s.state} aria-current={s.state === "active" ? "step" : undefined} className="relative flex gap-3 pb-3.5 last:pb-0">
          {i < steps.length - 1 && <span aria-hidden className="absolute bottom-0 left-[9.5px] top-5 w-px bg-line-strong" />}
          <span aria-hidden className={`relative grid size-5 shrink-0 place-items-center rounded-full ${mark[s.state]}`}>
            {s.state === "done" ? <Check className="size-3" strokeWidth={3} /> : s.state === "stopped" ? <X className="size-3" strokeWidth={3} />
              : s.state === "active" ? <span className="size-1.5 rounded-full bg-current" /> : <CircleDashed className="size-3" strokeWidth={2} />}
          </span>
          <div className="min-w-0">
            <p className={`text-ui font-semibold ${s.state === "todo" ? "text-fg-subtle" : "text-fg"}`}>{s.name}<span className="sr-only">: {{ done: "completed", active: "in progress", stopped: "stopped", todo: "not reached" }[s.state]}</span></p>
            <p className="text-xs leading-relaxed text-fg-subtle [overflow-wrap:anywhere]">{s.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="border-b border-line py-2.5 last:border-b-0">
      <dt className="text-xs font-medium text-fg-muted">{label}</dt>
      <dd className="mt-0.5 font-mono text-xs leading-relaxed text-fg [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

function Checks({ d, workspace }: { d: RequestDetail; workspace: string }) {
  const p = d.proposal!;
  const c = p.version.content;
  const ev = c.evidence_check;
  const retrieved = new Set(passagesOf(d.timeline).map((x) => x.chunk_id));
  const verified = c.citations.filter((x) => retrieved.has(x.chunk_id)).length;
  const refused = d.timeline.filter((e) => e.event === "tool.rejected").length;
  const tools = [...new Set(d.timeline.filter((e) => e.event === "tool.call").map((e) => e.tool_name))];
  const run = d.ai_runs.at(-1);
  const u = p.usage;
  return (
    <dl data-testid="checks">
      <Fact label="Workspace and customer ids (set by the server, never by the message)">workspace={workspace}<br />customer={d.customer?.account_ref} {d.customer?.id}</Fact>
      <Fact label="Tool allowlist">{tools.join(", ")}<br />{refused} refused</Fact>
      <Fact label="Citation verification (cited passage was retrieved for this request)">{c.citations.length ? `${verified}/${c.citations.length} verified` : "0 citations"}</Fact>
      {ev && <Fact label="Evidence check"><span className={ev.status === "sufficient" ? "text-ok" : "text-warn"}>{ev.status}</span><br />best score {ev.best_score?.toFixed(4) ?? "none"}, threshold {ev.threshold.toFixed(2)}, {ev.relevant_passages} relevant passages
        {ev.conflicts.map((x) => <span key={x.key} className="block">{x.key}: {x.values.map((v) => `${v.doc_title} v${v.version} = "${v.value}"`).join(" vs ")}</span>)}</Fact>}
      <Fact label="Approval is bound to this version and action hash">version {p.current_version}<br />sha256 {p.version.action_hash}</Fact>
      <Fact label="Idempotency key (one execution per approved version)">{d.executions.at(-1) ? `${d.executions.at(-1)!.idempotency_key}…` : "issued on approval"}</Fact>
      <Fact label="AI run">{c.provider_label}{u.provider === "live"
        ? <><br />{u.model}, {(u.input_tokens ?? 0).toLocaleString("en-US")} input / {(u.output_tokens ?? 0).toLocaleString("en-US")} output tokens, {u.api_calls} calls, {u.latency_ms} ms</>
        : <><br />no model called, no tokens, {u.latency_ms ?? run?.latency_ms} ms fixture run time</>}</Fact>
    </dl>
  );
}

const AUDIT: Record<string, (s: Record<string, unknown>) => string> = {
  "proposal.created": (s) => `Processed: version ${s.version} drafted`,
  "proposal.reprocessed": (s) => `Reprocessed: version ${s.version} drafted`,
  "proposal.edited": (s) => `Edited: version ${s.version} created${s.approvals_invalidated ? ", earlier approval void" : ""}`,
  "approval.granted": (s) => `Approved version ${s.version}`,
  "approval.duplicate_ignored": () => "Duplicate approval ignored, nothing created",
  "approval.rejected": (s) => `Rejected version ${s.version}: ${s.reason}`,
  "execution.retry": () => "Retry requested",
  "execution.failed": () => "Execution failed",
  "execution.adapter_switched": () => "Switched to internal tickets",
  "execution.succeeded": (s) => String(s.result),
};

export function UnderTheHood({ detail: d, workspace, onClose, onCite }: { detail: RequestDetail | null; workspace: string; onClose: () => void; onCite: (id: string) => void }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => { // below xl it covers the page like a sheet: take focus, and give it back on close
    if (!matchMedia("(max-width: 1279px)").matches) return;
    const opener = document.activeElement as HTMLElement | null;
    panel.current?.querySelector("button")?.focus();
    return () => opener?.focus();
  }, []);
  const audit = (d?.timeline ?? []).filter((e) => AUDIT[e.event]);
  const heading = "pb-3 text-ui font-semibold text-fg";
  return (
    <aside ref={panel} className="hood pane-scroll h-full overflow-y-auto" aria-label="Under the hood" data-testid="hood">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-3">
        <h2 className="text-md font-semibold">Under the hood</h2>
        <IconButton icon={X} label="Close Under the hood" onClick={onClose} />
      </div>
      <p className="border-b border-line px-5 py-3 text-xs leading-relaxed text-fg-muted" data-testid="hood-note">
        {STANDALONE ? "Hosted demo: these values are reproduced from the seeded demo run. The AI is simulated, and your actions run in this browser with the same rules as the server."
          : "Recorded by the server for this request."}
      </p>
      {!d?.proposal ? <p className="px-5 py-4 text-ui text-fg-subtle">Open a request with a draft to see how it was produced.</p> : (
        <div className="divide-y divide-line">
          <section className="px-5 py-4"><h3 className={heading}>State machine</h3><Trace d={d} /></section>
          <section className="px-5 py-4"><h3 className="text-ui font-semibold text-fg">Checks enforced in code</h3><Checks d={d} workspace={workspace} /></section>
          <section className="px-5 py-4">
            <h3 className={heading}>Audit trail</h3>
            <ol className="space-y-2.5" data-testid="audit">
              {audit.map((e) => (
                <li key={e.id} className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-2 text-xs leading-relaxed">
                  <time dateTime={e.created_at} className="font-mono text-fg-subtle">{clock(e.created_at)}</time>
                  <span className="text-fg [overflow-wrap:anywhere]">{AUDIT[e.event](e.summary)} <span className="text-fg-subtle">by {actorLabel(e.actor)}</span></span>
                </li>
              ))}
            </ol>
            <Disclosure className="mt-3" title="All recorded events" meta={d.timeline.length} testId="timeline"><EventLog events={d.timeline} onCite={onCite} /></Disclosure>
          </section>
        </div>
      )}
    </aside>
  );
}
