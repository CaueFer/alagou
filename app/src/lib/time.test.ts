import { describe, expect, it } from "vitest";
import { formatFullTimestamp, formatRelativeTime } from "@/lib/time";

const NOW = new Date("2026-09-20T15:00:00Z");
const shift = (ms: number) => new Date(NOW.getTime() + ms).toISOString();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("formatRelativeTime", () => {
  it.each([
    [-10_000, "Agora mesmo"],
    [10_000, "Em instantes"],
    [-MINUTE, "Há 1 minuto"],
    [-5 * MINUTE, "Há 5 minutos"],
    [MINUTE, "Em 1 minuto"],
    [5 * MINUTE, "Em 5 minutos"],
    [-HOUR, "Há 1 hora"],
    [-3 * HOUR, "Há 3 horas"],
    [HOUR, "Em 1 hora"],
    [3 * HOUR, "Em 3 horas"],
    [-DAY, "Há 1 dia"],
    [-4 * DAY, "Há 4 dias"],
    [DAY, "Em 1 dia"],
    [4 * DAY, "Em 4 dias"],
  ])("formats an offset of %i ms as %s", (offset, expected) => {
    expect(formatRelativeTime(shift(offset), NOW)).toBe(expected);
  });

  it("defaults to the current time", () => {
    expect(formatRelativeTime(new Date().toISOString())).toBe("Agora mesmo");
  });
});

describe("formatFullTimestamp", () => {
  it("uses the Brazilian date format", () => {
    expect(formatFullTimestamp("2026-09-20T15:00:00Z")).toMatch(/20\/09\/2026/);
  });
});
