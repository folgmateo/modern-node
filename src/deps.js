import { createRequire } from "node:module";
import { compare, fmt, parseVersion } from "./semver.js";

const require = createRequire(import.meta.url);
const MANIFESTS = ["native", "micro-utilities", "preferred"].map((name) => ({
  name,
  ...require(`module-replacements/manifests/${name}.json`),
}));
const REPLACEMENTS = Object.assign({}, ...MANIFESTS.map((m) => m.replacements));

// Node-only replacements the manifest lists without a Node version.
const EXTRA_NODE_MIN = { "--env-file": "20.6.0", "process.loadEnvFile": "20.12.0" };

function docsUrl(url) {
  if (!url) return undefined;
  if (url.type === "e18e") return `https://e18e.dev/docs/replacements/${url.id}.html`;
  if (url.type === "mdn") return `https://developer.mozilla.org/en-US/docs/${url.id}`;
  if (url.type === "node") return `https://nodejs.org/${url.id}`;
  return undefined;
}

function nodeMin(rep) {
  const e = rep?.engines?.find((x) => x.engine === "nodejs");
  return parseVersion(e?.minVersion ?? EXTRA_NODE_MIN[rep?.id]);
}

/** Look up a package in the e18e module-replacements manifests. */
export function lookup(name) {
  for (const m of MANIFESTS) {
    const mapping = m.mappings[name];
    if (mapping) return { manifest: m.name, mapping };
  }
  return null;
}

/**
 * Describe the replacements usable on `target` Node version.
 * Native APIs that need a newer Node than `target` are reported separately so agents don't use them.
 */
export function describe(name, target) {
  const hit = lookup(name);
  if (!hit) return null;
  const usable = [];
  const tooNew = [];
  for (const id of hit.mapping.replacements) {
    const rep = REPLACEMENTS[id] ?? { id, type: "documented" };
    const min = rep.type === "native" ? nodeMin(rep) : null;
    const item = {
      id,
      type: rep.type,
      label: rep.type === "documented" ? `npm:${rep.replacementModule ?? id}` : id.replace(/^snippet::/, "snippet: "),
      nodeMin: min ? fmt(min) : undefined,
      description: rep.description,
      example: rep.example,
      docs: docsUrl(rep.url),
    };
    if (min && target && compare(min, target) > 0) tooNew.push(item);
    else usable.push(item);
  }
  return { name, manifest: hit.manifest, docs: docsUrl(hit.mapping.url), usable, tooNew };
}

export function checkDependencies(pkg, target) {
  const findings = [];
  const groups = ["dependencies", "devDependencies", "optionalDependencies"];
  for (const group of groups) {
    for (const name of Object.keys(pkg?.[group] ?? {}).sort()) {
      const d = describe(name, target);
      if (!d) continue;
      if (d.usable.length === 0) {
        findings.push({
          rule: "deps/needs-newer-node", severity: "info", file: "package.json", package: name,
          message: `${name} can be replaced by ${d.tooNew.map((r) => `${r.label} (Node ≥${r.nodeMin})`).join(", ")} after upgrading Node`,
          docs: d.docs ?? d.tooNew[0]?.docs,
        });
        continue;
      }
      const native = d.usable.filter((r) => r.type === "native");
      const removal = d.usable.find((r) => r.type === "removal");
      const severity = native.length || removal ? "warning" : "info";
      const list = d.usable.map((r) => (r.nodeMin ? `${r.label} (Node ≥${r.nodeMin})` : r.label)).join(" or ");
      const what = removal
        ? `can be removed: ${removal.description ?? "the platform already provides it"}`
        : native.length ? `can be replaced by ${list}` : `has lighter/modern alternatives (e18e): ${list}`;
      findings.push({
        rule: d.manifest === "micro-utilities" ? "deps/micro-utility" : native.length || removal ? "deps/native" : "deps/preferred",
        severity, file: "package.json", package: name, group,
        message: `${name} ${what}`,
        example: d.usable.find((r) => r.example)?.example,
        docs: d.docs ?? d.usable.find((r) => r.docs)?.docs,
      });
    }
  }
  return findings;
}
