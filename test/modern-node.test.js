import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { scan, describe, releaseStatus, supportedLts, minVersionOfRange, parseVersion } from "../src/index.js";

const fx = (name) => path.join(import.meta.dirname, "fixtures", name);
const today = new Date("2026-11-28");
const cli = path.join(import.meta.dirname, "..", "bin", "modern-node.js");
const run = (...args) => spawnSync(process.execPath, [cli, ...args, "--today", "2026-11-28"], { encoding: "utf8" });
const rules = (r) => r.findings.map((f) => f.rule);

test("semver helpers", () => {
  assert.deepEqual(parseVersion("v22.3.1"), [22, 3, 1]);
  assert.deepEqual(parseVersion("20.x"), [20, 0, 0]);
  assert.equal(parseVersion("lts/iron"), null);
  assert.deepEqual(minVersionOfRange(">=18"), [18, 0, 0]);
  assert.deepEqual(minVersionOfRange("^20.10.0"), [20, 10, 0]);
  assert.deepEqual(minVersionOfRange("18 || 20"), [18, 0, 0]);
  assert.deepEqual(minVersionOfRange(">=18.0.0 <23"), [18, 0, 0]);
  assert.deepEqual(minVersionOfRange("20.6 - 22"), [20, 6, 0]);
  assert.deepEqual(minVersionOfRange(">= 22.12"), [22, 12, 0]);
  assert.equal(minVersionOfRange("*"), null);
});

test("release schedule", () => {
  assert.equal(releaseStatus(18, today).status, "eol");
  assert.equal(releaseStatus(20, today).status, "eol");
  assert.equal(releaseStatus(22, today).status, "maintenance");
  assert.equal(releaseStatus(26, today).status, "active-lts");
  assert.equal(releaseStatus(99, today).status, "unknown");
  assert.deepEqual(supportedLts(today), [26, 24, 22]);
});

test("legacy fixture: runtime, deps, tooling and source findings", () => {
  const r = scan(fx("legacy"), { today });
  assert.equal(r.target.version, "18.0.0");
  const ids = rules(r);
  for (const id of [
    "runtime/eol", "runtime/eol-soon", "runtime/mismatch", "deps/native", "deps/preferred", "tooling/watch",
    "tooling/type-stripping", "tooling/test-runner", "esm/require", "esm/dirname-undefined", "api/new-buffer",
    "api/util-is", "api/crypto-create-cipher", "api/fs-exists", "api/url-parse", "api/punycode",
    "api/rmdir-recursive", "api/substr", "modern/json-clone", "modern/sleep-promise", "modern/node-prefix",
  ]) assert.ok(ids.includes(id), `missing ${id}`);
  // the target (Node 18) is too old for import.meta.dirname, so that suggestion is not made
  assert.ok(!ids.includes("esm/dirname-dance"));
  // comments are ignored
  assert.equal(r.findings.filter((f) => f.rule === "api/new-buffer").length, 1);
  // errors sort first
  assert.equal(r.findings[0].severity, "error");
  assert.ok(r.summary.errors > 0 && r.summary.warnings > 0);
  const uuid = r.findings.find((f) => f.package === "uuid");
  assert.match(uuid.message, /crypto\.randomUUID/);
  const chalk = r.findings.find((f) => f.package === "chalk");
  assert.doesNotMatch(chalk.message, /styleText/, "styleText needs Node 20.12, newer than target 18");
});

test("a newer --target unlocks newer suggestions", () => {
  const r = scan(fx("legacy"), { today, target: "24" });
  const chalk = r.findings.find((f) => f.package === "chalk");
  assert.match(chalk.message, /util\.styleText/);
  assert.ok(rules(r).includes("esm/dirname-dance"));
});

test("modern fixture is clean", () => {
  const r = scan(fx("modern"), { today });
  assert.equal(r.summary.errors, 0);
  assert.equal(r.summary.warnings, 0);
});

test("describe() for single packages", () => {
  assert.equal(describe("left-pad").usable[0].id, "String.prototype.padStart");
  assert.equal(describe("some-package-that-does-not-exist-xyz"), null);
  const chalkOld = describe("chalk", [18, 0, 0]);
  assert.equal(chalkOld.tooNew[0].id, "util.styleText");
});

test("CLI", () => {
  const legacy = run(fx("legacy"));
  assert.equal(legacy.status, 1);
  assert.match(legacy.stdout, /new Buffer/);
  const json = JSON.parse(run(fx("legacy"), "--json").stdout);
  assert.equal(json.ok, false);
  assert.equal(run(fx("modern")).status, 0);
  assert.equal(run(fx("modern"), "--strict").status, 0);
  const check = run("check", "node-fetch", "--json");
  assert.equal(JSON.parse(check.stdout)[0].usable[0].id, "fetch");
  assert.match(run("status", "20").stdout, /EOL/);
  assert.equal(run("--bogus").status, 2);
  assert.match(run("--help").stdout, /Usage/);
});
