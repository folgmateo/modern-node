/** Tiny helpers for Node version strings and ranges (no dependencies). */

/** Parse "v22.3.1", "22", "22.x", "lts/iron" (→ null) into [major, minor, patch]. */
export function parseVersion(input) {
  const m = String(input ?? "").trim().match(/^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?/i);
  if (!m) return null;
  const n = (s) => (s === undefined || /x|\*/i.test(s) ? 0 : Number(s));
  return [Number(m[1]), n(m[2]), n(m[3])];
}

export function compare(a, b) {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export const fmt = (v) => (v ? v.join(".") : "unknown");

/**
 * Lowest Node version allowed by a semver range such as ">=18", "^20.10.0", "20.x",
 * "18 || 20", ">=18.0.0 <23". Returns null when the range has no lower bound we understand.
 */
export function minVersionOfRange(range) {
  if (range === undefined || range === null) return null;
  const alternatives = String(range).split("||").map((s) => s.trim()).filter(Boolean);
  let best = null;
  for (const alt of alternatives) {
    const hyphen = alt.match(/^(\S+)\s+-\s+\S+$/);
    const tokens = hyphen ? [hyphen[1]] : alt.replace(/(>=|<=|>|<|=|\^|~)\s+/g, "$1").split(/\s+/);
    let low = null;
    for (const tok of tokens) {
      const m = tok.match(/^(>=|>|=|\^|~|v)?(.*)$/);
      const op = m[1] ?? "";
      if (tok.startsWith("<")) continue;
      const v = parseVersion(m[2]);
      if (!v) continue;
      if (op === ">") v[2] += 1;
      if (!low || compare(v, low) > 0) low = v;
    }
    if (low && (!best || compare(low, best) < 0)) best = low;
  }
  return best;
}
