// CI check: every catalog has the same keys, and every literal t('key') used by
// the pilot UI exists in the English catalog.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { en } from "../src/pilot/locales/en.js";
import { fr } from "../src/pilot/locales/fr.js";
import { launchCatalogs } from "../src/pilot/launch-messages.js";
import { guineaMessages } from "../src/pilot/guinea-messages.js";
import { studioMessages } from "../src/pilot/studio-messages.js";
import { systemMessages } from "../src/pilot/system-messages.js";
import { commercialMessages } from "../src/pilot/commercial-messages.js";

const problems = [];
for (const [a,b] of [[systemMessages.en,systemMessages.fr],[systemMessages.fr,systemMessages.en]])
  for (const key of Object.keys(a)) if (!(key in b)) problems.push(`system catalog missing ${key}`);
for (const [a, b] of [["en", "fr"], ["fr", "en"]])
  for (const key of Object.keys(studioMessages[a]))
    if (!(key in studioMessages[b])) problems.push(`studio ${b} is missing ${key}`);
for (const [a, b] of [["en", "fr"], ["fr", "en"]]) {
  for (const key of Object.keys(commercialMessages[a]))
    if (!(key in commercialMessages[b])) problems.push(`sales ${b} is missing ${key}`);
  for (const key of Object.keys(guineaMessages[a]))
    if (!(key in guineaMessages[b])) problems.push(`Guinea ${b} is missing ${key}`);
}
for (const [name, a, b] of [
  ["fr", en, fr],
  ["en", fr, en],
])
  for (const key of Object.keys(a))
    if (!(key in b)) problems.push(`${name} is missing ${key}`);
for (const [language, a, b] of [
  ["fr", launchCatalogs.en, launchCatalogs.fr],
  ["en", launchCatalogs.fr, launchCatalogs.en],
])
  for (const key of Object.keys(a))
    if (!(key in b)) problems.push(`launch ${language} is missing ${key}`);

const walk = (dir) =>
  readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory()
      ? walk(path)
      : /\.(jsx?|mjs)$/.test(entry)
        ? [path]
        : [];
  });
for (const file of walk("src/pilot").filter((f) => !f.endsWith("i18n.js"))) {
  for (const [, key] of readFileSync(file, "utf8").matchAll(
    /\bt\('([a-zA-Z0-9_.]+)'/g,
  ))
    if (!(key in en)) problems.push(`${file}: unknown key ${key}`);
}
for (const file of walk("src/pilot").filter((f) => !f.endsWith("i18n.js")))
  for (const [, key] of readFileSync(file, "utf8").matchAll(/\bdt\("([\w.]+)"/g))
    if (!(key in studioMessages.en)) problems.push(`${file}: unknown studio key ${key}`);
for (const file of walk("src/pilot").filter((f) => !f.endsWith("i18n.js")))
  for (const [, key] of readFileSync(file, "utf8").matchAll(/\bct\(['"]([\w. ]+)['"]/g))
    if (!(key in commercialMessages.en)) problems.push(`${file}: unknown sales key ${key}`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`i18n OK: ${Object.keys(en).length} keys in en and fr`);
console.log(
  `Guinea i18n OK: ${Object.keys(guineaMessages.en).length} keys in en and fr`,
);
console.log(
  `launch i18n OK: ${Object.keys(launchCatalogs.en).length} keys in en and fr`,
);
