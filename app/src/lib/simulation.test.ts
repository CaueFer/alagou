import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clampLevel,
  getActiveSimulationLevel,
  getSimulationStage,
  isSimulatedId,
  setSimulationLevel,
  simulateCivilDefenseNotices,
  simulateRecentAlerts,
  simulateUserAlerts,
  simulateWeather,
  simulateZone,
  simulateZones,
} from "@/lib/simulation";
import type { Weather } from "@/types/weather";
import type { Zone } from "@/types/zone";

const NOW = new Date("2026-11-29T18:00:00Z");

function makeZone(zoneId: string, overrides: Partial<Zone> = {}): Zone {
  return {
    zoneId,
    zoneName: `Zona ${zoneId}`,
    polygon: [
      [
        [
          [-48.86, -26.31],
          [-48.83, -26.31],
          [-48.83, -26.29],
          [-48.86, -26.29],
          [-48.86, -26.31],
        ],
      ],
    ],
    rain: null,
    river: { dischargeCubicMetersPerSecond: 12, forecastPeakCubicMetersPerSecond: 14, status: "NORMAL", lastUpdate: "" },
    tide: { currentHeightMeters: null, status: "UNKNOWN", lastUpdate: "" },
    civilDefense: { riskLevel: "NONE", recentAlerts: [], lastUpdate: "" },
    overallStatus: "NORMAL",
    lastUpdate: "",
    ...overrides,
  };
}

const REAL_WEATHER: Weather = {
  temperature: 25,
  condition: "Céu limpo",
  weatherCode: 0,
  isDay: true,
  observedAt: "2026-11-29T17:45:00Z",
};

describe("stages", () => {
  it("clamps and rounds levels", () => {
    expect(clampLevel(-5)).toBe(0);
    expect(clampLevel(140)).toBe(100);
    expect(clampLevel(42.6)).toBe(43);
    expect(clampLevel(Number.NaN)).toBe(0);
  });

  it("gets worse from left to right", () => {
    expect(getSimulationStage(0).key).toBe("off");
    expect(getSimulationStage(10).key).toBe("cloudy");
    expect(getSimulationStage(30).key).toBe("rain");
    expect(getSimulationStage(50).key).toBe("heavy");
    expect(getSimulationStage(70).key).toBe("storm");
    expect(getSimulationStage(100).key).toBe("flood");
  });
});

describe("simulateZone", () => {
  it("returns the real zone untouched when off", () => {
    const zone = makeZone("centro");
    expect(simulateZone(zone, 0, NOW)).toBe(zone);
  });

  it("keeps zones normal on a cloudy day", () => {
    expect(simulateZone(makeZone("centro"), 10, NOW).overallStatus).toBe("NORMAL");
  });

  it("puts the most vulnerable zone in critical state at full intensity", () => {
    const zone = simulateZone(makeZone("centro"), 100, NOW);
    expect(zone.overallStatus).toBe("CRITICAL");
    expect(zone.rain?.status).toBe("CRITICAL");
    expect(zone.river?.status).toBe("ALERT");
    expect(zone.tide?.status).toBe("HIGH_TIDE");
    expect(zone.civilDefense.riskLevel).toBe("EMERGENCY");
    expect(zone.polygon).toEqual(makeZone("centro").polygon);
  });

  it("never improves as the level rises", () => {
    const rank = { UNKNOWN: -1, NORMAL: 0, ATTENTION: 1, ALERT: 2, CRITICAL: 3 };
    for (const zoneId of ["centro", "distrito-industrial", "zona-desconhecida"]) {
      let previous = -1;
      for (let level = 0; level <= 100; level += 5) {
        const current = rank[simulateZone(makeZone(zoneId), level, NOW).overallStatus];
        expect(current).toBeGreaterThanOrEqual(previous);
        previous = current;
      }
    }
  });

  it("does not invent river or tide data for zones without them", () => {
    const zone = simulateZone(makeZone("oeste", { river: null, tide: null }), 90, NOW);
    expect(zone.river).toBeNull();
    expect(zone.tide).toBeNull();
    expect(zone.rain).not.toBeNull();
  });
});

