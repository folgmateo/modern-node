import { readdirSync, readFileSync, statSync } from "node:fs";
import { builtinModules } from "node:module";
import path from "node:path";
import { compare, parseVersion } from "./semver.js";

const IGNORED = new Set(["node_modules", ".git", "dist", "build", "out", "coverage", ".next", ".nuxt", ".output", "vendor", ".turbo", ".cache"]);
const EXT = /\.(?:[cm]?js|[cm]?ts|jsx|tsx)$/;
const BUILTINS = new Set(builtinModules.filter((m) => !m.startsWith("_") && !m.includes("/")));

/**
 * Line rules. `min` = Node version needed for the suggested fix (rule is skipped when target is older).
 * `esm`: only in ES module files; `test` receives the line and returns true on a hit.
 */
export const RULES = [
  {
    id: "api/new-buffer", severity: "error", re: /\bnew Buffer\s*\(/,
    message: "`new Buffer()` is deprecated and unsafe (DEP0005)", fix: "Use Buffer.from(), Buffer.alloc() or Buffer.allocUnsafe()",
    docs: "https://nodejs.org/api/deprecations.html#DEP0005",
  },
  {
    id: "api/crypto-create-cipher", severity: "error", re: /\bcreate(?:Cipher|Decipher)\s*\(/,
    message: "crypto.createCipher()/createDecipher() were removed in Node 22 (DEP0106)", fix: "Use crypto.createCipheriv()/createDecipheriv() with a random IV",
    docs: "https://nodejs.org/api/deprecations.html#DEP0106",
  },
  {
    id: "api/util-is", severity: "error",
    re: /\butil\.is(?:Array|Boolean|Buffer|Date|Error|Function|Null|NullOrUndefined|Number|Object|Primitive|RegExp|String|Symbol|Undefined)\s*\(/,
    message: "util.is*() type checks are deprecated (DEP0044–DEP0058) and most were removed in Node 23",
    fix: "Use Array.isArray(), typeof, instanceof or util.types.*", docs: "https://nodejs.org/api/deprecations.html#DEP0044",
  },
  {
    id: "api/fs-exists", severity: "warning", re: /\bfs\.exists\s*\(/,
    message: "fs.exists() is deprecated (DEP0034)", fix: "Use fs.existsSync() or fs.promises.access()",
    docs: "https://nodejs.org/api/deprecations.html#DEP0034",
  },
  {
    id: "api/rmdir-recursive", severity: "warning", re: /\brmdir(?:Sync)?\s*\([^)]*recursive/,
    message: "fs.rmdir(path, { recursive: true }) is deprecated (DEP0147)", fix: "Use fs.rm(path, { recursive: true, force: true })",
    docs: "https://nodejs.org/api/deprecations.html#DEP0147",
  },
  {
    id: "api/url-parse", severity: "warning", re: /\burl\.parse\s*\(/,
    message: "url.parse() is legacy and has security pitfalls (DEP0169)", fix: "Use new URL(input, base) or URL.parse()",
    docs: "https://nodejs.org/api/deprecations.html#DEP0169",
  },
  {
    id: "api/process-binding", severity: "warning", re: /\bprocess\.binding\s*\(/,
    message: "process.binding() is deprecated internal API (DEP0111)", docs: "https://nodejs.org/api/deprecations.html#DEP0111",
  },
  {
    id: "api/punycode", strings: true, severity: "warning", re: /(?:require\s*\(\s*|from\s+)['"](?:node:)?punycode['"]/,
    message: "The built-in punycode module is deprecated (DEP0040)", fix: "Use url.domainToASCII() or the userland `punycode/` package",
    docs: "https://nodejs.org/api/deprecations.html#DEP0040",
  },
  {
    id: "api/domain", strings: true, severity: "warning", re: /(?:require\s*\(\s*|from\s+)['"](?:node:)?domain['"]/,
    message: "The domain module is deprecated (DEP0032)", fix: "Use AsyncLocalStorage and proper error handling",
    docs: "https://nodejs.org/api/deprecations.html#DEP0032",
  },
  {
    id: "api/querystring", strings: true, severity: "info", re: /(?:require\s*\(\s*|from\s+)['"](?:node:)?querystring['"]/,
    message: "querystring is a legacy module", fix: "Use URLSearchParams",
  },
  {
    id: "api/substr", severity: "info", re: /\.substr\s*\(/,
    message: "String.prototype.substr() is a legacy feature", fix: "Use .slice() or .substring()",
  },
  {
    id: "esm/require", strings: true, severity: "error", esm: true, re: /(?<![.\w])require\s*\(\s*['"`]/,
    skipIfFile: /createRequire/,
    message: "require() in an ES module throws `require is not defined`", fix: "Use import, or createRequire(import.meta.url)",
  },
  {
    id: "esm/dirname-dance", severity: "info", esm: true, min: "20.11.0", re: /fileURLToPath\s*\(\s*import\.meta\.url\s*\)/,
    message: "The fileURLToPath(import.meta.url) dance is no longer needed", fix: "Use import.meta.dirname / import.meta.filename (Node ≥20.11)",
    docs: "https://nodejs.org/api/esm.html#importmetadirname",
  },
  ...["__dirname", "__filename"].map((name) => ({
    id: "esm/dirname-undefined", severity: "error", esm: true, re: new RegExp(`(?<![.\\w$])${name}\\b(?!\\s*=)`),
    skipIfFile: new RegExp(`(?:const|let|var)\\s+${name}\\s*=`),
    message: `${name} doesn't exist in ES modules`, fix: `Use import.meta.${name.slice(2)} (Node ≥20.11)`,
  })),
  {
    id: "modern/sleep-promise", severity: "info", re: /new Promise\s*\(\s*\(?\s*(\w+)\s*\)?\s*=>\s*setTimeout\s*\(\s*\1\b/,
    message: "Hand-rolled sleep", fix: "import { setTimeout as sleep } from 'node:timers/promises'; await sleep(ms)",
  },
  {
    id: "modern/json-clone", severity: "info", min: "17.0.0", re: /JSON\.parse\s*\(\s*JSON\.stringify\s*\(/,
    message: "JSON round-trip deep clone loses Dates, Maps, undefined…", fix: "Use structuredClone(value)",
  },
  {
    id: "modern/promisify-fs", severity: "info", re: /promisify\s*\(\s*fs\./,
    message: "promisify(fs.*) is unnecessary", fix: "Use the promise API: import { readFile } from 'node:fs/promises'",
  },
];

function* walk(dir) {
  let entries;
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; } // unreadable folder: skip it, don't abort the scan
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".github") { if (entry.isDirectory()) continue; }
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) { if (!IGNORED.has(entry.name)) yield* walk(p); }
    else if (EXT.test(entry.name) && !entry.name.endsWith(".d.ts")) yield p;
  }
}

function isEsm(file, pkgType) {
  if (/\.(?:mjs|mts)$/.test(file)) return true;
  if (/\.(?:cjs|cts)$/.test(file)) return false;
  if (/\.(?:ts|tsx)$/.test(file)) return false; // compiled by TS: module system decided by tsconfig
  return pkgType === "module";
}

/**
 * Strip comments and blank out string contents (quotes are kept) so rules only match real code.
 * Good-enough heuristics for line-based checks; `state` carries block comments and template literals across lines.
 */
function codeOnly(line, state) {
  let out = "";
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (state.block) { if (line.startsWith("*/", i)) { state.block = false; i++; } continue; }
    if (state.quote) {
      if (ch === "\\") { i++; out += "  "; continue; }
      if (ch === state.quote) { state.quote = null; out += ch; } else out += " ";
      continue;
    }
    if (line.startsWith("/*", i)) { state.block = true; i++; continue; }
    if (line.startsWith("//", i)) break;
    if (ch === "'" || ch === '"' || ch === "`") state.quote = ch;
    out += ch;
  }
  if (state.quote && state.quote !== "`") state.quote = null; // ' and " strings end at the line
  return out;
}

/** Same as codeOnly, but keeps string contents (for rules about module specifiers). */
function withoutComments(line, state) {
  let out = "";
  for (let i = 0; i < line.length; i++) {
    if (state.block) { if (line.startsWith("*/", i)) { state.block = false; i++; } continue; }
    if (line.startsWith("/*", i)) { state.block = true; i++; continue; }
    if (line.startsWith("//", i) && !/['"`][^'"`]*$/.test(out)) break;
    out += line[i];
  }
  return out;
}

export function checkSource(root, pkg, target, { maxFiles = 5000, ignore = [] } = {}) {
  const findings = [];
  let files = 0;
  // "./src/", "src" and "src/" all mean the same folder
  const skip = ignore.filter(Boolean).map((p) => path.normalize(p).replace(/[\\/]+$/, ""));
  for (const file of walk(root)) {
    if (files >= maxFiles) break;
    let text;
    try { if (statSync(file).size > 1_000_000) continue; text = readFileSync(file, "utf8"); } catch { continue; }
    const rel = path.relative(root, file);
    if (skip.some((p) => rel === p || rel.startsWith(p + path.sep))) continue;
    const esm = isEsm(file, pkg?.type);
    files++;
    const state = { block: false, quote: null };
    const state2 = { block: false };
    let bareBuiltins = 0, firstBare = 0;
    text.split("\n").forEach((raw, i) => {
      const line = codeOnly(raw, state);
      const lineStr = withoutComments(raw, state2);
      if (!lineStr.trim()) return;
      for (const r of RULES) {
        if (r.esm && !esm) continue;
        if (r.min && target && compare(target, parseVersion(r.min)) < 0) continue;
        if (r.skipIfFile && r.skipIfFile.test(text)) continue;
        if (r.re.test(r.strings ? lineStr : line)) {
          findings.push({ rule: r.id, severity: r.severity, file: rel, line: i + 1, message: r.message, fix: r.fix, docs: r.docs });
        }
      }
      for (const m of lineStr.matchAll(/(?:require\s*\(\s*|from\s+|import\s+)['"]([a-z_/]+)['"]/g)) {
        if (BUILTINS.has(m[1].split("/")[0]) && !m[1].startsWith("node:")) { bareBuiltins++; firstBare ||= i + 1; }
      }
    });
    if (bareBuiltins) {
      findings.push({
        rule: "modern/node-prefix", severity: "info", file: rel, line: firstBare,
        message: `${bareBuiltins} built-in import(s) without the node: prefix`, fix: "import fs from 'node:fs' (explicit, can't be shadowed by npm packages)",
      });
    }
  }
  return { files, findings };
}
