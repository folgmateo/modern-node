#!/usr/bin/env node
import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { scan, describe, releaseStatus, supportedLts, parseVersion } from "../src/index.js";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const HELP = `modern-node v${pkg.version}
Keep your coding agent (and you) on modern Node.js.

Usage:
  modern-node [scan] [dir]        Scan a project (default: current directory)
  modern-node check <package...>  Before adding a dependency: is there a built-in or lighter option?
  modern-node status [major]      Release status of Node versions (LTS / EOL)

Options:
  --target <ver>   Node version to assume (default: engines.node minimum)
  --no-source      Skip the source-code scan
  --ignore <path>  Skip a folder (repeatable or comma-separated)
  --json           Machine-readable output
  --quiet          Hide info-level findings
  --strict         Exit 1 on warnings too
  -h, --help       Show help
  -v, --version    Show version

Exit codes: 0 ok · 1 errors found (or warnings with --strict) · 2 usage error`;

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      target: { type: "string" }, json: { type: "boolean", default: false }, quiet: { type: "boolean", default: false },
      strict: { type: "boolean", default: false }, "no-source": { type: "boolean", default: false },
      today: { type: "string" }, ignore: { type: "string", multiple: true, default: [] }, help: { type: "boolean", short: "h", default: false }, version: { type: "boolean", short: "v", default: false },
    },
  });
} catch (e) { console.error(e.message); process.exit(2); }

const { values: o, positionals } = parsed;
if (o.help) { console.log(HELP); process.exit(0); }
if (o.version) { console.log(pkg.version); process.exit(0); }

const usageError = (msg) => { console.error(`modern-node: ${msg}`); process.exit(2); };
const today = o.today ? new Date(o.today) : new Date();
if (Number.isNaN(today.getTime())) usageError(`invalid --today "${o.today}", expected a date such as 2026-11-28`);
if (o.target && !parseVersion(o.target)) usageError(`invalid --target "${o.target}", expected a Node version such as 22 or 22.3.1`);
const color = process.stdout.isTTY && !process.env.NO_COLOR;
const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
const LABEL = { error: c(31, "error  "), warning: c(33, "warning"), info: c(36, "info   ") };
const out = (x) => console.log(o.json ? JSON.stringify(x, null, 2) : x);

const [cmd, ...rest] = positionals;
const target = o.target ? parseVersion(o.target) : null;

if (cmd === "check") {
  if (!rest.length) { console.error("Usage: modern-node check <package...>"); process.exit(2); }
  const results = rest.map((name) => describe(name, target) ?? { name, usable: [], tooNew: [], none: true });
  if (o.json) { out(results); process.exit(0); }
  for (const r of results) {
    if (r.none) { console.log(`${c(32, "✔")} ${c(1, r.name)}: no modern replacement listed — fine to use`); continue; }
    console.log(`${c(33, "→")} ${c(1, r.name)}: consider instead`);
    for (const u of r.usable) console.log(`    • ${u.label}${u.nodeMin ? c(2, ` (Node ≥${u.nodeMin})`) : ""}${u.description ? ` — ${u.description}` : ""}`);
    for (const u of r.tooNew) console.log(c(2, `    • ${u.label} (needs Node ≥${u.nodeMin}, newer than --target)`));
    if (r.docs) console.log(c(2, `    ${r.docs}`));
  }
  process.exit(0);
}

if (cmd === "status") {
  const bad = rest.find((v) => !parseVersion(v));
  if (bad) usageError(`"${bad}" is not a Node version, expected e.g. "modern-node status 22"`);
  const majors = rest.length ? rest.map((v) => parseVersion(v)[0]) : [18, 20, 22, 24, 26];
  const rows = majors.map((m) => ({ major: m, ...releaseStatus(m, today) }));
  if (o.json) { out({ supportedLts: supportedLts(today), versions: rows }); process.exit(0); }
  for (const r of rows) {
    const s = r.status === "eol" ? c(31, "EOL") : r.status === "active-lts" ? c(32, "active LTS") : r.status === "maintenance" ? c(33, "maintenance LTS") : r.status;
    console.log(`Node ${String(r.major).padEnd(3)} ${s}${r.end ? c(2, `  (end of life ${r.end})`) : ""}`);
  }
  process.exit(0);
}

const dir = cmd === "scan" ? rest[0] ?? "." : cmd ?? ".";
let report;
try { report = scan(dir, { target: o.target, source: !o["no-source"], today, ignore: o.ignore.flatMap((s) => s.split(",")).filter(Boolean) }); }
catch (e) { console.error(e.message); process.exit(2); }

const failed = report.summary.errors > 0 || (o.strict && report.summary.warnings > 0);
if (o.json) { out({ ...report, ok: !failed }); process.exit(failed ? 1 : 0); }

console.log(`${c(1, report.project)} · target Node ${report.target.version} ${c(2, `(${report.target.source})`)} · ${report.filesScanned} source files`);
const shown = report.findings.filter((f) => !o.quiet || f.severity !== "info");
for (const f of shown) {
  const where = f.file ? c(2, `${f.file}${f.line ? `:${f.line}` : ""}`) : "";
  console.log(`  ${LABEL[f.severity]} ${f.message} ${c(2, `[${f.rule}]`)} ${where}`);
  if (f.fix) console.log(`          ${c(32, "fix:")} ${f.fix}`);
  if (f.docs) console.log(`          ${c(2, f.docs)}`);
  if (process.env.GITHUB_ACTIONS === "true" && f.severity !== "info") {
    console.log(`::${f.severity === "error" ? "error" : "warning"} file=${f.file ?? "package.json"},line=${f.line ?? 1},title=${f.rule}::${f.message}`);
  }
}
const { errors, warnings, infos } = report.summary;
console.log(`${failed ? c(31, "✖") : c(32, "✔")} ${errors} error(s), ${warnings} warning(s), ${infos} suggestion(s)`);
process.exit(failed ? 1 : 0);
