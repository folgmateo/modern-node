---
name: modern-node
description: Keeps Node.js code on modern, supported APIs. Checks the project's Node version, flags EOL runtimes, deprecated or removed APIs, and npm packages that Node now ships built in. Use when writing or reviewing Node.js/TypeScript backend code, adding an npm dependency, or setting up a Node project, CI or Dockerfile.
license: MIT
compatibility: Needs Node.js 20.12+ and npx (or a local install of modern-node) to run the scanner
metadata:
  author: folgmateo
  version: "1.0"
---

# Modern Node.js

Your training data is full of Node code from 2016-2022. Before writing Node code, find out which Node the project targets and use what that version ships.

## 1. Find the target version

Run the scanner from the project root:

```bash
npx -y github:folgmateo/modern-node --quiet
```

It prints the target Node version (from `engines.node`), EOL runtimes, deprecated/removed APIs with file:line, and dependencies that have a built-in replacement. Fix every `error`; fix `warning`s that touch code you are changing. Use `--json` if you want to parse the output.

If there is no `engines.node`, ask the user, or assume the oldest supported LTS that the scanner reports.

## 2. Before adding a dependency

```bash
npx -y github:folgmateo/modern-node check <package> [--target 22]
```

If it lists a built-in replacement that your target supports, use the built-in. Don't add `node-fetch`, `uuid`, `rimraf`, `mkdirp`, `dotenv`, `object-assign`, `deep-equal` or similar to a modern project.

## 3. Defaults for new code

| Task | Write this | Node |
|---|---|---|
| HTTP requests | global `fetch` + `AbortSignal.timeout(ms)` | 18+ |
| UUID | `crypto.randomUUID()` | 16.7+ |
| Deep clone | `structuredClone(v)` | 17+ |
| Sleep | `import { setTimeout as sleep } from 'node:timers/promises'` | 16+ |
| `.env` files | `node --env-file=.env app.js` or `process.loadEnvFile()` | 20.6+ / 20.12+ |
| Watch mode | `node --watch app.js` | 22+ (stable) |
| CLI args | `util.parseArgs()` | 18.3+ |
| Colors | `util.styleText('green', s)` | 20.12+ |
| Glob | `fs.promises.glob()` | 22+ |
| Tests | `node --test` with `node:test` and `node:assert/strict` | 20+ |
| Run TypeScript | `node file.ts` (type stripping; no enums/namespaces) | 22.18+ |
| ESM paths | `import.meta.dirname`, `import.meta.filename` | 20.11+ |
| Delete folders | `fs.rm(p, { recursive: true, force: true })` | 14.14+ |

Always import built-ins with the `node:` prefix (`node:fs`, `node:path`). Default new projects to `"type": "module"`.

## 4. Never write

- `new Buffer()` → `Buffer.from()` / `Buffer.alloc()`
- `crypto.createCipher()` (removed in Node 22) → `createCipheriv()` with a random IV
- `util.isArray()` and other `util.is*()` → `Array.isArray()`, `typeof`, `util.types`
- `url.parse()` → `new URL()`
- `fs.exists()` → `fs.existsSync()` / `fs.promises.access()`
- `require()` or `__dirname` inside ES modules
- `JSON.parse(JSON.stringify(x))` to clone → `structuredClone(x)`

More detail and edge cases: [references/cheatsheet.md](references/cheatsheet.md).

## 5. Runtime hygiene

Keep `engines.node`, `.nvmrc`, the Dockerfile `FROM node:<v>` and CI `node-version` on supported LTS majors. Check with `npx -y github:folgmateo/modern-node status`. Don't introduce an EOL version, even in CI matrices.
