import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";

const executablePath = process.env.CHROME_PATH || [
  chromium.executablePath(),
  "/usr/bin/chromium",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].find(existsSync);

test("100-character archive names wrap within their columns and keep all actions in view", async (t) => {
  if (!executablePath) return t.skip("Set CHROME_PATH to a Chrome or Chromium executable");

  const longName = "TestOneTim".repeat(10);
  const names = ["Short event", longName, longName.slice(0, 93) + " (Copy)"];
  const events = names.map((name, id) => ({
    id, name, message: "Example reminder", schedule_type: "recurring", interval_days: 2,
    archived_at: "2026-08-25T08:00:00Z", next_start_at: "2026-08-26T15:00:00Z",
  }));
  const responses = {
    "/api/session": { authenticated: true },
    "/api/reminders": { events: [] },
    "/api/archive": { events },
    "/api/deliveries": { deliveries: [{
      event_name: longName, schedule_type: "recurring", status: "sent",
      sent_at: "2026-08-24T14:50:00Z",
    }] },
  };

  const browser = await chromium.launch({ executablePath });
  t.after(() => browser.close());
  const page = await browser.newPage({ serviceWorkers: "block" });
  const origin = process.env.ARCHIVE_PREVIEW_URL || "https://archive.test";
  if (process.env.ARCHIVE_PREVIEW_URL) {
    assert.match(origin, /^https:\/\/[a-f0-9]{8}-wos-event-reminders-staging\.[\w-]+\.workers\.dev$/);
  }
  // Even against a version URL only static assets may go over the network.
  await page.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== "GET" || url.origin !== origin) return route.abort();
    if (url.pathname.startsWith("/api/")) {
      const json = responses[url.pathname];
      return json ? route.fulfill({ json }) : route.abort();
    }
    if (process.env.ARCHIVE_PREVIEW_URL) return route.continue();
    const file = url.pathname === "/" ? "/index.html" : url.pathname;
    return route.fulfill({ path: fileURLToPath(new URL("../public" + file, import.meta.url)) });
  });
  await page.goto(origin);
  await page.getByRole("button", { name: "Archive (3)", exact: true }).click();
  const cards = page.locator("#archive-list .event-card");
  assert.equal(await cards.count(), names.length);

  for (const width of [320, 390, 560, 561, 768, 820, 821, 929, 1280]) {
    await page.setViewportSize({ width, height: 840 });
    const measurements = await cards.evaluateAll((items) => items.map((card) => {
      const title = card.querySelector(".event-name");
      const actions = [...card.querySelectorAll("button")];
      return {
        text: title.innerText,
        titleFits: title.scrollWidth <= title.clientWidth && title.scrollHeight <= title.clientHeight,
        actionsInView: actions.filter((button) => {
          const rect = button.getBoundingClientRect();
          return rect.width > 0 && rect.left >= 0 && rect.right <= document.documentElement.clientWidth;
        }).map((button) => button.textContent),
      };
    }));
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(pageWidth <= width, `Archive width ${pageWidth}px exceeds ${width}px`);
    const lastDeliveryFits = await page.locator("#last-delivery").evaluate((label, name) => {
      const card = label.parentElement;
      return label.innerText.includes(name) && card.scrollWidth <= card.clientWidth;
    }, longName);
    assert.ok(lastDeliveryFits, `Last delivery at ${width}px`);
    for (const [i, row] of measurements.entries()) {
      const context = `card ${i + 1} at ${width}px`;
      assert.ok(row.text.includes(names[i]), context);
      assert.ok(row.titleFits, context);
      assert.deepEqual(row.actionsInView, ["Restore", "Delete permanently"], context);
    }
  }
});
