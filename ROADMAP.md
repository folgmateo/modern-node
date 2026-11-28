# Roadmap

Ideas for where modern-node can go. Labels in brackets are rough effort estimates.

## Good first issues

### 1. Detect the `node:` key in CI matrices [small]
**Why:** The runtime check finds `node-version:` lines in CI files, but many workflows use a matrix key called `node`, as in `matrix: { node: [18, 20] }`. Those legacy versions are currently invisible to the scanner.
**Where:** `declaredVersions()` in `src/runtime.js`. The regex on the `node-version:` line (around line 25) only matches that one key. Extend it to also match `node:` inside a `matrix:` block, or to read the matrix values directly.
**Test:** add a matrix using `node:` to `test/fixtures/legacy/.github/workflows/ci.yml` (or a new workflow file) and assert a `runtime/eol` finding for it.

### 2. Make `check` use the project's `engines.node` by default [small]
**Why:** `modern-node check` currently suggests APIs from every Node version, even when the project targets Node 18. `scan` already applies `engines.node`, so the two commands should agree.
**Where:** `bin/modern-node.js`, the line `const target = o.target ? parseVersion(o.target) : null;`. When `--target` is not set, fall back to `minVersionOfRange(pkg.engines.node)` from `src/semver.js`, reading `./package.json` if present.
**Test:** in `test/modern-node.test.js`, run `check chalk` inside a fixture with `engines.node: ">=18"` and assert the output does not mention `util.styleText`.

### 3. Add a rule for `util._extend()` [small]
**Why:** `util._extend()` is a legacy helper that coding agents still copy from old code. Replacing it with `Object.assign()` or object spread is a one-line fix.
**Where:** the `RULES` array in `src/source.js`. Copy an existing entry such as `api/substr` or `api/url-parse`, and set the `docs` link to the matching `DEP` entry on <https://nodejs.org/api/deprecations.html>. Check that entry's current status before you write the message.
**Test:** add a call to `test/fixtures/legacy/src/old.cjs` and assert the rule id in the legacy fixture test.

## Next ideas

- **Machine-readable output for code scanning:** a `--format sarif` option, so findings can show up in GitHub code scanning.
- **Safer piped output:** the CLI calls `process.exit()` right after printing. Verify whether long `--json` output can be cut off when piped, then switch to `process.exitCode`.
- **Auto-fix for simple rewrites:** `new Buffer(x)` to `Buffer.from(x)`, `fs.exists` to `fs.existsSync`, `__dirname` to `import.meta.dirname`, with a `--fix` flag that only touches unambiguous cases.
- **Windows path check:** make sure `--ignore` and the reported paths behave the same on Windows.
- **More runtime sources:** `volta` and `package.json#volta`, and `.devcontainer` images.
- **Upgrade guide:** a short doc for moving from Node 18 or 20 to the current active LTS, built from the scanner's rules.
