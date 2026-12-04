import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
const walk = (dir) =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
const problems = [];
for (const file of walk("dist").filter((p) =>
  /\.(html|js|json|map)$/.test(p),
)) {
  const source = readFileSync(file, "utf8");
  if (
    /["'](?:100000|250000|500000|1000000|600000|1500000|3000000|6000000)["']/.test(
      source,
    )
  )
    problems.push(`${file}: internal price literal`);
  if (/620\s*24\s*48\s*26/.test(source))
    problems.push(`${file}: unconfirmed merchant number`);
}
if (problems.length) throw Error(problems.join("\n"));
console.log(
  "Public build: no confidential price literals or unconfirmed merchant number",
);
