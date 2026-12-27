import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { catalogs, createTranslator, localizeDashboard, translateApiError } from "../public/i18n.js";
import { createReminderDialogState } from "../public/reminder-copy.js";

const { en } = catalogs;
const read = (file) => readFile(new URL("../public/" + file, import.meta.url), "utf8");
const html = await read("index.html");
const app = await read("app.js");
const copy = await read("reminder-copy.js");
const i18n = await read("i18n.js");
const keys = Object.keys(en);
const placeholders = (value) => (value.match(/\{\w+\}/g) ?? []).sort();

test("all six catalogs have unique, complete messages and matching named placeholders", async () => {
  assert.deepEqual(Object.keys(catalogs).sort(), ["de", "en", "es", "ru", "uk", "zh-CN"]);
  for (const [locale, catalog] of Object.entries(catalogs)) {
    const source = await read("locales/" + locale + ".js");
    const declared = [...source.matchAll(/^\s*"([^"]+)":/gm)].map((match) => match[1]);
    assert.deepEqual(declared.sort(), [...keys].sort(), locale);
    assert.deepEqual(Object.keys(catalog).sort(), [...keys].sort(), locale);
    for (const key of keys) {
      const value = catalog[key];
      assert.match(key, /^[a-z]+\.[a-z][a-zA-Z]+$/);
      assert.ok(typeof value === "string" && value.trim(), locale + " " + key);
      assert.deepEqual(placeholders(value), placeholders(en[key]), locale + " " + key);
    }
  }
});

test("unsupported locales and missing or blank messages fall back to English per key", () => {
  for (const locale of [undefined, "fr", "__proto__", "toString"]) {
    assert.equal(createTranslator(locale)("login.open"), "Open dashboard");
  }
  const t = createTranslator("uk");
  const saved = catalogs.uk["archive.count"];
  try {
    delete catalogs.uk["archive.count"];
    assert.equal(t("archive.count", { count: 0 }), "Archive (0)");
    catalogs.uk["archive.count"] = " ";
    assert.equal(t("archive.count", { count: 3 }), "Archive (3)");
    assert.equal(t("login.open"), catalogs.uk["login.open"]);
  } finally {
    catalogs.uk["archive.count"] = saved;
  }
  for (const key of ["missing.key", "constructor", "__proto__"]) assert.equal(t(key), key);
});

test("interpolation is single-pass, preserves zero and never interprets the supplied text", () => {
  const t = createTranslator();
  const name = "<b>$& {time} «熊»</b>";
  assert.equal(t("summary.lastSent", { name, time: "15:30 UTC" }), name + " · 15:30 UTC");
  assert.equal(t("schedule.reminder", { minutes: 0 }), "Reminder 0 min before");
  assert.equal(t("archive.count"), "Archive ({count})");
  assert.equal(createTranslator("zh-CN")("archive.count", { count: 5 }), "归档（5）");
});

test("the HTML shell has keyed English defaults, including labels and metadata", () => {
  for (const [, tag, content] of html.matchAll(/(<[^>]+>)([^<]+)/g)) {
    const text = content.trim();
    if (!text || text === "×") continue;
    const key = tag.match(/ data-i18n="([^"]+)"/)?.[1];
    assert.equal(en[key], text, tag);
  }
  for (const [, tag] of html.matchAll(/(<[^>]+>)/g)) {
    for (const attr of ["aria-label", "title", "placeholder", "alt", "content"]) {
      if (attr === "content" && !tag.includes('name="description"')) continue;
      const value = tag.match(new RegExp(' ' + attr + '="([^"]+)"'))?.[1];
      if (!value) continue;
      const key = tag.match(new RegExp(' data-i18n-' + attr + '="([^"]+)"'))?.[1];
      assert.equal(en[key], value, tag);
    }
  }
  // Assigning textContent to a parent would remove the form controls it contains.
  assert.doesNotMatch(html, / data-i18n="[^"]+"[^>]*>[^<]*<[a-z]/i);
});

