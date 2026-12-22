import type { KeyboardEvent } from "react";
import type { RequestSummary } from "../api";
import { categoryLabel, requestStatus } from "../labels";
import { StatusPill, timeAgo } from "./ui";

export type Filters = { state: string; category: string };

const STATES: [string, string][] = [
  ["", "All statuses"], ["awaiting_review", "Needs review"], ["stale", "Stale evidence"], ["completed", "Approved or escalated"],
  ["failed", "Execution failed"], ["rejected", "Rejected"], ["unsupported", "Not supported"], ["error", "Processing error"],
];
const CATEGORIES = ["", "access", "billing", "product_issue"];

/** Arrow keys move between rows; Home/End jump to the ends. */
function onListKey(e: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[data-row]")];
  const i = rows.indexOf(document.activeElement as HTMLButtonElement);
  const next = e.key === "Home" ? 0 : e.key === "End" ? rows.length - 1 : e.key === "ArrowDown" ? Math.min(rows.length - 1, i + 1) : Math.max(0, i - 1);
  if (rows[next]) { e.preventDefault(); rows[next].focus(); }
}

function Row({ r, selected, onSelect }: { r: RequestSummary; selected: boolean; onSelect: () => void }) {
  return (
    <li>
      <button type="button" data-row onClick={onSelect} aria-current={selected || undefined} data-testid="inbox-row" data-scenario={r.scenario_key ?? ""}
        className={`block w-full rounded-lg px-3 py-3 text-left transition-colors duration-150 ${selected ? "bg-accent-soft ring-1 ring-inset ring-accent-line" : "hover:bg-canvas"}`}>
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-ui font-semibold text-fg">{r.customer?.company_name ?? r.from_name}</span>
          <span className="shrink-0 text-xs tabular-nums text-fg-subtle">{timeAgo(r.received_at)}</span>
        </span>
        <span className="mt-0.5 block text-ui leading-snug text-fg [overflow-wrap:anywhere]">{r.subject}</span>
        <span className="mt-0.5 block truncate text-xs text-fg-subtle" data-testid="inbox-preview">{r.from_name}: {r.preview}</span>
        <span className="mt-2 block"><StatusPill status={requestStatus(r)} /></span>
      </button>
    </li>
  );
}

/** The support queue. Reviewers also get filters and the shared example requests as their own group. */
export function Inbox({ requests, selectedId, onSelect, loading, filters, setFilters, reviewer }: {
  requests: RequestSummary[]; selectedId: string | null; onSelect: (id: string) => void; loading: boolean;
  filters: Filters; setFilters: (f: Filters) => void; reviewer: boolean;
}) {
  const queue = reviewer ? requests.filter((r) => !r.is_template) : requests;
  const examples = reviewer ? requests.filter((r) => r.is_template) : [];
  const open = queue.filter((r) => r.state === "awaiting_review").length;
  const select = "h-8 min-w-0 flex-1 rounded-md border-0 bg-surface pl-2 pr-7 text-xs text-fg ring-1 ring-inset ring-line-strong";
  const list = (rows: RequestSummary[]) => <ul className="space-y-1">{rows.map((r) => <Row key={r.id} r={r} selected={r.id === selectedId} onSelect={() => onSelect(r.id)} />)}</ul>;
  return (
    <aside className="flex h-full min-h-0 flex-col bg-surface" aria-label="Inbox">
      <div className="flex items-baseline justify-between px-5 pb-2 pt-4">
        <h2 className="text-md font-semibold text-fg">Inbox</h2>
        <span className="text-xs text-fg-subtle">{loading ? "" : `${open} to review`}</span>
      </div>
      {reviewer && (
        <div className="flex gap-2 px-4 pb-2">
          <select aria-label="Filter by status" className={select} value={filters.state} onChange={(e) => setFilters({ ...filters, state: e.target.value })}>
            {STATES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <select aria-label="Filter by category" className={select} value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c ? categoryLabel(c) : "All categories"}</option>)}
          </select>
        </div>
      )}
      <div className="pane-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-4 pt-1" data-testid="inbox" onKeyDown={onListKey}>
        {loading && !requests.length ? (
          <div className="space-y-1" role="status" aria-label="Loading requests">{[0, 1, 2].map((i) => <div key={i} className="anim-skeleton h-24 rounded-lg bg-sunken" />)}</div>
        ) : (
          <>
            {queue.length ? list(queue) : <p className="px-3 py-2 text-ui text-fg-subtle">{filters.state || filters.category ? "No requests match these filters." : "No requests yet. Open an example below to draft a reply."}</p>}
            {examples.length > 0 && <><h3 className="px-3 pb-1 pt-4 text-xs font-semibold text-fg-subtle">Example requests</h3>{list(examples)}</>}
          </>
        )}
      </div>
    </aside>
  );
}
