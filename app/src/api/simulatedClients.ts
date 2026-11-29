import type { AlertClient } from "@/api/alertClient";
import type { CivilDefenseClient } from "@/api/civilDefenseClient";
import type { RecentAlertsClient } from "@/api/recentAlertsClient";
import type { WeatherClient } from "@/api/weatherClient";
import type { ZoneClient } from "@/api/zoneClient";
import {
  getActiveSimulationLevel,
  SIMULATED_ID_PREFIX,
  simulateCivilDefenseNotices,
  simulateRecentAlerts,
  simulateUserAlerts,
  simulateWeather,
  simulateZones,
} from "@/lib/simulation";
import type { Alert } from "@/types/alert";
import type { Zone } from "@/types/zone";

// Envolve os clientes HTTP: com a simulação ativa (só admin), as leituras recebem dados simulados
// e as escritas ficam no navegador, para que nenhum usuário real seja afetado.

const ZONES_CACHE_MS = 60_000;

let zonesCache: { zones: Zone[]; fetchedAt: number } | null = null;

async function realZones(zoneClient: ZoneClient): Promise<Zone[]> {
  if (zonesCache && Date.now() - zonesCache.fetchedAt < ZONES_CACHE_MS) {
    return zonesCache.zones;
  }
  try {
    const zones = await zoneClient.list();
    zonesCache = { zones, fetchedAt: Date.now() };
    return zones;
  } catch {
    return zonesCache?.zones ?? [];
  }
}

// Alterações feitas pelo admin durante a simulação (novos relatos, confirmações, "pista limpa").
const localAlerts: Alert[] = [];
const confirmationsById = new Map<string, number>();
const clearedIds = new Set<string>();
let localSequence = 0;
let lastSessionLevel = 0;

function resetLocalStateWhenOff(level: number) {
  if (level === 0 && lastSessionLevel !== 0) {
    localAlerts.length = 0;
    confirmationsById.clear();
    clearedIds.clear();
  }
  lastSessionLevel = level;
}

function applyLocalChanges(alerts: Alert[]): Alert[] {
  return alerts
    .filter((alert) => !clearedIds.has(alert.id))
    .map((alert) => {
      const extra = confirmationsById.get(alert.id) ?? 0;
      return extra ? { ...alert, confirmationCount: alert.confirmationCount + extra } : alert;
    });
}

export function withZoneSimulation(client: ZoneClient): ZoneClient {
  return {
    async list() {
      const zones = await client.list();
      zonesCache = { zones, fetchedAt: Date.now() };
      const level = getActiveSimulationLevel();
      return level > 0 ? simulateZones(zones, level) : zones;
    },
  };
}

export function withWeatherSimulation(client: WeatherClient): WeatherClient {
  return {
    async getCurrent(location) {
      const level = getActiveSimulationLevel();
      if (level === 0) {
        return client.getCurrent(location);
      }
      const real = await client.getCurrent(location).catch(() => null);
      // simulateWeather só devolve null com o nível 0, tratado acima.
      return simulateWeather(real, level)!;
    },
  };
}

export function withAlertSimulation(client: AlertClient, zoneClient: ZoneClient): AlertClient {
  // Última lista sem as alterações locais, para não somar a mesma confirmação duas vezes.
  let lastListed: Alert[] = [];

  async function simulatedList(level: number): Promise<Alert[]> {
    const [real, zones] = await Promise.all([client.listActive().catch(() => []), realZones(zoneClient)]);
    lastListed = [...simulateUserAlerts(zones, level), ...real];
    return applyLocalChanges([...localAlerts, ...lastListed]);
  }

  function findListed(id: string): Alert | undefined {
    return applyLocalChanges([...localAlerts, ...lastListed]).find((alert) => alert.id === id);
  }

  return {
    async listActive() {
      const level = getActiveSimulationLevel();
      resetLocalStateWhenOff(level);
      return level > 0 ? simulatedList(level) : client.listActive();
    },

    async create(input) {
      if (getActiveSimulationLevel() === 0) {
        return client.create(input);
      }
      const now = new Date();
      const alert: Alert = {
        id: `${SIMULATED_ID_PREFIX}local-${++localSequence}`,
        location: input.location,
        severity: input.severity,
        username: input.username?.trim() || null,
        confirmationCount: 0,
        clearReportCount: 0,
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 3 * 60 * 60_000).toISOString(),
        photoUrls: input.photos.map((photo) => URL.createObjectURL(photo)),
      };
      localAlerts.unshift(alert);
      return alert;
    },

    async confirm(id) {
      if (getActiveSimulationLevel() === 0) {
        return client.confirm(id);
      }
      confirmationsById.set(id, (confirmationsById.get(id) ?? 0) + 1);
      const alert = findListed(id);
      if (!alert) {
        throw new Error("Relato não encontrado na simulação.");
      }
      return alert;
    },

    async reportClear(id) {
      if (getActiveSimulationLevel() === 0) {
        return client.reportClear(id);
      }
      clearedIds.add(id);
      return { alert: null, removed: true };
    },
  };
}

export function withRecentAlertsSimulation(client: RecentAlertsClient, zoneClient: ZoneClient): RecentAlertsClient {
  return {
    async listRecent() {
      const level = getActiveSimulationLevel();
      if (level === 0) {
        return client.listRecent();
      }
      const [real, zones] = await Promise.all([client.listRecent().catch(() => []), realZones(zoneClient)]);
      const simulated = simulateRecentAlerts(
        simulateZones(zones, level),
        applyLocalChanges(simulateUserAlerts(zones, level)),
        simulateCivilDefenseNotices(level),
      );
      return [...simulated, ...real];
    },
  };
}

export function withCivilDefenseSimulation(client: CivilDefenseClient): CivilDefenseClient {
  return {
    async listNotices() {
      const level = getActiveSimulationLevel();
      if (level === 0) {
        return client.listNotices();
      }
      const real = await client.listNotices().catch(() => []);
      return [...simulateCivilDefenseNotices(level), ...real];
    },
  };
}
