import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

const assets = new URL("../public/", import.meta.url);

// Refresh dependencies before their importers. Hash LF text on every platform.
for (const file of ["i18n.js", "reminder-copy.js", "app.js", "index.html"]) {
  const path = new URL(file, assets);
  const source = readFileSync(path, "utf8");
  const updated = source.replace(/(\.?\/([\w/-]+\.js)\?v=)[a-f0-9]+/g, (_, prefix, target) => {
    const content = readFileSync(new URL(target, assets), "utf8");
    const hash = createHash("sha256").update(content.replace(/\r\n/g, "\n")).digest("hex");
    return prefix + hash.slice(0, 12);
  });
  if (updated !== source) writeFileSync(path, updated);
}
