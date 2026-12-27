import en from "./locales/en.js?v=4cc888a97e8d";
import zhCN from "./locales/zh-CN.js?v=06d9bd6a8fa7";
import de from "./locales/de.js?v=ce4edd2ac59c";
import es from "./locales/es.js?v=dd4cda5933d3";
import ru from "./locales/ru.js?v=de423f50d372";
import uk from "./locales/uk.js?v=2b0a9410cba7";

export const catalogs = Object.freeze({ en, "zh-CN": zhCN, de, es, ru, uk });

function message(catalog, key) {
  const value = Object.hasOwn(catalog, key) && catalog[key];
  return typeof value === "string" && value.trim() ? value : undefined;
}

export function createTranslator(locale = "en") {
  const catalog = Object.hasOwn(catalogs, locale) ? catalogs[locale] : en;
  return (key, values = {}) => {
    const template = message(catalog, key) ?? message(en, key) ?? key;
    return template.replace(/\{(\w+)\}/g, (token, name) =>
      Object.hasOwn(values, name) ? String(values[name]) : token);
  };
}

export function localizeDashboard(root, locale = "en") {
  root.documentElement.lang = Object.hasOwn(catalogs, locale) ? locale : "en";
  const t = createTranslator(root.documentElement.lang);
  for (const node of root.querySelectorAll("[data-i18n]")) {
    node.textContent = t(node.dataset.i18n);
  }
  for (const node of root.querySelectorAll("[data-i18n-aria-label]")) {
    node.setAttribute("aria-label", t(node.dataset.i18nAriaLabel));
  }
  for (const node of root.querySelectorAll("meta[data-i18n-content]")) {
    node.content = t(node.dataset.i18nContent);
  }
  return t;
}

// The Worker exposes English messages, without error codes. Match only known
// responses and leave provider details and other diagnostics intact.
const apiKeys = new Map(Object.entries(en)
  .filter(([key]) => key.startsWith("api."))
  .map(([key, text]) => [text, key]));

export function translateApiError(text, t) {
  const key = apiKeys.get(text);
  if (key) return t(key);
  const discord = /^Discord returned (\d{3}): (.*)$/s.exec(text);
  if (discord) return t("error.discord", { status: discord[1], detail: discord[2] });
  return text;
}