test("localizing the page sets its language, plain text, metadata and accessible labels", () => {
  for (const locale of [...Object.keys(catalogs), "unsupported"]) {
    const text = { dataset: { i18n: "page.heading" } };
    const meta = { dataset: { i18nContent: "page.description" } };
    const close = {
      dataset: { i18nAriaLabel: "dialog.close" },
      setAttribute(name, value) { this[name] = value; },
    };
    const nodes = {
      "[data-i18n]": [text],
      "[data-i18n-aria-label]": [close],
      "meta[data-i18n-content]": [meta],
    };
    const root = { documentElement: {}, querySelectorAll: (selector) => nodes[selector] };
    const t = localizeDashboard(root, locale);
    const expected = catalogs[locale] ?? en;
    assert.equal(root.documentElement.lang, locale === "unsupported" ? "en" : locale);
    assert.equal(text.textContent, expected["page.heading"]);
    assert.equal(meta.content, expected["page.description"]);
    assert.equal(close["aria-label"], expected["dialog.close"]);
    assert.equal(t("toast.copied"), expected["toast.copied"]);
  }
});

test("dialog localization leaves the copy contract, form values and reminder content intact", () => {
  const source = {
    id: 42, name: "Bear {name}", schedule_type: "one_time", anchor_date: "2020-01-01",
    start_time_utc: "12:00", message: "Discord: $& <b>冰</b>", enabled: false,
  };
  const now = Date.UTC(2026, 0, 1);
  for (const [locale, catalog] of Object.entries(catalogs)) {
    const t = createTranslator(locale);
    const draft = createReminderDialogState(source, "copy", now, t);
    assert.equal(draft.title, catalog["dialog.copy"]);
    assert.equal(draft.saveLabel, catalog["dialog.saveCopy"]);
    assert.equal(draft.guidance, catalog["dialog.copyExpired"]);
    assert.equal(draft.values.name, "Bear {name} (Copy)");
    assert.equal(draft.values.message, source.message);
    assert.equal(draft.values.schedule_type, "one_time");
    assert.equal(draft.values.enabled, false);
    const restore = createReminderDialogState(source, "restore", now, t);
    assert.equal(restore.guidance, catalog["dialog.restoreExpired"]);
    assert.equal(restore.id, source.id);
    assert.equal(restore.values.enabled, true);
    assert.equal(createReminderDialogState(source, "save", now, t).title, catalog["dialog.edit"]);
    assert.equal(createReminderDialogState(null, "save", now, t).title, catalog["dialog.add"]);
  }
});

test("dashboard translates the Worker's English errors without translating provider details", async () => {
  const worker = await read("../src/index.js");
  const literal = /(?:error: |validationError\(|throw new Error\(|error\.message : )"([^"]+)"/g;
  const errors = Array.from(worker.matchAll(literal), (match) => match[1]);
  const apiKeys = keys.filter((key) => key.startsWith("api."));
  assert.deepEqual(new Set(errors), new Set(apiKeys.map((key) => en[key])));
  const t = createTranslator("de");
  for (const key of apiKeys) assert.equal(translateApiError(en[key], t), catalogs.de[key]);
  const detail = "raw $& {status}\n<body>";
  assert.equal(translateApiError("Discord returned 503: " + detail, t),
    t("error.discord", { status: 503, detail }));
  assert.equal(translateApiError(detail, t), detail);
});

test("all dashboard keys resolve and the English catalog has no obsolete UI entries", () => {
  const referenced = new Set([
    ...Array.from(html.matchAll(/ data-i18n(?:-aria-label|-content)?="([^"]+)"/g), (m) => m[1]),
    ...Array.from((app + copy + i18n).matchAll(/"([a-z]+\.[a-zA-Z]+)"/g), (m) => m[1]),
  ]);
  assert.deepEqual(referenced, new Set(keys.filter((key) => !key.startsWith("api."))));
  assert.doesNotMatch(app + copy + i18n, /innerHTML|insertAdjacentHTML/);
});

test("all browser imports include current content hashes, including the six catalogs", async () => {
  for (const file of ["app.js", "reminder-copy.js", "i18n.js"]) {
    const source = await read(file);
    for (const [, specifier] of source.matchAll(/from "([^"]+)"/g)) {
      const [target, hash] = specifier.split("?v=");
      const content = (await read(target)).replace(/\r\n/g, "\n");
      const expected = createHash("sha256").update(content).digest("hex").slice(0, 12);
      assert.equal(hash, expected, file + " → " + target);
    }
  }
});
