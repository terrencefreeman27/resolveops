// Browser checks for the standalone (no-backend) demo build.
// Usage: VITE_STANDALONE_DEMO=true npm run build && npx vite preview --port 4173 &  then  npm run e2e:demo
import { chromium } from "playwright-core";
import { mkdir, readFile } from "node:fs/promises";

const BASE = process.env.BASE ?? "http://localhost:4173";
const OUT = process.env.OUT; // set to a directory to keep screenshots
if (OUT) await mkdir(OUT, { recursive: true });
const seed = JSON.parse(await readFile(new URL("../src/demo/seed.json", import.meta.url)));
const northstar = seed.workspaces.northstar.requests, lumen = seed.workspaces.lumen.requests;

let failed = 0, total = 0;
const check = (name, ok, detail = "") => { total++; if (!ok) failed++; console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail && !ok ? `  (${detail})` : ""}`); };

/** Horizontal overflow, text under 12px and text under 4.5:1 for everything currently visible. */
const audit = (page) => page.evaluate(() => {
  const cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (c) => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); const [r, g, b, a] = cv.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]));
  const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const small = [], faint = [];
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const el = walk.currentNode.parentElement, text = walk.currentNode.textContent.trim();
    if (!text || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || el.closest(".sr-only, option, :disabled")) continue;
    const cs = getComputedStyle(el);
    if (parseFloat(cs.fontSize) < 12) small.push(`${cs.fontSize} ${text.slice(0, 30)}`);
    const layers = [];
    for (let n = el; n; n = n.parentElement) layers.push(rgba(getComputedStyle(n).backgroundColor));
    const bg = layers.reverse().reduce((acc, l) => over(l, acc), [255, 255, 255]);
    const a = lum(over(rgba(cs.color), bg)), b = lum(bg);
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    if (ratio < 4.5) faint.push(`${ratio.toFixed(2)} ${text.slice(0, 30)}`);
  }
  const wide = [...document.querySelectorAll("body *")].filter((e) => e.checkVisibility() && !e.closest(".sr-only, [role=region]") && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.outerHTML.slice(0, 80));
  return { overflow: Math.max(document.documentElement.scrollWidth - innerWidth, wide.length ? 1 : 0), wide: wide.slice(0, 2), small, faint };
});
const checkLayout = async (page, name) => {
  await page.waitForTimeout(250); // settle entrance animation
  if (OUT) await page.screenshot({ path: `${OUT}/${name}.png` });
  const r = await audit(page);
  check(`${name}: no overflow, text >= 12px, contrast >= 4.5:1`, r.overflow <= 0 && !r.small.length && !r.faint.length, JSON.stringify(r).slice(0, 500));
};

const browser = await chromium.launch();
const problems = [];
async function open(width, height, hash = "") {
  const ctx = await browser.newContext({ viewport: { width, height }, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  page.on("request", (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith("data:") || r.url().includes("/api")) problems.push(`network ${r.url()}`); });
  await page.goto(`${BASE}/${hash}`);
  return page;
}
const t = (page, id) => page.getByTestId(id);
const row = (page, key) => page.locator(`[data-testid=inbox-row][data-scenario=${key}]`);
const reply = (list, key) => list.find((r) => r.scenario_key === key).proposal.version.content.draft_reply;
const openRow = async (page, list, key) => { await row(page, key).click(); await page.getByRole("heading", { name: list.find((r) => r.scenario_key === key).subject }).waitFor(); await page.waitForFunction((s) => document.querySelector("[data-testid=draft-reply]")?.textContent === s, reply(list, key)); };

try {
  const p = await open(1440, 900);
  await t(p, "draft-reply").waitFor();
  check("default load: Northstar, first request drafted, inspector closed", await t(p, "workspace-northstar").getAttribute("aria-pressed") === "true"
    && await t(p, "draft-reply").textContent() === reply(northstar, "access_reporting_after_upgrade") && await t(p, "hood").count() === 0 && await t(p, "hood-toggle").getAttribute("aria-pressed") === "false");
  check("all six Northstar requests need review", await t(p, "inbox-row").count() === 6 && await t(p, "inbox").getByText("Needs review").count() === 6);
  check("no sign-in or setup in the hosted demo", await t(p, "account-menu").count() === 0 && (await t(p, "mode-banner").innerText()) === "Demo mode · Sample data · No sign-in");
  await checkLayout(p, "1440-inbox");

  // Every seeded request in both companies shows the captured proposal, in plain English.
  for (const [slug, list] of [["northstar", northstar], ["lumen", lumen]]) {
    if (slug === "lumen") await t(p, "workspace-lumen").click();
    for (const r of list) {
      await openRow(p, list, r.scenario_key);
      const text = await p.locator("main:visible").innerText();
      const c = r.proposal.version.content;
      const jargon = text.match(/\b[a-z]+_[a-z_]+\b|\{"|undefined|null|\{[a-z]/);
      check(`${slug}/${r.scenario_key}: seeded message, reply, ${c.next_action}; no raw keys`, text.includes(r.body) && (await t(p, "recommendation").innerText()).toLowerCase().includes(c.next_action)
        && await t(p, "citation").count() === c.citations.length && !jargon, String(jargon));
    }
  }
  await openRow(p, lumen, "downgrade_timing_conflict");
  check("downgrade guard callout", (await t(p, "evidence-check").innerText()).includes("Automatically escalated: two current policy documents disagree on when a downgrade takes effect. A reviewer can't change this back to Resolve.")
    && (await t(p, "draft-reply").innerText()).includes("a specialist on our team is confirming the details") && (await t(p, "recommendation").innerText()) === "Recommend: Escalate to Billing Operations");
  await checkLayout(p, "1440-guard");
  await t(p, "edit").click();
  await p.getByText("Change the recommendation or ticket").click();
  check("reviewer can't change a guarded escalation back to Resolve", await p.getByLabel("Next action").locator("option[value=resolve]").evaluate((o) => o.disabled));
  await p.getByLabel("Next action").locator("option[value=resolve]").evaluate((o) => { o.disabled = false; }); // the rule must hold without the UI's help
  await p.getByLabel("Next action").selectOption("resolve");
  await p.getByRole("button", { name: "Save as new version" }).click();
  await t(p, "error").waitFor();
  check("the rule itself refuses it too", (await t(p, "error").innerText()).includes("cannot be resolved with a confident answer") && (await t(p, "proposal-version").count()) === 1);
  await t(p, "error").getByRole("button", { name: "Dismiss error" }).click();
  await p.getByRole("button", { name: "Cancel" }).click();
  await openRow(p, lumen, "peppol_einvoicing");
  check("Peppol guard callout", (await t(p, "evidence-check").innerText()).includes("Automatically escalated: no policy document covers Peppol e-invoicing."));

  // Same message, two companies.
  await openRow(p, lumen, "billing_charged_twice");
  await t(p, "compare-switch").click();
  await p.waitForFunction((s) => document.querySelector("[data-testid=draft-reply]")?.textContent === s, reply(northstar, "billing_charged_twice"));
  check("switching company keeps the scenario and changes the answer", (await t(p, "recommendation").innerText()) === "Recommend: Clarify" && (await t(p, "ticket-action").innerText()) === "No ticket needed.");

  // Source passage.
  await openRow(p, northstar, "access_reporting_after_upgrade");
  await t(p, "citation").first().click();
  check("source opens the quoted passage", (await t(p, "passage-text").innerText()).includes("Upgrading a plan does not change existing users' roles."));
  await checkLayout(p, "1440-passage");
  await p.keyboard.press("Escape");

  // Edit, approve, approve again.
  await t(p, "edit").click();
  await p.getByLabel("Draft customer reply").fill(`${reply(northstar, "access_reporting_after_upgrade")}\n\nEdited.`);
  await p.getByRole("button", { name: "Save as new version" }).click();
  await p.getByText("Edited: version 2 needs approval").waitFor();
  check("editing creates version 2", (await t(p, "proposal-version").innerText()) === "Version 2 of 2");
  await t(p, "hood-toggle").click();
  await t(p, "approve").click();
  await t(p, "completed-banner").waitFor();
  check("approval creates one ticket", (await t(p, "completed-banner").innerText()).includes("Ticket NS-1001 created") && (await t(p, "ticket-status").innerText()) === "Ticket NS-1001 created");
  check("focus moves to the outcome", await p.evaluate(() => document.activeElement?.dataset.testid === "completed-banner"));
  await t(p, "approve-again").click();
  await p.getByText("Already approved. Still 1 ticket, no duplicate created.").waitFor();
  const log = await t(p, "audit").innerText();
  check("audit trail: processed, edited, approved, ticket, duplicate ignored", ["Processed", "Edited: version 2", "Approved version 2", "Ticket NS-1001 created", "Duplicate approval ignored"].every((s) => log.includes(s)), log);
  check("trace shows all seven steps completed", (await t(p, "trace").locator("li[data-state=done]").count()) === 7);
  await checkLayout(p, "1440-hood-approved");
  await p.reload();
  await t(p, "completed-banner").waitFor();
  check("state survives a reload", (await t(p, "completed-banner").innerText()).includes("NS-1001"));

  // Reject (no reason), escalate label, no-ticket approval.
  await openRow(p, northstar, "billing_charged_twice");
  check("no-ticket request says Approve draft", (await t(p, "approve").innerText()) === "Approve draft");
  await t(p, "reject").click();
  await p.getByRole("button", { name: "Reject proposal" }).click();
  await t(p, "rejected-banner").waitFor();
  check("reject creates nothing", (await row(p, "billing_charged_twice").innerText()).includes("Rejected") && (await t(p, "rejected-banner").innerText()).includes("Nothing was sent or created"));
  await t(p, "reprocess-request").click();
  await t(p, "approve").waitFor();
  check("a rejected request can be drafted again", (await t(p, "proposal-version").innerText()) === "Version 1 of 1");
  await openRow(p, northstar, "connector_outage");
  await t(p, "approve").click();
  await t(p, "completed-banner").waitFor();
  check("approved escalation reads Escalated", (await row(p, "connector_outage").innerText()).includes("Escalated") && (await t(p, "completed-banner").innerText()).includes("NS-1002"));

  // How It Works, history and state.
  await t(p, "open-how").click();
  await t(p, "how").waitFor();
  check("How It Works sets the deep link", p.url().endsWith("#how-it-works"));
  await checkLayout(p, "1440-how");
  await t(p, "copy-command").click();
  check("Copy button works", (await p.evaluate(() => navigator.clipboard.readText())) === "docker compose up -d --build");
  await t(p, "for-engineers").scrollIntoViewIfNeeded();
  await checkLayout(p, "1440-how-engineers");
  await p.goBack();
  await t(p, "completed-banner").waitFor();
  check("back returns to the same request", (await t(p, "completed-banner").innerText()).includes("NS-1002"));
  await p.goForward();
  await t(p, "how").waitFor();
  await p.goBack();

  // Reset.
  await t(p, "intro-banner").getByRole("button").click();
  await t(p, "reset-demo").click();
  await t(p, "notice").waitFor();
  await p.waitForFunction((s) => document.querySelector("[data-testid=draft-reply]")?.textContent === s, reply(northstar, "access_reporting_after_upgrade"));
  check("reset restores the initial state", await t(p, "inbox").getByText("Needs review").count() === 6 && await t(p, "intro-banner").isVisible()
    && (await t(p, "proposal-version").innerText()) === "Version 1 of 1" && await t(p, "approve").isVisible());

  // Keyboard: every focused control has a visible ring.
  const rings = [];
  await p.locator("body").click({ position: { x: 1, y: 1 } });
  for (let i = 0; i < 25; i++) {
    await p.keyboard.press("Tab");
    await p.waitForTimeout(200);
    const r = await p.evaluate(() => { const e = document.activeElement; const s = getComputedStyle(e); return e === document.body ? "ok" : s.outlineStyle === "solid" && parseFloat(s.outlineWidth) >= 2 ? "ok" : e.outerHTML.slice(0, 80); });
    if (r !== "ok") rings.push(r);
  }
  check("visible 2px focus ring on every control reached by Tab", !rings.length, rings.join(" | "));

  // Phone.
  const m = await open(390, 844);
  await t(m, "inbox-row").first().waitFor();
  await checkLayout(m, "390-inbox");
  await row(m, "access_reporting_after_upgrade").click();
  await t(m, "draft-reply").waitFor();
  await checkLayout(m, "390-request");
  await t(m, "ticket-action").scrollIntoViewIfNeeded();
  await checkLayout(m, "390-request-ticket");
  await t(m, "hood-toggle").click();
  await checkLayout(m, "390-hood");
  await m.keyboard.press("Escape");
  await t(m, "back-to-inbox").click();
  await t(m, "workspace-lumen").click();
  await row(m, "downgrade_timing_conflict").click();
  await t(m, "evidence-check").waitFor();
  await checkLayout(m, "390-guard");
  const mh = await open(390, 844, "#how-it-works");
  await t(mh, "how").waitFor();
  await checkLayout(mh, "390-how");
  await t(mh, "guarantees").scrollIntoViewIfNeeded();
  await checkLayout(mh, "390-how-engineers");
  for (const w of [768, 1024]) { const x = await open(w, 800); await t(x, "inbox-row").first().waitFor(); await checkLayout(x, `${w}-inbox`); }
} catch (e) {
  check("flow completed without exceptions", false, String(e).slice(0, 600));
} finally {
  check("no console errors and no network calls beyond static files", !problems.length, problems.slice(0, 3).join(" | "));
  await browser.close();
  console.log(`\n${total - failed}/${total} checks passed`);
  process.exit(failed ? 1 : 0);
}
