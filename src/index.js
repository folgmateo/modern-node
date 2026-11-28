import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { checkRuntime } from "./runtime.js";
import { checkDependencies, describe, lookup } from "./deps.js";
import { checkTooling } from "./tooling.js";
import { checkSource, RULES } from "./source.js";
import { fmt, minVersionOfRange, parseVersion } from "./semver.js";
import { releaseStatus, supportedLts } from "./schedule.js";

export { describe, lookup, RULES, releaseStatus, supportedLts, minVersionOfRange, parseVersion };

const ORDER = { error: 0, warning: 1, info: 2 };

/**
 * Scan a Node.js project.
 * @param {string} root project directory (with package.json)
 * @param {{ target?: string, source?: boolean, today?: Date, ignore?: string[] }} [options] ignore: path prefixes to skip
 */
export function scan(root = ".", { target, source = true, today = new Date(), ignore = [] } = {}) {
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`No such directory: ${root}`);
  if (target && !parseVersion(target)) throw new Error(`Invalid target "${target}": expected a Node version such as 22 or 22.3.1`);
  const pkgPath = path.join(root, "package.json");
  let pkg = null;
  if (existsSync(pkgPath)) {
    try { pkg = JSON.parse(readFileSync(pkgPath, "utf8")); }
    catch (e) { throw new Error(`${pkgPath} is not valid JSON: ${e.message}`); }
  }

  const runtime = checkRuntime(root, pkg, { today });
  const declaredTarget = minVersionOfRange(pkg?.engines?.node);
  const fallback = [supportedLts(today).at(-1) ?? 22, 0, 0];
  const targetVersion = target ? parseVersion(target) : declaredTarget ?? fallback;
  const targetSource = target ? "--target" : declaredTarget ? "engines.node" : "oldest supported LTS (no engines.node)";

  const findings = [
    ...runtime.findings,
    ...(pkg ? checkDependencies(pkg, targetVersion) : []),
    ...(pkg ? checkTooling(pkg, targetVersion) : []),
  ];
  let filesScanned = 0;
  if (source) {
    const s = checkSource(root, pkg, targetVersion, { ignore });
    filesScanned = s.files;
    findings.push(...s.findings);
  }
  findings.sort((a, b) => ORDER[a.severity] - ORDER[b.severity] || String(a.file).localeCompare(String(b.file)) || (a.line ?? 0) - (b.line ?? 0));

  const count = (s) => findings.filter((f) => f.severity === s).length;
  return {
    project: pkg?.name ?? path.basename(path.resolve(root)),
    hasPackageJson: Boolean(pkg),
    target: { version: fmt(targetVersion), source: targetSource },
    declared: runtime.declared,
    filesScanned,
    findings,
    summary: { errors: count("error"), warnings: count("warning"), infos: count("info") },
  };
}
