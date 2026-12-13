import { test, expect } from "@playwright/test";
import { zipSync, strToU8 } from "fflate";

function workbook() {
  const x = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const r = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const rows = [
    ["Date", "Merchant", "Amount"],
    ["2026-12-13", "Sample Rail", "-25000"],
  ];
  const xml = rows
    .map(
      (row, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        row
          .map(
            (v, j) =>
              '<c r="' +
              String.fromCharCode(65 + j) +
              (i + 1) +
              '" t="inlineStr"><is><t>' +
              v +
              "</t></is></c>"
          )
          .join("") +
        "</row>"
    )
    .join("");
  return Buffer.from(
    zipSync({
      "xl/workbook.xml": strToU8(
        '<workbook xmlns="' +
          x +
          '" xmlns:r="' +
          r +
          '"><sheets><sheet name="Wallet" sheetId="1" r:id="rId1"/></sheets></workbook>'
      ),
      "xl/_rels/workbook.xml.rels": strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' +
          r +
          '/worksheet" Target="worksheets/sheet1.xml"/></Relationships>'
      ),
      "xl/worksheets/sheet1.xml": strToU8(
        '<worksheet xmlns="' +
          x +
          '"><dimension ref="A1:C2"/><sheetData>' +
          xml +
          "</sheetData></worksheet>"
      ),
    })
  );
}
test("xlsx and custom bank columns share one review with duplicate detection", async ({ page }) => {
  await page.goto("./");
  await page.getByRole("button", { name: "Import statements" }).click();
  await page.getByLabel("Choose statements").setInputFiles([
    {
      name: "wallet.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: workbook(),
    },
    {
      name: "other.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "When;Shop;Change\n13/12/2026;Sample Rail;-25000\n13/12/2026;Sample Refund;+5000"
      ),
    },
  ]);
  await expect(page.getByText("Match columns · wallet.xlsx", { exact: false })).toBeVisible();
  const map = page.locator("details").filter({ hasText: "other.csv" });
  for (const [k, v] of [
    ["Date", "0"],
    ["Description", "1"],
    ["Amount", "2"],
  ])
    await map.getByRole("combobox", { name: k, exact: true }).selectOption(v);
  await expect(page.getByText("Possible duplicate", { exact: true })).toBeVisible();
  await expect(page.getByText("2 of 3 selected")).toBeVisible();
  expect(await page.locator("dialog").evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(
    true
  );
  await page.getByText("Import selected (2)").click();
  await expect(page.locator(".transaction")).toHaveCount(2);
});
test("in-app reminder persists, can be dismissed and switched off", async ({ page }) => {
  await page.goto("./");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Notifications").click();
  await expect(page.getByLabel("Web Push")).toBeDisabled();
  await page.getByLabel("Daily reminder").check();
  await page.getByLabel("Local time").fill("00:00");
  await page.getByLabel("Budget alerts", { exact: false }).check();
  await button("Save notifications").click();
  await expect(page.locator(".notice")).toContainText("Time to log");
  await page.reload();
  await button("Dismiss alert").click();
  await expect(page.locator(".notice")).toHaveCount(0);
  await button("Notifications").click();
  await page.getByLabel("Daily reminder").uncheck();
  await button("Save notifications").click();
  await expect(page.locator(".notice")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
test.use({ serviceWorkers: "block" });
test("simulated Google accounts get separate ledgers and 429 leaves local commands available", async ({
  page,
  baseURL,
}) => {
  let account = 1;
  const requests = [],
    sessions = [];
  // This test runs against intercepted synthetic auth, data and function responses.
  await page.context().route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin === new URL(baseURL).origin) return route.continue();
    const headers = {
      "Access-Control-Allow-Origin": new URL(baseURL).origin,
      "Access-Control-Allow-Headers":
        "apikey, authorization, content-type, x-client-info, x-supabase-api-version, prefer, range, range-unit, accept-profile",
      "Access-Control-Allow-Methods": "POST, GET, OPTIONS, PATCH, DELETE",
      "Access-Control-Allow-Credentials": "true",
    };
    if (req.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: {
          ...headers,
          "Access-Control-Allow-Headers":
            req.headers()["access-control-request-headers"] ||
            headers["Access-Control-Allow-Headers"],
        },
      });
    if (url.pathname === "/auth/v1/authorize")
      return route.fulfill({
        contentType: "text/html",
        body: '<meta http-equiv="refresh" content="0; url=' + baseURL + '?code=sample">',
      });
    const id = "00000000-0000-4000-8000-00000000000" + account;
    const user = {
      id,
      email: "sample" + account + "@example.invalid",
      app_metadata: { provider: "google" },
      user_metadata: {},
    };
    if (url.pathname === "/auth/v1/token")
      return route.fulfill({
        headers,
        json: {
          user,
          token_type: "bearer",
          expires_in: 3600,
          access_token: "synthetic",
          refresh_token: "fake",
        },
      });
    if (url.pathname === "/auth/v1/user") return route.fulfill({ headers, json: user });
    if (url.pathname === "/auth/v1/logout") return route.fulfill({ headers, status: 204 });
    if (url.pathname === "/rest/v1/mn_entries") {
      const date = new Date().toLocaleDateString("sv-SE");
      return route.fulfill({
        headers,
        json:
          url.searchParams.get("owner") === "eq." + id
            ? [
                {
                  owner: id,
                  id,
                  day: date,
                  kind: "expense",
                  description: "Account " + account + " item",
                  category: "Other",
                  amount: 7500,
                  created: 1,
                },
              ]
            : [],
      });
    }
    if (url.pathname === "/rest/v1/mn_budgets") return route.fulfill({ headers, json: [] });
    if (url.pathname === "/rest/v1/mn_chats") {
      const param = (k) => url.searchParams.get(k);
      const mine = sessions.filter((c) => param("owner") === "eq." + id && c.owner === id);
      const found = mine.find((c) => "eq." + c.id === param("id"));
      if (req.method() === "GET")
        return route.fulfill({ headers, json: param("id") ? found : mine });
      const body = req.postDataJSON();
      if (req.method() === "POST" && body.owner === id) sessions.push(body);
      else if (req.method() === "PATCH" && found && param("revision") === "eq." + found.revision)
        Object.assign(found, body);
      else return route.fulfill({ headers, status: 409, json: {} });
      return route.fulfill({ headers, json: { id: body.id } });
    }
    if (url.pathname === "/functions/v1/assistant") {
      if (req.postDataJSON().mode === "general" && requests.length < 2) {
        requests.push(req.postDataJSON());
        return route.fulfill({
          headers,
          json: { text: "A rainbow is an arc.", remaining: 4, steps: [] },
        });
      }
      requests.push(req.postDataJSON());
      return route.fulfill({
        headers,
        status: 429,
        json: { limited: "account", remaining: 0, retryAfter: 60 },
      });
    }
    return route.abort();
  });
  await page.goto("./");
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Device").click();
  test.skip(
    !(await button("Sign in with Google").isVisible()),
    "Needs a configured Supabase URL to exercise the intercepted adapter"
  );
  await button("Sign in with Google").click();
  await expect(page.getByText("Account 1 item", { exact: true }).first()).toBeVisible();
  await button("Assistant").click();
  const input = page.getByLabel("Ask the assistant");
  const send = () => button("Send question").click();
  const confirm = page.getByLabel(/contain no private/);
  await input.fill("Cari Account");
  await send();
  await expect(page.locator(".reply")).toContainText("Account 1 item");
  await input.fill("What is a rainbow?");
  const simulated = await page.getByText(/Local simulation/).isVisible();
  await expect(button("Send question")).toBeDisabled();
  await confirm.check();
  await send();
  if (!simulated) {
    await expect(page.locator(".reply").last()).toContainText("A rainbow");
    await input.fill("Why?");
    await page.getByLabel(/Include general context/).check();
    await confirm.check();
    await send();
    await expect(page.locator(".bubble")).toHaveCount(3);
    expect(requests[1].history).toEqual([
      { question: "What is a rainbow?", answer: "A rainbow is an arc." },
    ]);
    expect(JSON.stringify(requests)).not.toContain("Account");
  } else await expect(page.locator(".reply").last()).toContainText("simulasi");
  await input.fill("Demo budget");
  await send();
  await expect(page.getByRole("alert")).toContainText("daily Gemini questions");
  await expect(page.getByText(/Try again after/)).toBeVisible();
  await expect(button("Send question")).toBeDisabled();
  await button("Beli bensin 50 ribu").click();
  await send();
  await expect(button("Review draft")).toBeVisible();
  expect(requests.at(-1)).toEqual({ demo: "budget" });
  expect(sessions.length).toBe(1);
  await button("Close").click();
  await page.reload();
  await button("Assistant").click();
  await expect(button("Review draft")).toHaveCount(1);
  await button("Close").click();
  await button("Cloud").click();
  await button("Sign out").click();
  account = 2;
  await button("Device").click();
  await button("Sign in with Google").click();
  await expect(page.getByText("Account 2 item", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Account 1 item", { exact: true })).toHaveCount(0);
  await button("Assistant").click();
  await button("Chats").click();
  await expect(page.getByText("No saved chats yet.")).toBeVisible();
});
