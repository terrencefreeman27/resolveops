import { useCallback, useEffect, useRef, useState } from "react";
import { Unplug } from "lucide-react";
import { completedTitle, executionResult } from "./labels";
import { api, ApiError, STANDALONE, type Meta, type Passage, type RequestDetail, type RequestSummary, type Workspace } from "./api";
import { LoginDialog, NewRequestDialog } from "./components/Dialogs";
import { AiStatusDialog } from "./components/AiStatusDialog";
import { FlashBar, Header, IntroBanner, type Flash, type View } from "./components/AppShell";
import { HowItWorks } from "./components/HowItWorks";
import { Inbox, type Filters } from "./components/Inbox";
import { PassageModal } from "./components/PassageModal";
import { RequestPane } from "./components/RequestPane";
import { SetupView } from "./components/setup/SetupView";
import { DashboardView } from "./components/DashboardView";
import { UnderTheHood } from "./components/UnderTheHood";
import { Button } from "./components/ui";

const HASH: Record<View, string> = { inbox: "", how: "how-it-works", setup: "setup", dashboard: "dashboard" };
const viewFromHash = (): View => {
  const hash = location.hash.slice(1);
  if (hash === HASH.how) return "how";
  return !STANDALONE && (hash === "setup" || hash === "dashboard") ? hash : "inbox";
};
const INTRO_KEY = "ro_intro_dismissed";

/** Requests a visitor sees: their own copy of each seeded request, in the workspace's scenario order. */
function visitorQueue(rows: RequestSummary[], ws: Workspace | undefined): RequestSummary[] {
  const copied = new Set(rows.map((r) => r.source_request_id));
  const order = (r: RequestSummary) => {
    if (!r.scenario_key) return -1; // the visitor's own new requests first
    const i = ws?.demo_scenarios.findIndex((s) => s.key === r.scenario_key) ?? -1;
    return i < 0 ? 99 : i;
  };
  return rows.filter((r) => !r.is_template || !copied.has(r.id)).sort((a, b) => order(a) - order(b) || b.received_at.localeCompare(a.received_at));
}

