import { readFileSync } from "node:fs";

const data = JSON.parse(readFileSync(new URL("../data/node-schedule.json", import.meta.url), "utf8"));
export const SCHEDULE = data.schedule;
export const SCHEDULE_SOURCE = data.source;

/** Release status of a Node major on a given date: "current" | "active-lts" | "maintenance" | "eol" | "unknown". */
export function releaseStatus(major, today = new Date()) {
  const s = SCHEDULE[`v${major}`];
  if (!s) return { status: "unknown" };
  const t = today.toISOString().slice(0, 10);
  if (t >= s.end) return { status: "eol", end: s.end };
  if (s.maintenance && t >= s.maintenance) return { status: "maintenance", end: s.end };
  if (s.lts && t >= s.lts) return { status: "active-lts", end: s.end };
  if (s.start && t >= s.start) return { status: "current", end: s.end };
  return { status: "unreleased", end: s.end };
}

/** Even-numbered majors currently supported (active LTS or maintenance), newest first. */
export function supportedLts(today = new Date()) {
  return Object.keys(SCHEDULE)
    .map((k) => Number(k.slice(1)))
    .filter((m) => SCHEDULE[`v${m}`].lts && ["active-lts", "maintenance"].includes(releaseStatus(m, today).status))
    .sort((a, b) => b - a);
}
