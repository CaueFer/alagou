import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertClient } from "@/api/alertClient";
import type { CivilDefenseClient } from "@/api/civilDefenseClient";
import type { RecentAlertsClient } from "@/api/recentAlertsClient";
import type { WeatherClient } from "@/api/weatherClient";
import type { ZoneClient } from "@/api/zoneClient";
import {
  withAlertSimulation,
  withCivilDefenseSimulation,
  withRecentAlertsSimulation,
  withWeatherSimulation,
  withZoneSimulation,
} from "@/api/simulatedClients";
import { setSimulationLevel } from "@/lib/simulation";
import type { Alert } from "@/types/alert";
import type { Zone } from "@/types/zone";

const ZONE: Zone = {
  zoneId: "centro",
  zoneName: "Centro",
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
  river: { dischargeCubicMetersPerSecond: 10, forecastPeakCubicMetersPerSecond: 12, status: "NORMAL", lastUpdate: "" },
  tide: null,
  civilDefense: { riskLevel: "NONE", recentAlerts: [], lastUpdate: "" },
  overallStatus: "NORMAL",
  lastUpdate: "",
};

const REAL_ALERT: Alert = {
  id: "42",
  location: { lat: -26.3, lng: -48.85 },
  severity: "MODERATE",
  username: null,
  confirmationCount: 1,
  clearReportCount: 0,
  createdAt: "2026-11-29T17:00:00Z",
  expiresAt: "2026-11-29T20:00:00Z",
  photoUrls: [],
};

const store = new Map<string, string>();

function signInAs(role: "USER" | "ADMIN" | null) {
  store.delete("alagou.auth.session");
  if (role) {
    store.set(
      "alagou.auth.session",
      JSON.stringify({ token: "t", user: { id: "1", email: "a@b.c", name: "A", pictureUrl: null, role } }),
    );
  }
}

function fakeZoneClient(): ZoneClient {
  return { list: vi.fn(async () => [ZONE]) };
}

function fakeAlertClient(): AlertClient {
  return {
    listActive: vi.fn(async () => [REAL_ALERT]),
    create: vi.fn(async () => REAL_ALERT),
    confirm: vi.fn(async () => REAL_ALERT),
    reportClear: vi.fn(async () => ({ alert: null, removed: true })),
  };
}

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

describe("without an active simulation", () => {
  it("passes every call straight to the real clients", async () => {
    signInAs("ADMIN");
    const zones = fakeZoneClient();
    const alerts = fakeAlertClient();
    const client = withAlertSimulation(alerts, zones);

    expect(await withZoneSimulation(zones).list()).toEqual([ZONE]);
    expect(await client.listActive()).toEqual([REAL_ALERT]);
    await client.confirm("42");
    await client.reportClear("42");
    await client.create({ location: REAL_ALERT.location, severity: "SEVERE", username: null, photos: [] });

    expect(alerts.confirm).toHaveBeenCalledWith("42");
    expect(alerts.reportClear).toHaveBeenCalledWith("42");
    expect(alerts.create).toHaveBeenCalledTimes(1);
  });

  it("ignores a stored level for regular users", async () => {
    signInAs("USER");
    setSimulationLevel(100);
    const zones = fakeZoneClient();
    const alerts = fakeAlertClient();

    expect(await withZoneSimulation(zones).list()).toEqual([ZONE]);
    expect(await withAlertSimulation(alerts, zones).listActive()).toEqual([REAL_ALERT]);
    await withAlertSimulation(alerts, zones).confirm("42");
    expect(alerts.confirm).toHaveBeenCalledWith("42");
  });
});

describe("with the admin simulation active", () => {
  beforeEach(() => {
    signInAs("ADMIN");
    setSimulationLevel(100);
  });

  it("returns simulated zones built on the real polygons", async () => {
    const [zone] = await withZoneSimulation(fakeZoneClient()).list();
    expect(zone.overallStatus).toBe("CRITICAL");
    expect(zone.polygon).toEqual(ZONE.polygon);
  });

  it("returns stormy weather even when the real API fails", async () => {
    const weather: WeatherClient = { getCurrent: vi.fn(async () => Promise.reject(new Error("offline"))) };
    const result = await withWeatherSimulation(weather).getCurrent({ lat: -26.3, lng: -48.85 });
    expect(result.weatherCode).toBe(99);
  });

  it("adds simulated reports to the real ones", async () => {
    const list = await withAlertSimulation(fakeAlertClient(), fakeZoneClient()).listActive();
    expect(list.some((alert) => alert.id === "42")).toBe(true);
    expect(list.filter((alert) => alert.id.startsWith("sim-")).length).toBeGreaterThan(0);
  });

  it("keeps new reports, confirmations and clear reports local", async () => {
    const alerts = fakeAlertClient();
    const client = withAlertSimulation(alerts, fakeZoneClient());
    await client.listActive();

    const created = await client.create({ location: REAL_ALERT.location, severity: "CRITICAL", username: " Ana ", photos: [] });
    expect(created.id.startsWith("sim-")).toBe(true);
    expect(created.username).toBe("Ana");

    const confirmed = await client.confirm("42");
    expect(confirmed.confirmationCount).toBe(2);
    expect((await client.confirm("42")).confirmationCount).toBe(3);

    expect(await client.reportClear(created.id)).toEqual({ alert: null, removed: true });

    const list = await client.listActive();
    expect(list.some((alert) => alert.id === created.id)).toBe(false);
    expect(list.find((alert) => alert.id === "42")?.confirmationCount).toBe(3);

    expect(alerts.create).not.toHaveBeenCalled();
    expect(alerts.confirm).not.toHaveBeenCalled();
    expect(alerts.reportClear).not.toHaveBeenCalled();
  });

  it("rejects confirming a report it does not know", async () => {
    const client = withAlertSimulation(fakeAlertClient(), fakeZoneClient());
    await expect(client.confirm("unknown")).rejects.toThrow();
  });

  it("forgets local changes once the simulation is turned off", async () => {
    const client = withAlertSimulation(fakeAlertClient(), fakeZoneClient());
    await client.listActive();
    await client.confirm("42");

    setSimulationLevel(0);
    await client.listActive();
    setSimulationLevel(100);
    const list = await client.listActive();
    expect(list.find((alert) => alert.id === "42")?.confirmationCount).toBe(1);
  });

  it("still simulates reports when the real alert API is down", async () => {
    const alerts = fakeAlertClient();
    alerts.listActive = vi.fn(async () => Promise.reject(new Error("down")));
    const list = await withAlertSimulation(alerts, fakeZoneClient()).listActive();
    expect(list.length).toBeGreaterThan(0);
  });

  it("prepends simulated items to the recent feed", async () => {
    const recent: RecentAlertsClient = { listRecent: vi.fn(async () => []) };
    const feed = await withRecentAlertsSimulation(recent, fakeZoneClient()).listRecent();
    expect(new Set(feed.map((item) => item.type))).toEqual(new Set(["CLIMATIC", "USER", "CIVIL_DEFENSE"]));
  });

  it("prepends simulated civil defense notices", async () => {
    const civil: CivilDefenseClient = { listNotices: vi.fn(async () => Promise.reject(new Error("down"))) };
    const notices = await withCivilDefenseSimulation(civil).listNotices();
    expect(notices.map((notice) => notice.riskLevel)).toEqual(["EMERGENCY", "ALERT", "ATTENTION"]);
  });
});
