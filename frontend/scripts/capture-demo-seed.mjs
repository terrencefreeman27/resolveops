// Regenerates src/demo/seed.json, the data behind the standalone (no-backend) demo.
//
// Nothing in that file is written by hand: this script opens a visitor session on a freshly seeded
// ResolveOps API running with AI_MODE=demo, processes every request seeded by backend/app/seed/, and
// saves the responses together with the documentation passages they refer to.
//
// Usage: API=http://localhost:8000 node scripts/capture-demo-seed.mjs
// Run it right after a fresh seed: the data is relative to seed time ("upgraded yesterday").
import { writeFile } from "node:fs/promises";

const API = process.env.API ?? "http://localhost:8000";
let cookie = "";
async function call(method, path) {
  const res = await fetch(API + path, { method, headers: { "X-ResolveOps": "1", cookie } });
  const set = res.headers.getSetCookie();
  if (set.length) cookie = set.map((c) => c.split(";")[0]).join("; ");
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

await call("POST", "/api/demo/session");
const meta = await call("GET", "/api/meta");
if (meta.mode !== "demo") throw new Error("Capture from a server running AI_MODE=demo.");

const seed = { captured_at: "", meta, workspaces: {} };
for (const { slug } of meta.workspaces) {
  const w = `/api/w/${slug}`;
  const { requests: templates } = await call("GET", `${w}/requests`);
  const requests = [];
  for (const t of templates.filter((r) => r.is_template)) {
    const d = await call("POST", `${w}/requests/${t.id}/run`);
    if (d.state !== "awaiting_review") throw new Error(`${slug}/${t.scenario_key} ended in ${d.state}: ${d.state_reason}`);
    requests.push({ ...d, received_at: t.received_at });
  }
  // Every passage the UI can open: cited, conflicting, or returned by a search for one of these requests.
  const ids = new Set(requests.flatMap((d) => {
    const c = d.proposal.version.content;
    return [
      ...c.citations.map((x) => x.chunk_id),
      ...c.evidence_check.conflicts.flatMap((x) => x.values.map((v) => v.chunk_id)),
      ...d.timeline.flatMap((e) => (e.summary?.result?.passages ?? []).map((p) => p.chunk_id)),
    ];
  }));
  const documents = {};
  const passages = {};
  for (const id of ids) {
    const { document_content, ...p } = await call("GET", `${w}/chunks/${id}`);
    documents[p.doc_slug] = document_content;
    passages[id] = p;
  }
  seed.workspaces[slug] = { requests, documents, passages };
}
seed.captured_at = new Date().toISOString();

const out = new URL("../src/demo/seed.json", import.meta.url);
await writeFile(out, JSON.stringify(seed, null, 1) + "\n");
console.log(Object.entries(seed.workspaces).map(([s, w]) => `${s}: ${w.requests.length} requests, ${Object.keys(w.passages).length} passages`).join("\n"));
