import { type ReactNode, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowLeftRight, Check, CircleCheck, Copy, ExternalLink, FileText, LoaderCircle, Pencil, Play, RefreshCw, RotateCcw, ShieldAlert, X } from "lucide-react";
import type { CitationVersion, ProposalContent, RequestDetail, Workspace } from "../api";
import { accountPills, actorLabel, approvalCopy, completedTitle, executionResult, humanize, plainReason, policyTopic, requestStatus, type Tone } from "../labels";
import { ProposalEditor } from "./ProposalEditor";
import { Button, Pill, StatusPill, timeAgo } from "./ui";

const RECOMMEND: Record<ProposalContent["next_action"], { label: string; tone: string }> = {
  resolve: { label: "Resolve", tone: "bg-ok-soft text-ok ring-ok-line" },
  clarify: { label: "Clarify", tone: "bg-warn-soft text-warn ring-warn-line" },
  escalate: { label: "Escalate", tone: "bg-danger-soft text-danger ring-danger-line" },
};
/** Scenarios seeded with exactly the same customer wording in both demo companies. */
const SAME_WORDING = new Set(["access_reporting_after_upgrade", "billing_charged_twice"]);
const IN_FLIGHT = new Set(["classified", "context_resolved", "retrieved", "approved", "executing"]);

const versionNote = (cv: CitationVersion | undefined) =>
  !cv || cv.status === "active" ? "" : cv.document_status === "deleted" ? "document deleted" : cv.current_version ? `superseded by v${cv.current_version}` : cv.status;

function Callout({ tone, title, children, testId, role = "status" }: { tone: "warn" | "danger" | "neutral"; title: string; children?: ReactNode; testId?: string; role?: string }) {
  const t = { warn: "bg-warn-soft ring-warn-line", danger: "bg-danger-soft ring-danger-line", neutral: "bg-surface ring-line" }[tone];
  return (
    <div className={`space-y-1.5 rounded-xl px-5 py-4 text-ui text-fg-muted ring-1 ring-inset ${t}`} role={role} data-testid={testId}>
      <p className={`font-semibold ${{ warn: "text-warn", danger: "text-danger", neutral: "text-fg" }[tone]}`}>{title}</p>
      {children}
    </div>
  );
}

function MessageCard({ d, ws }: { d: RequestDetail; ws: Workspace }) {
  const c = d.proposal?.version.content;
  const company = d.customer?.company_name ?? d.from_name;
  return (
    <section aria-label="Customer message" className="rounded-xl bg-surface p-5 shadow-xs ring-1 ring-line" data-testid="message-card">
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-ui font-semibold text-fg-muted">{d.from_name.split(" ").map((s) => s[0]).join("").slice(0, 2)}</span>
        <p className="min-w-0 flex-1 text-ui leading-snug">
          <span className="block font-semibold text-fg">{d.from_name}</span>
          <span className="text-fg-muted">{company}</span>
        </p>
        <span className="shrink-0 text-xs text-fg-subtle">{timeAgo(d.received_at)}</span>
      </div>
      <p className="mt-4 whitespace-pre-wrap text-md text-fg [overflow-wrap:anywhere]">{d.body}</p>
      {c && (
        <div className="mt-4 flex flex-wrap items-center gap-1.5" data-testid="account-pills" role="group" aria-label="From the customer's account">
          {accountPills(c.account_facts, c.category, ws.slug).map((p) => <Pill key={p.text} tone={p.tone}>{p.text}</Pill>)}
        </div>
      )}
    </section>
  );
}

