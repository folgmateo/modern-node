import { compare, parseVersion } from "./semver.js";

const has = (pkg, name) => Boolean(pkg?.dependencies?.[name] || pkg?.devDependencies?.[name]);
const scriptUses = (pkg, re) => Object.entries(pkg?.scripts ?? {}).filter(([, cmd]) => re.test(cmd)).map(([k]) => k);
const atLeast = (target, v) => !target || compare(target, parseVersion(v)) >= 0;
/** Suffix explaining that a suggestion only applies after upgrading Node. */
const after = (target, v) => (atLeast(target, v) ? "" : ` — after upgrading to Node ≥${v}`);

/** Dev tooling that modern Node replaces with built-in flags or modules. */
export function checkTooling(pkg, target) {
  const findings = [];
  const add = (f) => findings.push({ file: "package.json", ...f });

  const nodemon = scriptUses(pkg, /\bnodemon\b/);
  if (has(pkg, "nodemon") || nodemon.length) {
    add({
      rule: "tooling/watch", severity: "info",
      message: `nodemon${nodemon.length ? ` (scripts: ${nodemon.join(", ")})` : ""} can be replaced by the built-in \`node --watch\` (stable since Node 22)${after(target, "22.0.0")}`,
      fix: '"dev": "node --watch src/index.js"', docs: "https://nodejs.org/api/cli.html#--watch",
    });
  }

  const tsRunner = scriptUses(pkg, /\bts-node\b/);
  if (has(pkg, "ts-node") || tsRunner.length) {
    add({
      rule: "tooling/type-stripping", severity: "info",
      message: `ts-node can often be dropped: Node ≥22.18 runs .ts files directly (type stripping, erasable syntax only: no enums/namespaces)${after(target, "22.18.0")}`,
      fix: '"start": "node src/index.ts"', docs: "https://nodejs.org/api/typescript.html",
    });
  }

  const dotenvCli = scriptUses(pkg, /\bdotenv(-cli)?\b/);
  if (dotenvCli.length) {
    add({
      rule: "tooling/env-file", severity: "info",
      message: `Scripts ${dotenvCli.join(", ")} load .env through a package; use \`node --env-file=.env\` (or --env-file-if-exists)${after(target, "20.6.0")}`,
      docs: "https://nodejs.org/api/cli.html#--env-filefile",
    });
  }

  for (const runner of ["mocha", "ava", "tap", "jasmine"]) {
    if (has(pkg, runner)) {
      add({
        rule: "tooling/test-runner", severity: "info",
        message: `${runner}: for simple suites the built-in \`node --test\` (node:test + node:assert) removes a dependency${after(target, "20.0.0")}`,
        docs: "https://nodejs.org/api/test.html",
      });
    }
  }

  if (pkg && !pkg.type) {
    add({
      rule: "tooling/module-type", severity: "info",
      message: 'package.json has no "type" field; new projects should set "type": "module" so .js files are ES modules',
    });
  }
  return findings;
}
