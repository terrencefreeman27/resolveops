// Shared UI steps for the browser checks.

/** Open a seeded request by scenario. Visitors have it drafted already; reviewers draft their own copy of the example. */
export async function runScenario(page, key) {
  const back = page.getByTestId("back-to-inbox");
  if (await back.isVisible()) await back.click(); // small screens show the list or the request
  const row = page.locator(`[data-testid=inbox-row][data-scenario=${key}]`).last(); // examples come after the queue
  await row.click();
  const subject = await row.locator("> span").nth(1).innerText();
  await page.getByTestId("request-pane").getByRole("heading", { name: subject }).waitFor();
  if (await page.getByTestId("run-workflow").count()) await page.getByTestId("run-workflow").click();
  await page.getByTestId("proposal").waitFor();
}
/** Dashboard, setup, AI status, sign-in and New request live in the workspace menu. */
export async function menu(page, testId) {
  await page.getByTestId("account-menu").click();
  await page.getByTestId("account-panel").getByTestId(testId).click();
}
/** Id of the caller's latest copy of a seeded request. */
export const latestId = (page, ws, key) => page.evaluate(async ([ws, key]) => {
  const d = await (await fetch(`/api/w/${ws}/requests`)).json();
  return d.requests.filter((x) => !x.is_template && x.scenario_key === key).sort((a, b) => b.received_at.localeCompare(a.received_at))[0]?.id;
}, [ws, key]);