/** Shown when application code, not the AI, turned a drafted answer into an escalation. */
function EvidenceGuard({ d, c, onCite }: { d: RequestDetail; c: ProposalContent; onCite: (id: string) => void }) {
  const ev = c.evidence_check;
  if (!ev || ev.status === "sufficient") return null;
  const lead = ev.effect ? "Automatically escalated: " : "Evidence check: ";
  const topic = d.scenario_key === "peppol_einvoicing" ? "Peppol e-invoicing" : "this question";
  return (
    <div className="rounded-lg bg-warn-soft px-4 py-3.5 text-ui text-fg ring-1 ring-inset ring-warn-line" data-testid="evidence-check" data-status={ev.status}>
      <div className="flex gap-3">
        <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warn" strokeWidth={2} />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-medium">
            {ev.status === "insufficient" ? `${lead}no policy document covers ${topic}.`
              : `${lead}${ev.conflicts[0]?.values.length === 2 ? "two" : "several"} current policy documents disagree on ${ev.conflicts.map((x) => policyTopic(x.key)).join(" and ")}. A reviewer can't change this back to Resolve.`}
          </p>
          {ev.conflicts.map((x) => (
            <ul key={x.key} className="space-y-1 text-fg-muted">
              {x.values.map((v) => (
                <li key={v.chunk_id}>
                  <button type="button" onClick={() => onCite(v.chunk_id)} className="rounded-sm text-left font-medium text-accent-strong underline underline-offset-2">{v.doc_title}</button> says: {v.value}.
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </div>
  );
}

function Section({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="flex min-h-8 items-center justify-between gap-3 pb-1.5"><h3 id={id} className="text-ui font-semibold text-fg">{title}</h3>{aside}</div>
      {children}
    </section>
  );
}

function TicketSection({ d, c }: { d: RequestDetail; c: ProposalContent }) {
  const ta = c.ticket_action;
  const t = d.tickets.at(-1);
  if (ta.type === "none") return <Section id="ticket-h" title="Proposed ticket action"><p className="text-ui text-fg-muted" data-testid="ticket-action">No ticket needed.</p></Section>;
  const note = ta.type === "add_note";
  const done = d.state === "completed" ? completedTitle(ta.type, d.tickets, executionResult(d.timeline)) : null;
  const status: { text: string; tone: Tone } = done ? { text: done, tone: "ok" } : { text: note ? "Not added yet" : "Not created yet", tone: "neutral" };
  return (
    <Section id="ticket-h" title="Proposed ticket action" aside={<Pill tone={status.tone} testId="ticket-status">{status.text}</Pill>}>
      <div className="rounded-lg px-4 py-3.5 ring-1 ring-inset ring-line" data-testid="ticket-action">
        <p className="text-ui font-semibold text-fg [overflow-wrap:anywhere]">{note ? "Add a note to the customer's open ticket" : ta.subject}</p>
        {!note && <p className="mt-1 text-ui text-fg-muted">{ta.group}, {humanize(ta.priority).toLowerCase()} priority</p>}
        {ta.body && ta.body.split("\n\n").map((p) => <p key={p} className="mt-2 text-ui leading-relaxed text-fg-muted [overflow-wrap:anywhere]">{plainReason(p)}</p>)}
        {t?.external_url && (
          <a href={t.external_url} target="_blank" rel="noopener noreferrer" data-testid="ticket-external-link" className="mt-2 inline-flex items-center gap-1 text-ui font-medium text-accent-strong underline underline-offset-2">
            GitHub issue #{t.external_number}<ExternalLink aria-hidden className="size-3" /><span className="sr-only"> (opens in a new tab)</span></a>
        )}
      </div>
    </Section>
  );
}

type Props = {
  detail: RequestDetail; ws: Workspace; other: Workspace | undefined; busy: boolean; busyAction: string | null;
  onBack: () => void; onSwitch: (slug: string) => void; onRun: () => void; onEdit: (changes: object) => Promise<boolean>;
  onApprove: () => void; onApproveAgain: () => Promise<boolean>; onReject: (reason: string) => Promise<boolean>; onRetry: () => void; onEscalateInternal: () => void;
  onCite: (chunkId: string) => void;
};

/** The bar at the bottom of the request: what happens next, or what just happened. */
function ApprovalBar({ editing, ...props }: Props & { editing: boolean }) {
  const { detail: d, busy, busyAction } = props;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [again, setAgain] = useState(false);
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const status = useRef<HTMLDivElement>(null);
  const p = d.proposal!;
  const c = p.version.content;
  const can = d.allowed_actions;
  const version = p.current_version;

  // The button that was pressed disappears with the state change; move focus to the outcome instead of losing it.
  const step = `${version}:${d.state}`;
  const shown = useRef(step);
  useEffect(() => { if (shown.current !== step) { shown.current = step; setAgain(false); setRejecting(false); status.current?.focus({ preventScroll: true }); } }, [step]);

  const bar = (tone: string, testId: string, text: ReactNode, actions?: ReactNode) => (
    <footer className={`shrink-0 border-t px-4 py-3 sm:px-6 ${tone}`} aria-label="Review actions" data-testid="approval-bar">
      <div className="mx-auto flex max-w-[48rem] flex-wrap items-center gap-x-4 gap-y-2.5">
        <div ref={status} tabIndex={-1} role="status" data-testid={testId} className="min-w-0 flex-1 basis-64 rounded-sm text-ui leading-snug text-fg-muted">{text}</div>
        {actions && <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{actions}</div>}
      </div>
    </footer>
  );
  if (editing) return null;

  if (d.state === "completed") {
    const ex = d.executions.at(-1);
    const n = d.tickets.length;
    const approval = [...d.approvals].reverse().find((a) => a.decision === "approved" && a.status === "active");
    const ticketed = ex && ex.action_type !== "none";
    return bar("border-ok-line bg-ok-soft", "completed-banner", <>
      <p className="flex items-center gap-1.5 font-semibold text-ok"><CircleCheck aria-hidden className="size-4 shrink-0" strokeWidth={2} />
        {ticketed ? `Approved. ${completedTitle(ex.action_type, d.tickets, executionResult(d.timeline))}.` : "Approved. No ticket was needed."}</p>
      <p className="mt-0.5" data-testid="approve-again-result">
        {again ? (n ? `Already approved. Still ${n} ticket${n === 1 ? "" : "s"}, no duplicate created.` : "Already approved. Nothing was created a second time.")
          : `${approval ? `Version ${version} approved by ${actorLabel(approval.actor)}. ` : ""}The reply is ready for your team to send; ResolveOps never sends it.`}
      </p>
      {copied === "failed" && <p className="text-danger" role="alert">Copy failed. Select the text in the reply above.</p>}
    </>, <>
      <Button icon={copied === "done" ? Check : Copy} data-testid="copy-reply" onClick={async () => {
        try { await navigator.clipboard.writeText(c.draft_reply); setCopied("done"); } catch { setCopied("failed"); }
      }}>{copied === "done" ? "Copied" : "Copy reply"}</Button>
      <Button data-testid="approve-again" loading={busyAction === "again"} disabled={busy} onClick={async () => setAgain(await props.onApproveAgain())}>Approve again</Button>
    </>);
  }
  if (d.state === "rejected") {
    return bar("border-line bg-sunken", "rejected-banner", <>
      <p className="font-semibold text-fg">Rejected. Nothing was sent or created.</p>
      <p className="mt-0.5 [overflow-wrap:anywhere]">Reason: {d.approvals.at(-1)?.reason ?? d.state_reason}</p>
    </>, can.run && <Button icon={RotateCcw} onClick={props.onRun} loading={busyAction === "run"} disabled={busy} data-testid="reprocess-request">Draft again</Button>);
  }
  if (!(can.approve || can.retry || can.escalate_internal)) return null;

  if (rejecting) {
    return (
      <footer className="shrink-0 border-t border-line bg-surface px-4 py-3 sm:px-6" aria-label="Review actions" data-testid="approval-bar">
        <form className="mx-auto flex max-w-[48rem] flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void props.onReject(reason.trim() || "No reason given"); }}>
          <label className="sr-only" htmlFor="reject-reason">Reason for rejecting (optional)</label>
          <input id="reject-reason" autoFocus maxLength={500} placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)}
            className="h-9 min-w-0 flex-1 basis-56 rounded-lg border-0 bg-surface px-3 text-ui text-fg ring-1 ring-inset ring-line-strong placeholder:text-fg-subtle" />
          <Button variant="danger" type="submit" loading={busyAction === "reject"} disabled={busy}>Reject proposal</Button>
          <Button variant="ghost" type="button" onClick={() => setRejecting(false)}>Cancel</Button>
        </form>
      </footer>
    );
  }
  const copy = approvalCopy(c.ticket_action, p.planned_adapter);
  return bar("border-line bg-surface", "approval-consequence", can.approve ? (version > 1 && d.state === "awaiting_review" && !p.version.author.startsWith("ai:") ? <>
      <p className="font-semibold text-warn">Edited: version {version} needs approval</p><p className="mt-0.5">Any approval of an earlier version is void. Nothing has been sent or created yet.</p>
    </> : <><p className="font-semibold text-fg">Nothing has been sent or created yet.</p><p className="mt-0.5 max-sm:hidden">{copy.consequence}</p></>)
    : <p>The ticket action did not complete. Retrying is safe: it can't create a second ticket.</p>, <>
    {can.approve && <Button variant="primary" icon={Check} onClick={props.onApprove} loading={busyAction === "approve"} disabled={busy} data-testid="approve" className="max-sm:flex-1">{copy.approveLabel}</Button>}
    {can.reject && <Button icon={X} onClick={() => setRejecting(true)} disabled={busy} data-testid="reject">Reject</Button>}
    {can.escalate_internal && <Button onClick={props.onEscalateInternal} loading={busyAction === "escalate"} disabled={busy} data-testid="escalate-internal"
      title="Create an internal ticket instead. Refused if GitHub already has an issue for this execution.">Use internal ticket instead</Button>}
    {can.retry && <Button variant="primary" icon={RotateCcw} onClick={props.onRetry} loading={busyAction === "retry"} disabled={busy} data-testid="retry">Retry</Button>}
  </>);
}

export function RequestPane(props: Props) {
  const { detail: d, ws, other, busy, busyAction, onCite } = props;
  const [editing, setEditing] = useState(false);
  const p = d.proposal;
  const c = p?.version.content;
  const can = d.allowed_actions;
  const rec = c && RECOMMEND[c.next_action];
  const guarded = !!c?.evidence_check && c.evidence_check.status !== "sufficient";
  const runButton = (label: string, testId: string, icon = RotateCcw) => can.run && (
    <Button className="mt-1" variant="primary" icon={icon} onClick={props.onRun} loading={busyAction === "run"} disabled={busy} data-testid={testId}>{label}</Button>
  );

  return (
    <section className="flex h-full min-h-0 flex-col bg-canvas" data-testid="request-pane" aria-label="Request">
      <div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-[51rem] space-y-4 px-4 pb-8 pt-4 sm:px-6 sm:pt-6">
          <header>
            <button type="button" onClick={props.onBack} className="mb-2 inline-flex h-8 items-center gap-1.5 rounded-md pr-2 text-ui font-medium text-accent-strong lg:hidden" data-testid="back-to-inbox">
              <ArrowLeft aria-hidden className="size-4" strokeWidth={2} />Inbox
            </button>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <h2 className="text-xl font-semibold leading-snug tracking-tight text-fg [overflow-wrap:anywhere] [text-wrap:balance]">{d.subject}</h2>
              <StatusPill status={requestStatus(d)} testId="state-badge" />
            </div>
          </header>

          <MessageCard d={d} ws={ws} />

          {other && SAME_WORDING.has(d.scenario_key ?? "") && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl px-5 py-3 text-ui text-fg-muted ring-1 ring-inset ring-line-strong" data-testid="compare-callout">
              <p className="min-w-0 flex-1 basis-60"><span className="font-semibold text-fg">Same message, different company.</span> Switch to {other.name} to compare.</p>
              <Button icon={ArrowLeftRight} onClick={() => props.onSwitch(other.slug)} data-testid="compare-switch">Switch to {other.name}</Button>
            </div>
          )}

          {(d.is_template || d.state === "received") && can.run && (
            <Callout tone="neutral" title="No draft yet" testId="ready-callout">
              <p>{d.is_template ? "This is a shared example. Drafting a reply makes your own copy; the example stays unchanged." : "Drafting a reply changes nothing until you approve it."}</p>
              {runButton("Draft a reply", "run-workflow", Play)}
            </Callout>
          )}
          {IN_FLIGHT.has(d.state) && (
            <Callout tone="neutral" title="Working on it" testId="processing-callout">
              <p className="flex items-center gap-2"><LoaderCircle aria-hidden className="size-3.5 animate-spin" />{d.state === "executing" ? "The approved action is running." : "The draft is still being prepared."} Reopen the request to see the result.</p>
            </Callout>
          )}
          {d.state === "stale" && (
            <Callout tone="warn" title={`Stale: version ${p?.version.version} relied on documentation or rules that have changed`} testId="stale-banner">
              <p>{p?.stale_reason ?? d.state_reason}</p>
              <p>It can't be approved. Reprocessing drafts a new version from the current documents and rules.</p>
              {runButton("Reprocess with current documentation", "reprocess", RefreshCw)}
            </Callout>
          )}
          {d.state_reason && ["unsupported", "error", "failed"].includes(d.state) && (
            <Callout tone={d.state === "unsupported" ? "neutral" : "danger"} role={d.state === "unsupported" ? "status" : "alert"} testId="problem-callout"
              title={d.state === "unsupported" ? "Not supported in demo mode" : d.state === "failed" ? "The ticket action failed"
                : d.ai_runs.at(-1)?.provider === "live" ? "Live provider error (no simulated output was used)" : "Processing error"}>
              <p className="[overflow-wrap:anywhere]">{d.state_reason}</p>
              {runButton("Try again", "reprocess-request")}
            </Callout>
          )}

          {p && c && rec && (
            <article className="rounded-xl bg-surface shadow-xs ring-1 ring-line" data-testid="proposal" aria-label="AI proposal">
              <header className="space-y-3 border-b border-line px-5 py-4">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className={`rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ring-inset ${rec.tone}`} data-testid="recommendation">
                    Recommend: {rec.label}{c.next_action === "escalate" && c.ticket_action.group ? ` to ${c.ticket_action.group}` : ""}
                  </span>
                  <span className="ml-auto flex flex-wrap items-center gap-x-2 text-xs text-fg-subtle">
                    <span data-testid="provider-label">{c.provider_label}</span><span aria-hidden>·</span>
                    <span data-testid="proposal-version" className="tabular-nums">Version {p.version.version} of {p.versions.length}</span>
                  </span>
                </div>
                <p className="text-sm text-fg [overflow-wrap:anywhere]">{c.summary}{!guarded && c.escalation_reason ? <span className="text-fg-muted"> {plainReason(c.escalation_reason)}</span> : null}</p>
                <EvidenceGuard d={d} c={c} onCite={onCite} />
                {c.risk_flags.length > 0 && (
                  <div className="rounded-lg bg-warn-soft px-4 py-3 text-ui text-fg ring-1 ring-inset ring-warn-line" data-testid="risk-flags">
                    <p className="font-semibold text-warn">Check this message carefully</p>
                    <ul className="mt-1 list-disc space-y-0.5 pl-4">{c.risk_flags.map((f) => <li key={f}>{f}</li>)}</ul>
                  </div>
                )}
              </header>

              {editing ? (
                <ProposalEditor content={c} groups={ws.ticket_groups} busy={busy} onCancel={() => setEditing(false)}
                  onSave={async (changes) => { if (await props.onEdit(changes)) setEditing(false); }} />
              ) : (
                <div className="space-y-6 px-5 py-4">
                  <Section id="draft-h" title="Draft customer reply"
                    aside={can.edit && <Button size="sm" variant="ghost" icon={Pencil} onClick={() => setEditing(true)} disabled={busy} data-testid="edit">Edit</Button>}>
                    <div className="whitespace-pre-wrap rounded-lg bg-canvas px-4 py-3.5 text-sm leading-relaxed text-fg [overflow-wrap:anywhere] ring-1 ring-inset ring-line" data-testid="draft-reply">{c.draft_reply}</div>
                  </Section>

                  {c.missing_info.length > 0 && (
                    <Section id="missing-h" title="Still needed from the customer">
                      <ul className="list-disc space-y-0.5 pl-5 text-ui text-fg-muted">{c.missing_info.map((m) => <li key={m}>{m}</li>)}</ul>
                    </Section>
                  )}

                  <Section id="sources-h" title="Sources cited">
                    {c.citations.length ? (
                      <ul className="flex flex-wrap gap-2">
                        {c.citations.map((ct) => {
                          const note = versionNote(p.citation_versions?.[ct.document_version_id]);
                          return (
                            <li key={ct.chunk_id} className="min-w-0 max-w-full">
                              <button type="button" onClick={() => onCite(ct.chunk_id)} data-testid="citation" title={ct.claim}
                                className={`flex max-w-full items-center gap-1.5 rounded-full px-3 py-1.5 text-left text-xs font-medium ring-1 ring-inset transition-colors ${note ? "bg-warn-soft text-warn ring-warn-line" : "bg-surface text-fg ring-line-strong hover:bg-accent-soft hover:ring-accent-line"}`}>
                                <FileText aria-hidden className="size-3.5 shrink-0 text-accent" strokeWidth={1.75} />
                                <span className="min-w-0 truncate">{ct.section} · {ct.doc_title}{note && <span data-testid="citation-superseded"> ({note})</span>}</span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    ) : <p className="text-ui text-fg-muted">No sources: nothing in the documentation answers this.</p>}
                  </Section>

                  <TicketSection d={d} c={c} />
                </div>
              )}
            </article>
          )}
        </div>
      </div>
      {p && <ApprovalBar {...props} editing={editing} />}
    </section>
  );
}
