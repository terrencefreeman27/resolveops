import type { ReactNode } from "react";
import {
  ChartColumn, ChevronDown, CircleAlert, CircleCheck, FlaskConical, Gauge, LogIn, LogOut, Plus, Radio, RotateCcw, Settings2, Terminal, X,
} from "lucide-react";
import { STANDALONE, type Meta, type Workspace } from "../api";
import { HelpTip, IconButton, MenuItem, Popover } from "./ui";

export type View = "inbox" | "how" | "setup" | "dashboard";

function Mark() {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-accent text-white shadow-xs" aria-hidden>
      <svg viewBox="0 0 20 20" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 15V5h5.5a3 3 0 0 1 0 6H5" /><path d="m10.5 11 4.5 4" />
      </svg>
    </span>
  );
}

/** Company switcher: both companies side by side in the demo, a menu once a reviewer has more workspaces. */
function CompanySwitcher({ workspaces, slug, onSwitch }: { workspaces: Workspace[]; slug: string; onSwitch: (slug: string) => void }) {
  if (workspaces.length > 2) {
    return (
      <label className="min-w-0">
        <span className="sr-only">Company workspace</span>
        <select data-testid="workspace-switcher" value={slug} onChange={(e) => onSwitch(e.target.value)}
          className="h-9 w-full max-w-56 truncate rounded-lg border-0 bg-surface pl-3 pr-8 text-ui font-medium text-fg ring-1 ring-inset ring-line-strong hover:bg-canvas">
          {workspaces.map((w) => <option key={w.slug} value={w.slug}>{w.name}</option>)}
        </select>
      </label>
    );
  }
  return (
    <div role="group" aria-label="Company workspace" data-testid="workspace-switcher" className="flex min-w-0 items-center gap-1 max-sm:w-full">
      {workspaces.map((w) => {
        const on = w.slug === slug;
        return (
          <button key={w.slug} type="button" aria-pressed={on} data-testid={`workspace-${w.slug}`} onClick={() => { if (!on) onSwitch(w.slug); }}
            className={`flex h-9 min-w-0 items-center justify-center gap-2 rounded-lg px-2.5 text-ui font-medium transition-colors max-sm:flex-1 ${on
              ? "bg-accent-soft text-accent-strong ring-1 ring-inset ring-accent-line" : "text-fg-muted hover:bg-sunken hover:text-fg"}`}>
            <span aria-hidden className={`grid size-5 shrink-0 place-items-center rounded text-xs font-semibold ${on ? "bg-accent text-white" : "bg-sunken text-fg-muted"}`}>{w.name[0]}</span>
            <span className="truncate">{w.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Reviewer features that need the server: one menu, so the product header stays about support work. */
function MoreMenu({ meta, ws, isReviewer, go, onNewRequest, onAiStatus, onSignIn, onSignOut }: {
  meta: Meta | null; ws: Workspace | undefined; isReviewer: boolean; go: (v: View) => void;
  onNewRequest: () => void; onAiStatus: () => void; onSignIn: () => void; onSignOut: () => void;
}) {
  const reviewer = meta?.reviewer;
  return (
    <Popover label="Workspace menu" align="end" width={280} testId="account-panel"
      trigger={({ ref, open, toggle, id }) => (
        <button ref={ref} type="button" onClick={toggle} aria-expanded={open} aria-controls={open ? id : undefined} data-testid="account-menu"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-ui font-medium text-fg-muted transition-colors hover:bg-sunken hover:text-fg aria-expanded:bg-sunken">
          {reviewer ? reviewer.name.split(" ")[0] : "Menu"}<ChevronDown aria-hidden className="size-3.5" strokeWidth={2} />
        </button>
      )}>
      {(close) => {
        const pick = (fn: () => void) => () => { close(); fn(); };
        return (
          <div>
            <div className="border-b border-line px-2.5 pb-2.5 pt-2">
              <p className="text-ui font-semibold text-fg" data-testid="scope">{isReviewer ? `${reviewer?.name}, reviewer` : reviewer ? reviewer.name : "Visitor, private demo sandbox"}</p>
              <p className="mt-0.5 text-xs leading-snug text-fg-subtle">{isReviewer ? `${reviewer?.email} · ${ws?.name}`
                : reviewer ? `${reviewer.email} · not a reviewer of ${ws?.name ?? "this workspace"}` : "Your requests and tickets are private to this browser."}</p>
            </div>
            <div className="pt-1">
              <MenuItem icon={Plus} data-testid="new-request" onClick={pick(onNewRequest)}>New request</MenuItem>
              <MenuItem icon={ChartColumn} data-testid="open-dashboard" onClick={pick(() => go("dashboard"))}>Dashboard</MenuItem>
              {reviewer && <MenuItem icon={Settings2} data-testid="open-setup" onClick={pick(() => go("setup"))}>Workspace setup</MenuItem>}
              {isReviewer && <MenuItem icon={Gauge} data-testid="ai-status-open" onClick={pick(onAiStatus)}>AI status</MenuItem>}
              {reviewer
                ? <MenuItem icon={LogOut} onClick={pick(onSignOut)}>Sign out</MenuItem>
                : <MenuItem icon={LogIn} hint="Reviewers work on the real workspace queue." onClick={pick(onSignIn)}>Reviewer sign-in</MenuItem>}
            </div>
          </div>
        );
      }}
    </Popover>
  );
}

export function Header(props: {
  view: View; go: (v: View) => void; meta: Meta | null; ws: Workspace | undefined; isReviewer: boolean; busy: boolean;
  hood: boolean; onHood: () => void; onWorkspace: (slug: string) => void; onReset: () => void;
  onNewRequest: () => void; onAiStatus: () => void; onSignIn: () => void; onSignOut: () => void;
}) {
  const { view, go, meta, ws, isReviewer, busy, hood } = props;
  const tab = (v: View, label: string, testId: string) => (
    <button type="button" aria-current={view === v ? "page" : undefined} onClick={() => go(v)} data-testid={testId}
      className={`h-7 whitespace-nowrap rounded-md px-3 text-ui font-medium transition-colors ${view === v ? "bg-surface text-fg shadow-xs ring-1 ring-line" : "text-fg-muted hover:text-fg"}`}>{label}</button>
  );
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface px-4 py-2.5">
      <span className="flex items-center gap-2.5"><Mark /><span className="text-md font-semibold tracking-tight text-fg max-sm:sr-only">ResolveOps</span></span>
      <nav aria-label="Primary" className="flex items-center gap-0.5 rounded-lg bg-sunken p-1 max-sm:flex-1 max-sm:justify-center">
        {tab("inbox", "Support Inbox", "open-inbox")}
        {tab("how", "How It Works", "open-how")}
      </nav>
      {meta && <CompanySwitcher workspaces={meta.workspaces} slug={ws?.slug ?? ""} onSwitch={props.onWorkspace} />}
      <div className="ml-auto flex flex-wrap items-center gap-x-2 gap-y-2 max-sm:ml-0 max-sm:w-full max-sm:[&>span:first-child]:mr-auto">
        {STANDALONE ? (
          <span data-testid="mode-banner" data-mode="demo" className="inline-flex h-7 items-center rounded-full bg-sunken px-3 text-xs font-medium text-fg-muted">Demo mode · Sample data · No sign-in</span>
        ) : <ModeIndicator meta={meta} />}
        {!isReviewer && (
          <button type="button" data-testid="reset-demo" title="Reset demo" disabled={busy} onClick={props.onReset}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-ui font-medium text-fg-muted transition-colors hover:bg-sunken hover:text-fg disabled:opacity-60">
            <RotateCcw aria-hidden className="size-4" strokeWidth={1.75} /><span className="max-sm:sr-only">Reset demo</span>
          </button>
        )}
        <button type="button" aria-pressed={hood} data-testid="hood-toggle" title="Under the hood" onClick={props.onHood}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-ui font-medium transition-colors ${hood ? "bg-fg text-white" : "text-fg ring-1 ring-inset ring-line-strong hover:bg-canvas"}`}>
          <Terminal aria-hidden className="size-4" strokeWidth={1.75} /><span className="max-sm:sr-only">Under the hood</span>
        </button>
        {!STANDALONE && <MoreMenu {...props} />}
      </div>
    </header>
  );
}

/** The demo/live label: always visible, with the full explanation one click away. */
function ModeIndicator({ meta }: { meta: Meta | null }) {
  let tone = "bg-sunken text-fg-muted";
  let icon = Radio;
  let label = "Connecting";
  let help: ReactNode = "Checking the server's AI mode.";
  if (meta?.mode === "demo") {
    icon = FlaskConical; label = "Demo mode · Simulated AI";
    help = <>Outputs are deterministic fixtures on synthetic data. {meta.github_issues
      ? "Approved escalations in workspaces using GitHub Issues create real issues in the configured test repository."
      : "Tickets are internal only."} Nothing changes until a reviewer approves.</>;
  } else if (meta && meta.effective_mode === "demo") {
    icon = FlaskConical; label = "Demo mode · Simulated AI";
    help = "The server runs live, but visitors stay on simulated AI. Live model calls are limited to signed-in reviewers.";
  } else if (meta && !meta.live_configured) {
    tone = "bg-danger-soft text-danger"; icon = CircleAlert; label = "Live mode · API key missing";
    help = "ANTHROPIC_API_KEY is not configured. Requests stop with a configuration error until the key is set on the server. Nothing is simulated.";
  } else if (meta) {
    tone = "bg-accent-soft text-accent-strong"; icon = Radio; label = `Live · ${meta.provider_label}`;
    help = "Proposals come from a real model. Nothing executes without reviewer approval.";
  }
  const Icon = icon;
  return (
    <span className="inline-flex min-w-0 items-center gap-1">
      <span className={`inline-flex h-7 min-w-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium ${tone}`}
        data-testid="mode-banner" data-mode={meta?.effective_mode ?? ""}>
        <Icon aria-hidden className="size-3.5 shrink-0" strokeWidth={2} /><span className="truncate">{label}</span>
      </span>
      <HelpTip label="About this mode" align="end" testId="mode-help">{help}</HelpTip>
    </span>
  );
}

/** One-sentence explanation of the product, for a first visit. */
export function IntroBanner({ onDismiss }: { onDismiss: () => void }) {
  return (
    <section aria-label="What ResolveOps does" data-testid="intro-banner" className="flex shrink-0 items-start gap-3 border-b border-accent-line bg-accent-soft px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-1">
        <h1 className="text-md font-semibold leading-snug text-fg [text-wrap:balance]">AI drafts the support reply and ticket action. Your team approves before anything happens.</h1>
        <p className="mt-0.5 text-ui text-fg-muted">Try it with two sample companies: the same customer message gets a different answer from each.</p>
      </div>
      <IconButton icon={X} label="Dismiss introduction" onClick={onDismiss} className="hover:bg-surface" />
    </section>
  );
}

export type Flash = { text: string; requestId?: string; subject?: string };

/**
 * Notifications. Request-specific ones always name their request; when that request isn't the one on
 * screen, the bar says so and offers to open it. Errors stay until dismissed or resolved.
 */
export function FlashBar({ error, notice, currentId, onOpen, onDismiss }: {
  error: Flash | null; notice: Flash | null; currentId: string | null; onOpen: (id: string) => void; onDismiss: () => void;
}) {
  const f = error ?? notice;
  if (!f) return null;
  const elsewhere = !!f.requestId && f.requestId !== currentId;
  return (
    <div className={`flex shrink-0 items-center gap-2.5 border-b px-4 py-1.5 text-ui ${error ? "border-danger-line bg-danger-soft text-danger" : "border-ok-line bg-ok-soft text-ok"}`}
      role={error ? "alert" : "status"} data-testid={error ? "error" : "notice"} data-request-id={f.requestId ?? ""}>
      {error ? <CircleAlert aria-hidden className="size-4 shrink-0" strokeWidth={2} /> : <CircleCheck aria-hidden className="size-4 shrink-0" strokeWidth={2} />}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        {f.subject && <span className="font-semibold" data-testid="flash-subject">{elsewhere ? "Another request, " : ""}“{f.subject}”: </span>}
        {f.text}
      </span>
      {elsewhere && f.requestId && (
        <button type="button" onClick={() => onOpen(f.requestId!)} data-testid="flash-open"
          className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold underline underline-offset-2 hover:bg-white/60">Open request</button>
      )}
      <IconButton icon={X} label={error ? "Dismiss error" : "Dismiss notification"} onClick={onDismiss} className="size-7 text-current hover:bg-white/60 hover:text-current" />
    </div>
  );
}