describe("simulateWeather", () => {
  it("keeps the real weather when off", () => {
    expect(simulateWeather(REAL_WEATHER, 0, NOW)).toBe(REAL_WEATHER);
  });

  it("turns into a storm at high levels", () => {
    const weather = simulateWeather(REAL_WEATHER, 75, NOW);
    expect(weather?.weatherCode).toBe(95);
    expect(weather?.temperature).toBeLessThan(REAL_WEATHER.temperature);
  });

  it("works without real weather", () => {
    expect(simulateWeather(null, 50, NOW)?.condition).toBe("Chuva forte");
  });
});

describe("simulated reports", () => {
  const zones = [makeZone("centro"), makeZone("distrito-industrial")];

  it("creates no reports when off or mild", () => {
    expect(simulateUserAlerts(zones, 0, NOW)).toEqual([]);
    expect(simulateUserAlerts(zones, 20, NOW)).toEqual([]);
  });

  it("creates more reports as it gets worse, inside the zone, with stable ids", () => {
    const mild = simulateUserAlerts(zones, 50, NOW);
    const severe = simulateUserAlerts(zones, 100, NOW);
    expect(severe.length).toBeGreaterThan(mild.length);
    expect(severe.every((alert) => isSimulatedId(alert.id))).toBe(true);
    for (const alert of severe) {
      expect(alert.location.lat).toBeGreaterThanOrEqual(-26.31);
      expect(alert.location.lat).toBeLessThanOrEqual(-26.29);
      expect(alert.location.lng).toBeGreaterThanOrEqual(-48.86);
      expect(alert.location.lng).toBeLessThanOrEqual(-48.83);
    }
    expect(simulateUserAlerts(zones, 100, NOW)).toEqual(severe);
  });

  it("adds civil defense notices only from heavy rain on", () => {
    expect(simulateCivilDefenseNotices(30, NOW)).toHaveLength(0);
    expect(simulateCivilDefenseNotices(50, NOW).map((n) => n.riskLevel)).toEqual(["ATTENTION"]);
    expect(simulateCivilDefenseNotices(100, NOW).map((n) => n.riskLevel)).toEqual(["EMERGENCY", "ALERT", "ATTENTION"]);
  });

  it("builds the recent feed newest first", () => {
    const simulated = simulateZones(zones, 90, NOW);
    const feed = simulateRecentAlerts(simulated, simulateUserAlerts(zones, 90, NOW), simulateCivilDefenseNotices(90, NOW), NOW);
    expect(feed.some((item) => item.type === "CLIMATIC")).toBe(true);
    expect(feed.some((item) => item.type === "USER")).toBe(true);
    expect(feed.some((item) => item.type === "CIVIL_DEFENSE")).toBe(true);
    const times = feed.map((item) => item.emittedAt);
    expect([...times].sort().reverse()).toEqual(times);
  });
});

describe("admin-only activation", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => store.set(key, value),
      removeItem: (key: string) => store.delete(key),
    });
    vi.stubGlobal("window", new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function signInAs(role: "USER" | "ADMIN") {
    store.set(
      "alagou.auth.session",
      JSON.stringify({ token: "t", user: { id: "1", email: "a@b.c", name: "A", pictureUrl: null, role } }),
    );
  }

  it("is active for an admin session", () => {
    signInAs("ADMIN");
    setSimulationLevel(70);
    expect(getActiveSimulationLevel()).toBe(70);
  });

  it("is ignored for regular users even with a stored level", () => {
    signInAs("USER");
    setSimulationLevel(70);
    expect(getActiveSimulationLevel()).toBe(0);
  });

  it("is ignored when nobody is signed in", () => {
    setSimulationLevel(70);
    expect(getActiveSimulationLevel()).toBe(0);
  });
});