export default function App() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [requests, setRequests] = useState<RequestSummary[]>([]);
  const [filters, setFilters] = useState<Filters>({ state: "", category: "" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RequestDetail | null>(null);
  const [passage, setPassage] = useState<Passage | null>(null);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // Notifications. Request-specific ones carry the request id and subject: success notices are cleared
  // when you navigate to another request; errors stay (labelled with their request) until dismissed or resolved.
  const [error, setErrorFlash] = useState<Flash | null>(null);
  const [notice, setNoticeFlash] = useState<Flash | null>(null);
  const setError = (text: string | null, req?: { id: string; subject: string } | null) =>
    setErrorFlash(text ? { text, requestId: req?.id, subject: req?.subject } : null);
  const setNotice = (text: string | null, req?: { id: string; subject: string } | null) =>
    setNoticeFlash(text ? { text, requestId: req?.id, subject: req?.subject } : null);
  const inFlight = useRef(false);
  const selectedRef = useRef<string | null>(null);
  const [dialog, setDialog] = useState<"login" | "new" | "ai" | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);
  const [wsSlug, setWsSlug] = useState<string>(() => localStorage.getItem("ro_ws") ?? "");
  const [view, setView] = useState<View>(viewFromHash);
  const [pane, setPane] = useState<"list" | "request">("list"); // small screens show one at a time
  const [hood, setHood] = useState(false);
  const [intro, setIntro] = useState(() => localStorage.getItem(INTRO_KEY) !== "1");
  const scenario = useRef<string | null>(null); // keep the same scenario selected when switching company
  const prepared = useRef(new Map<string, Promise<void>>()); // one preparation per workspace, shared by overlapping loads
  const [epoch, setEpoch] = useState(0); // bumped by a reset: reopen the request even if its id is unchanged

  selectedRef.current = selectedId;
  const ws = meta?.workspaces.find((w) => w.slug === wsSlug) ?? meta?.workspaces[0];
  const slug = ws?.slug ?? "";
  const slugRef = useRef(slug);
  slugRef.current = slug;
  const signedIn = !!meta?.reviewer;
  const isReviewer = signedIn && !!ws?.is_member; // reviewer access is per workspace
  // Visitors get every seeded request already drafted, like the seeded inbox after processing. Only when that is
  // free: simulated AI in their own sandbox, never a live model or the shared reviewer queue.
  const prepare = !!meta && !isReviewer && (meta.mode === "demo" || !meta.live_for_visitors);

  useEffect(() => {
    const onHash = () => setView(viewFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    if (!hood) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) setHood(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hood]);
  // Setup changes and workspace switches can change request states, so the cached list is dropped
  // rather than shown with outdated states while the reload is in flight.
  const clearList = () => { setRequests([]); setLoading(true); };
  const go = (v: View) => { if (v === view) return; if (view === "setup") clearList(); location.hash = HASH[v]; setView(v); };
  const switchWorkspace = (next: string) => {
    scenario.current = detail?.scenario_key ?? null;
    clearList();
    localStorage.setItem("ro_ws", next); setWsSlug(next); setSelectedId(null); setDetail(null); setError(null); setNotice(null);
  };
  const select = (id: string) => {
    if (notice?.requestId && notice.requestId !== id) setNoticeFlash(null);
    setSelectedId(id); setPane("request");
  };
  const setIntroOpen = (open: boolean) => { setIntro(open); if (open) localStorage.removeItem(INTRO_KEY); else localStorage.setItem(INTRO_KEY, "1"); };

  const loadMeta = useCallback(async () => {
    try {
      await api.startDemo();
      setMeta(await api.meta());
    } catch (e) {
      setFatal(e instanceof Error ? e.message : "Could not reach the API.");
    }
  }, []);

  const loadRequests = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    try {
      let rows = (await api.requests(slug, filters)).requests;
      if (prepare) {
        const copied = new Set(rows.map((r) => r.source_request_id));
        const todo = rows.filter((r) => r.is_template && !copied.has(r.id));
        if (todo.length) {
          if (!prepared.current.has(slug)) prepared.current.set(slug, (async () => { for (const r of todo) await api.run(slug, r.id); })());
          await prepared.current.get(slug);
          rows = (await api.requests(slug, filters)).requests;
        }
        rows = visitorQueue(rows, ws);
      }
      if (slugRef.current !== slug) return; // switched company while loading
      setRequests(rows);
      if (!selectedRef.current) {
        const first = rows.find((r) => r.scenario_key && r.scenario_key === scenario.current) ?? rows[0];
        if (first) setSelectedId(first.id);
      }
      setLoading(false);
    } catch (e) { setLoading(false); setError((e as Error).message); }
  }, [slug, filters, prepare]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { loadMeta(); }, [loadMeta]);
  // Reload when returning from setup too: document or rule changes there can mark requests stale.
  useEffect(() => { if (view === "inbox") loadRequests(); }, [loadRequests, view]);
  useEffect(() => {
    if (!slug || !selectedId) { setDetail(null); return; }
    if (view !== "inbox") return;
    let current = true;
    api.request(slug, selectedId).then((d) => { if (current) setDetail(d); }).catch((e: ApiError) => {
      if (!current) return;
      setDetail(null);
      if (e.status === 404) setSelectedId(null); else setError(e.message);
    });
    return () => { current = false; };
  }, [slug, selectedId, view, epoch]);

  async function act(kind: string, fn: () => Promise<RequestDetail>, okMessage?: (d: RequestDetail) => string | null,
    target?: { id: string; subject: string }) {
    if (inFlight.current) return false; // one review action at a time: no duplicate submissions
    inFlight.current = true;
    setBusy(true); setBusyAction(kind); setNotice(null);
    if (!error?.requestId || error.requestId === target?.id) setError(null);
    try {
      const d = await fn();
      // If the reviewer moved to another request while this was running, stay there; the notice then
      // names the request it refers to instead of appearing to describe the open one.
      if (!target || selectedRef.current === target.id) {
        setDetail(d);
        setSelectedId(d.id);
        setPane("request");
      }
      // The request itself shows its new state; only say more if the reviewer has moved on, or it failed.
      const msg = okMessage?.(d);
      if (msg && d.state === "failed") setError(msg, d);
      else if (msg && target && selectedRef.current !== target.id) setNotice(msg, d);
      await loadRequests();
      return true;
    } catch (e) {
      const msg = (e as Error).message;
      setError(kind === "edit" ? `${msg} Your edits are still in the editor.` : msg, target ?? null);
      if (target) api.request(slug, target.id).then((d) => setDetail((cur) => (cur?.id === d.id ? d : cur))).catch(() => undefined);
      return false;
    } finally { inFlight.current = false; setBusy(false); setBusyAction(null); }
  }
  /** A second approval of the same version: the server refuses it, and that refusal is the result to show. */
  const approveAgain = async (d: RequestDetail) => {
    if (inFlight.current) return false;
    inFlight.current = true; setBusy(true); setBusyAction("again");
    try {
      await api.approve(slug, d.id, d.proposal!.version.id, d.proposal!.version.action_hash);
      return false;
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 409)) { setError((e as Error).message, d); return false; }
      const now = await api.request(slug, d.id);
      setDetail((cur) => (cur?.id === now.id ? now : cur));
      return true;
    } finally { inFlight.current = false; setBusy(false); setBusyAction(null); }
  };
  const cite = async (id: string) => { try { setPassage(await api.passage(slug, id)); } catch (e) { setError((e as Error).message); } };

  const outcome = (d: RequestDetail) =>
    d.state === "completed" ? (d.executions.at(-1)?.action_type === "none" ? "Reply draft approved; no ticket change."
      : `Approved. ${completedTitle(d.executions.at(-1)?.action_type, d.tickets, executionResult(d.timeline))}.`)
    : d.state === "failed" ? "Execution failed. Retrying is safe." : null;

  if (fatal) {
    return (
      <main className="grid min-h-[100dvh] place-items-center bg-canvas p-6 text-center">
        <div className="max-w-sm">
          <Unplug aria-hidden className="mx-auto size-6 text-fg-subtle" strokeWidth={1.75} />
          <h1 className="mt-3 text-lg font-semibold text-fg">ResolveOps is not reachable</h1>
          <p className="mt-1 text-ui text-fg-muted">{fatal}</p>
          <Button className="mt-4" variant="primary" onClick={() => { setFatal(null); loadMeta(); }}>Try again</Button>
        </div>
      </main>
    );
  }

  const target = detail ? { id: detail.id, subject: detail.subject } : undefined;
  const reset = async () => {
    setBusy(true);
    try {
      await api.resetDemo();
      prepared.current.clear(); scenario.current = null; selectedRef.current = null;
      const first = meta?.workspaces[0]?.slug ?? slug;
      localStorage.removeItem("ro_ws");
      clearList(); setSelectedId(null); setDetail(null); setEpoch((n) => n + 1); setError(null); setPane("list"); setHood(false); setIntroOpen(true);
      if (view !== "inbox") go("inbox");
      if (first === slug) { if (view === "inbox") await loadRequests(); } else setWsSlug(first);
      setNotice("Demo reset. Every request is back to its first draft.");
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden">
      <Header view={view} go={go} meta={meta} ws={ws} isReviewer={isReviewer} busy={busy} hood={hood && view === "inbox"}
        onHood={() => { if (view !== "inbox") { go("inbox"); setHood(true); } else setHood(!hood); if (!hood) setPane("request"); }}
        onWorkspace={(next) => { switchWorkspace(next); if (view === "how") go("inbox"); }} onReset={reset}
        onNewRequest={() => { if (view !== "inbox") go("inbox"); setDialog("new"); }} onAiStatus={() => setDialog("ai")} onSignIn={() => setDialog("login")}
        onSignOut={async () => { await api.logout(); clearList(); setSelectedId(null); go("inbox"); await loadMeta(); }} />
      <FlashBar error={error} notice={notice} currentId={selectedId}
        onOpen={(id) => { if (view !== "inbox") go("inbox"); select(id); }}
        onDismiss={() => { setError(null); setNotice(null); }} />

      {view === "how" && <HowItWorks onOpenInbox={() => go("inbox")} />}
      {view === "dashboard" && (
        <div className="pane-scroll min-h-0 flex-1 overflow-y-auto">
          <DashboardView key={slug + (isReviewer ? ":r" : ":v")} ws={slug} onOpenInbox={() => go("inbox")} />
        </div>
      )}
      {view === "setup" && (
        <SetupView meta={meta} ws={ws ?? null} signedIn={signedIn} onSignIn={() => setDialog("login")}
          onWorkspaceCreated={async (newSlug) => { await loadMeta(); switchWorkspace(newSlug); }}
          onMetaChanged={loadMeta} onOpenInbox={() => go("inbox")} />
      )}

      {/* Stays mounted behind the other views so an open request, or an edit in progress, is still there on return. */}
      <div className={view === "inbox" ? "contents" : "hidden"}>
        {intro && <div className={pane === "request" ? "max-lg:hidden" : ""}><IntroBanner onDismiss={() => setIntroOpen(false)} /></div>}
        <main className="flex min-h-0 flex-1">
          <div className={`${pane === "list" ? "block" : "hidden"} min-h-0 w-full border-line lg:block lg:w-80 lg:shrink-0 lg:border-r`}>
            <Inbox requests={requests} selectedId={selectedId} onSelect={select} loading={loading} filters={filters} setFilters={setFilters} reviewer={isReviewer} />
          </div>
          <div className={`${pane === "request" ? "block" : "hidden"} min-h-0 min-w-0 flex-1 lg:block`}>
            {detail && ws ? (
              <RequestPane key={`${epoch}:${detail.id}`} detail={detail} ws={ws} busy={busy} busyAction={busyAction}
                other={meta?.workspaces.find((w) => w.slug !== slug && w.demo_scenarios.some((s) => s.key === detail.scenario_key))}
                onBack={() => setPane("list")} onSwitch={switchWorkspace} onCite={cite}
                onRun={() => act("run", () => api.run(slug, detail.id), undefined, target)}
                onEdit={(changes) => act("edit", () => api.edit(slug, detail.id, { base_version: detail.proposal!.current_version, ...changes }),
                  (d) => `Saved version ${d.proposal?.current_version}. It needs a new approval.`, target)}
                onApprove={() => act("approve", () => api.approve(slug, detail.id, detail.proposal!.version.id, detail.proposal!.version.action_hash), outcome, target)}
                onApproveAgain={() => approveAgain(detail)}
                onReject={(reason) => act("reject", () => api.reject(slug, detail.id, detail.proposal!.version.id, reason), () => "Proposal rejected. No ticket was created.", target)}
                onRetry={() => act("retry", () => api.retry(slug, detail.id), outcome, target)}
                onEscalateInternal={() => act("escalate", () => api.escalateInternal(slug, detail.id), outcome, target)} />
            ) : (
              <div className="h-full bg-canvas px-6 pt-8" role="status" aria-label={loading || selectedId ? "Loading request" : undefined}>
                <div className="mx-auto max-w-[48rem]">
                  {loading || selectedId ? <><div className="anim-skeleton h-7 w-2/3 rounded-md bg-sunken" /><div className="anim-skeleton mt-4 h-40 rounded-xl bg-sunken" /><div className="anim-skeleton mt-4 h-80 rounded-xl bg-sunken" /></>
                    : <p className="text-ui text-fg-muted">No requests in this workspace yet.</p>}
                </div>
              </div>
            )}
          </div>
          {hood && (
            <>
              <div aria-hidden className="fixed inset-0 z-30 bg-fg/30 xl:hidden" onClick={() => setHood(false)} />
              <div className="anim-sheet fixed inset-y-0 right-0 z-40 w-[min(26rem,100vw)] shadow-sheet xl:static xl:z-auto xl:w-[25rem] xl:shrink-0 xl:shadow-none">
                <UnderTheHood detail={detail} workspace={slug} onClose={() => setHood(false)} onCite={cite} />
              </div>
            </>
          )}
        </main>
      </div>

      {passage && <PassageModal passage={passage} onClose={() => setPassage(null)} />}
      {dialog === "login" && <LoginDialog onClose={() => setDialog(null)} onDone={async () => { clearList(); setSelectedId(null); selectedRef.current = null; await loadMeta(); await loadRequests(); }} />}
      {dialog === "ai" && slug && <AiStatusDialog ws={slug} onClose={() => setDialog(null)} />}
      {dialog === "new" && slug && meta && <NewRequestDialog ws={slug} mode={meta.effective_mode} onClose={() => setDialog(null)} onCreated={async (id) => { select(id); await loadRequests(); }} />}
    </div>
  );
}
