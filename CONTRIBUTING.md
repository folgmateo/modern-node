# Contributing to modern-node

Thanks for helping keep coding agents on modern Node.js! Bug reports, rule ideas, docs fixes and pull requests are all welcome.

## Setup

You need Node.js 22 or newer.

```bash
git clone https://github.com/folgmateo/modern-node
cd modern-node
npm install
npm test             # node:test suite
npm run self-check   # the scanner runs on its own code
```

## How the code is laid out

| Path | What lives there |
|---|---|
| `bin/modern-node.js` | CLI: argument parsing, output, exit codes |
| `src/index.js` | `scan()` entry point, used by the CLI, the action and the library API |
| `src/runtime.js` | Node versions declared in `engines`, `.nvmrc`, Dockerfiles, CI |
| `src/deps.js` | Dependency checks against the e18e module-replacements manifests |
| `src/tooling.js` | Dev tooling that Node now covers (nodemon, ts-node, dotenv…) |
| `src/source.js` | Source-code rules (`RULES`) and the ESM/CJS checks |
| `src/schedule.js` | Node release schedule (bundled in `data/node-schedule.json`) |
| `test/` | `node:test` tests and the `fixtures/` projects they scan |
| `skills/modern-node/` | The agent skill and its cheatsheet |

## Adding a source rule

Most source checks are one entry in `RULES` in `src/source.js`:

1. Add `{ id, severity, re, message, fix, docs }`. Use `esm: true` for ES-module-only rules and `min: "x.y.z"` when the suggested fix needs a newer Node.
2. Add a line that triggers it to a fixture (for example `test/fixtures/legacy/src/old.cjs`), and assert the rule id in `test/modern-node.test.js`.
3. Check the message against the official [deprecations list](https://nodejs.org/api/deprecations.html). Don't guess a DEP number.

## Guidelines

- **Keep dependencies minimal.** The only runtime dependency is `module-replacements`. Please don't add a new one without discussing it in an issue first.
- **Only suggest what the target Node version supports.** Every suggestion must respect `engines.node` or `--target`.
- **Avoid false positives.** Comments and string literals are ignored; if a rule can't be made precise, say so in the PR.
- **Tests first for bugs.** A bug fix should come with a test that fails before the fix.
- **Commit messages:** use a short [Conventional Commits](https://www.conventionalcommits.org/) prefix, such as `feat:`, `fix:`, `docs:` or `test:`.

## Pull requests

1. Open an issue first for large changes or new rules.
2. Branch from `main`, keep the change focused, and update the README or the skill cheatsheet when behavior changes.
3. Make sure `npm test` and `npm run self-check` pass on Node 22 or newer.
4. Fill in the [pull request template](.github/PULL_REQUEST_TEMPLATE.md).

## Español

¡Gracias por ayudar a mantener a los agentes de IA en Node.js moderno! Reportes de bugs, ideas de reglas, mejoras de documentación y pull requests son bienvenidos.

**Puesta en marcha:** necesitás Node.js 22 o superior.

```bash
git clone https://github.com/folgmateo/modern-node
cd modern-node
npm install
npm test             # suite de node:test
npm run self-check   # el escáner revisa su propio código
```

**Reglas:**

- Mantené las dependencias al mínimo. La única dependencia de ejecución es `module-replacements`; no agregues una nueva sin abrir un issue antes.
- Solo sugerí lo que soporta la versión de Node objetivo (`engines.node` o `--target`).
- Para un bug, agregá primero un test que falle sin el arreglo.
- Los mensajes de commit usan un prefijo corto de [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `docs:`, `test:`.

**Pull requests:** para cambios grandes o reglas nuevas, abrí primero un issue. Asegurate de que `npm test` y `npm run self-check` pasen en Node 22 o superior, y completá la [plantilla de pull request](.github/PULL_REQUEST_TEMPLATE.md).
