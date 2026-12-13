import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { preview } from "vite";

test("an update reaches two open tabs without losing a draft or offline access", async ({
  page,
  context,
}) => {
  const html = readFileSync("dist/index.html", "utf8");
  const worker = readFileSync("dist/sw.js", "utf8");
  const version = html.match(/name="mn-version" content="([^"]+)"/)[1];
  let release = version;
  const server = await preview({
    base: "/mn/",
    preview: { host: "127.0.0.1", port: 0 },
    plugins: [
      {
        name: "simulate-mn-release",
        configurePreviewServer(server) {
          server.middlewares.use((req, res, next) => {
            const isWorker = req.url === "/mn/sw.js";
            if (!isWorker && req.url !== "/mn/" && req.url !== "/mn/index.html") return next();
            res.setHeader("Content-Type", isWorker ? "application/javascript" : "text/html");
            res.setHeader("Cache-Control", "no-store");
            // A partial rollout can deliver a new worker before its matching HTML.
            if (!isWorker && release === "partial") return res.end(html);
            res.end((isWorker ? worker : html).replace(version, release));
          });
        },
      },
    ],
  });
  const root = server.resolvedUrls.local[0];
  const update = (p) => p.getByRole("button", { name: "Update now" });
  const meta = (p) => p.locator('meta[name="mn-version"]');
  const other = await context.newPage();
  try {
    await page.goto(root);
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    release = "partial";
    const failed = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
      const worker = registration.installing;
      if (worker) {
        await new Promise((resolve) => {
          const done = () => {
            if (["activated", "redundant"].includes(worker.state)) resolve();
          };
          worker.addEventListener("statechange", done);
          done();
        });
      }
      return (await caches.keys()).filter((name) => name.startsWith("monetary-note-"));
    });
    expect(failed).toEqual(["monetary-note-" + version]);
    release = version;
    await other.goto(root);
    await other.locator(".add").click();
    await other.getByLabel("Description").fill("Lunch draft");
    await other.getByLabel("Amount (IDR)").fill("42000");
    await expect(update(page)).toHaveCount(0);
    release = "test-next-release";
    await other.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(update(page)).toBeVisible({ timeout: 12000 });
    await expect(meta(page)).toHaveAttribute("content", version);
    await expect(other.getByLabel("Description")).toHaveValue("Lunch draft");
    await expect(other.getByText("Update now")).toHaveCount(0);
    await update(page).click();
    await expect(meta(page)).toHaveAttribute("content", release);
    await expect(page.getByRole("heading", { name: "Cash flow" })).toBeVisible();
    await expect(update(page)).toHaveCount(0);
    await expect(other.getByLabel("Amount (IDR)")).toHaveValue("42000");
    await other.getByText("Save transaction").click();
    await expect(other.locator(".transaction")).toHaveCount(1);
    await expect(update(other)).toBeVisible();
    await page.getByRole("button", { name: "Assistant", exact: true }).click();
    await page.getByLabel("Ask the assistant").fill("Draft reminder");
    release = "second-release";
    await page.bringToFront();
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForFunction(
      async (v) =>
        (await caches.keys()).includes("monetary-note-" + v) &&
        !(await navigator.serviceWorker.getRegistration()).installing,
      release
    );
    await expect(page.getByLabel("Ask the assistant")).toHaveValue("Draft reminder");
    await expect(page.getByText("Update now")).toHaveCount(0);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(update(page)).toBeVisible();
  } finally {
    await server.close();
  }
  await other.reload();
  await expect(meta(other)).toHaveAttribute("content", release);
  await expect(other.locator(".transaction")).toContainText("Lunch draft");
  await expect(update(other)).toHaveCount(0);
});
