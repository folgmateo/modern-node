import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { minVersionOfRange, parseVersion, fmt } from "./semver.js";
import { releaseStatus, supportedLts, SCHEDULE_SOURCE } from "./schedule.js";

const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);

/** Every place a project declares which Node version it runs on. */
export function declaredVersions(root, pkg) {
  const out = [];
  if (pkg?.engines?.node) out.push({ source: "package.json engines.node", raw: pkg.engines.node, min: minVersionOfRange(pkg.engines.node) });
  for (const f of [".nvmrc", ".node-version"]) {
    const t = read(path.join(root, f));
    if (t && parseVersion(t.trim())) out.push({ source: f, raw: t.trim(), min: parseVersion(t.trim()) });
  }
  const tv = read(path.join(root, ".tool-versions"));
  const tvm = tv?.match(/^nodejs\s+(\S+)/m);
  if (tvm) out.push({ source: ".tool-versions", raw: tvm[1], min: parseVersion(tvm[1]) });

  const wfDir = path.join(root, ".github", "workflows");
  if (existsSync(wfDir)) {
    for (const f of readdirSync(wfDir).filter((f) => /\.ya?ml$/.test(f)).sort()) {
      const text = readFileSync(path.join(wfDir, f), "utf8");
      text.split("\n").forEach((line, i) => {
        const m = line.match(/node-version:\s*(.+?)\s*(?:#.*)?$/);
        if (!m || m[1].includes("${{")) return;
        const values = m[1].replace(/[[\]'"]/g, "").split(",").map((s) => s.trim()).filter(Boolean);
        for (const v of values) {
          const parsed = parseVersion(v);
          if (parsed) out.push({ source: `.github/workflows/${f}`, line: i + 1, raw: v, min: parsed });
        }
      });
    }
  }
  for (const f of ["Dockerfile", "Containerfile"]) {
    const text = read(path.join(root, f));
    text?.split("\n").forEach((line, i) => {
      const m = line.match(/^\s*FROM\s+(?:--platform=\S+\s+)?(?:docker\.io\/)?(?:library\/)?node:(\d+[\w.-]*)/i);
      if (m && parseVersion(m[1])) out.push({ source: f, line: i + 1, raw: `node:${m[1]}`, min: parseVersion(m[1]) });
    });
  }
  return out;
}

export function checkRuntime(root, pkg, { today = new Date() } = {}) {
  const findings = [];
  const declared = declaredVersions(root, pkg);
  const lts = supportedLts(today);
  const suggestion = lts.length ? `Node ${lts[0]} (active LTS)` : "a supported LTS";

  if (!pkg?.engines?.node) {
    findings.push({
      rule: "runtime/no-engines", severity: "warning", file: "package.json",
      message: "package.json has no engines.node, so agents and tools can't know which Node APIs are safe to use",
      fix: `Add "engines": { "node": ">=${lts.at(-1) ?? 22}" }`,
    });
  }

  const seen = new Set();
  for (const d of declared) {
    if (!d.min) continue;
    const key = `${d.source}:${d.min[0]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const st = releaseStatus(d.min[0], today);
    if (st.status === "eol") {
      findings.push({
        rule: "runtime/eol", severity: "error", file: d.source, line: d.line,
        message: `Node ${d.min[0]} (${d.raw}) reached end-of-life on ${st.end} and gets no security fixes`,
        fix: `Move to ${suggestion}`, docs: SCHEDULE_SOURCE,
      });
    } else if (st.status === "current" && d.min[0] % 2 === 1) {
      findings.push({
        rule: "runtime/odd-release", severity: "warning", file: d.source, line: d.line,
        message: `Node ${d.min[0]} is a short-lived odd-numbered release (EOL ${st.end})`,
        fix: `Prefer ${suggestion} for production`,
      });
    } else if (st.end) {
      const months = (new Date(st.end) - today) / (30 * 24 * 3600 * 1000);
      if (months >= 0 && months < 6) {
        findings.push({
          rule: "runtime/eol-soon", severity: "warning", file: d.source, line: d.line,
          message: `Node ${d.min[0]} reaches end-of-life on ${st.end}`, fix: `Plan the move to ${suggestion}`,
        });
      }
    }
  }

  const majors = [...new Set(declared.filter((d) => d.min && !d.source.startsWith(".github")).map((d) => d.min[0]))];
  if (majors.length > 1) {
    findings.push({
      rule: "runtime/mismatch", severity: "warning",
      message: `Different Node majors are declared: ${declared.filter((d) => !d.source.startsWith(".github")).map((d) => `${d.source}=${d.raw}`).join(", ")}`,
      fix: "Keep engines.node, .nvmrc and Dockerfile on the same major",
    });
  }
  return { declared: declared.map((d) => ({ ...d, min: fmt(d.min) })), findings };
}
