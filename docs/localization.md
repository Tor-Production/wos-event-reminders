# Dashboard localization

[R02 / #9](https://github.com/Tor-Production/wos-event-reminders/issues/9) adds a browser-side catalog. The dashboard starts in English. It does not read browser preferences, store a selection or send a locale to the Worker. D1 migration: none.

## Where the text lives

Each file in [public/locales](../public/locales) exports a flat object of plain strings. [en.js](../public/locales/en.js) defines the complete key set and English defaults. `zh-CN.js`, `de.js`, `es.js`, `ru.js` and `uk.js` provide Simplified Chinese, German, Spanish, Russian and Ukrainian. [i18n.js](../public/i18n.js) registers the modules, resolves messages and applies them to the page.

| Key prefix | Dashboard surface |
| --- | --- |
| `page`, `login`, `common` | Document title and description, branding, sign-in, header actions and empty value marker |
| `summary`, `schedule` | Summary cards, schedule, type badges, occurrence descriptions, event actions and empty states |
| `archive` | Navigation and count, archive reasons, restore and delete actions, confirmations |
| `history` | Table headers, accessible type descriptions, delivery labels and empty history |
| `dialog`, `preview` | Add, edit, copy and restore forms, guidance, preview controls and loading states |
| `toast`, `error`, `api` | Action outcomes, request failures and known Worker errors |

## Lookup and rendering

`localizeDashboard(document, locale)` sets `<html lang>`, translates the static shell and returns the same lookup function used by dynamic renderers. The application calls it once with the default `en`. Call `createTranslator(locale)` for a lookup independent of the DOM.

```js
const t = createTranslator("uk");
t("schedule.copy");                         // "Копіювати"
t("archive.count", { count: 0 });           // "Архів (0)"
t("summary.lastSent", { name, time });      // time is already formatted
```

An unsupported locale resolves to English. For a missing, blank or non-string translation, the lookup tries the English entry for that key. A key absent from English too appears as its identifier, so the rest of the page remains usable. Named placeholders such as `{count}` can move within a translation. Values are inserted once as plain text. A missing argument leaves its placeholder visible.

## Adding or editing a message

1. Choose a stable `section.meaning` key in English. Keep the key when wording changes. Give different meanings separate keys, such as `archive.open` for navigation and `schedule.archive` for an action.
2. Translate the complete phrase in all six files. Use one double-quoted entry per line, keep the same placeholder names and preserve technical identifiers. Do not insert HTML or concatenate translated fragments.
3. In [index.html](../public/index.html), keep the English initial text in sync with the catalog. Put `data-i18n` on a text-only element. Wrap a label's text in a span when the label also contains a control. Use `data-i18n-aria-label` for accessible names and `data-i18n-content` for the meta description.
4. In JavaScript, call `t(key, values)` and write to `textContent` or a text attribute. Pass the translator to the reminder dialog helper. The English text of an `api.*` entry matches the Worker's wire message exactly. `translateApiError` maps known messages and the Discord status prefix for display. Raw provider details and unrecognized diagnostics pass through.
5. Refresh the short content hashes and run the checks below. The script updates imports from the locale modules through the HTML entry point. It uses the first 12 hex characters of the SHA-256 digest after normalizing line endings to LF.

```sh
node scripts/update-dashboard-hashes.mjs
npm test
node --check src/index.js
node --check public/app.js
node --check public/i18n.js
node --check public/reminder-copy.js
git diff --check
```

The [archive layout test](../test/archive-layout.test.mjs) runs with `npm test` when Chrome or Chromium is installed. Set `CHROME_PATH` to the browser executable if auto-detection skips it. Playwright Core uses a temporary profile and fixture responses for every API request. To check an uploaded build, set `ARCHIVE_PREVIEW_URL` to the staging version origin without a trailing slash and run `node --test test/archive-layout.test.mjs`. Only static assets come from staging.

## Compatibility and review

- A future language selection (R03) can supply the locale at startup. Reapply dynamic data after translating the static shell, since counters, form labels and preview text change after startup.
- Dates still use the existing `en-GB` formatter in UTC (R04). Status and schedule keys supply display text only. Keep the API values, CSS classes, comparisons, control values and saved ` (Copy)` suffix unchanged.
- Event names, user messages and the canonical reminder preview are data. Preserve the Worker's response verbatim. Reminder language (R05) belongs to the reminder independently of the dashboard. The installation manifest remains static.
- For local review of another catalog, supply a locale in a temporary local copy of the call to `localizeDashboard` in `app.js`. Keep the checked-in call in English. Use fixture data and check narrow layouts, accessible names, sign-in failures, both schedule types, copy and restore guidance, archive confirmations, delivery history, empty states and request errors. Dismiss confirmations and leave both test-send actions untouched.
- Follow the [isolated preview guide](staging-preview.md) and [release gates](DEPLOYMENT.md) before merge. Local checks alone do not complete preview approval.
