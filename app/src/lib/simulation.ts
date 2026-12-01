import { useSyncExternalStore } from "react";
import { httpAuthClient } from "@/api/httpAuthClient";
import { JOINVILLE_CENTER } from "@/lib/constants";
import type { Alert, AlertLocation, Severity } from "@/types/alert";
import type { CivilDefenseNotice, RiskLevel } from "@/types/civilDefense";
import type { ClimaticZoneSnapshot, RecentAlert } from "@/types/recentAlert";
import type { Weather } from "@/types/weather";
import type { RainStatus, RiverStatus, Zone, ZoneCivilDefense, ZoneStatus } from "@/types/zone";

// Simulação de clima só para administradores. Tudo acontece no navegador do admin:
// os dados da API são substituídos localmente e nada é enviado ao backend.

const STORAGE_KEY = "alagou.admin.simulationLevel";
const CHANGE_EVENT = "alagou:simulation-change";

export const SIMULATION_MAX_LEVEL = 100;

export type SimulationStageKey = "off" | "cloudy" | "rain" | "heavy" | "storm" | "flood";

export interface SimulationStage {
  key: SimulationStageKey;
  minLevel: number;
  label: string;
  description: string;
  weatherCode: number | null;
  condition: string | null;
}

export const SIMULATION_STAGES: SimulationStage[] = [
  {
    key: "off",
    minLevel: 0,
    label: "Desativada",
    description: "O app mostra os dados reais da API.",
    weatherCode: null,
    condition: null,
  },
  {
    key: "cloudy",
    minLevel: 1,
    label: "Tempo fechado",
    description: "Céu encoberto e garoa, sem impacto nas zonas.",
    weatherCode: 3,
    condition: "Nublado",
  },
  {
    key: "rain",
    minLevel: 20,
    label: "Chuva",
    description: "Chuva moderada e as primeiras zonas em atenção.",
    weatherCode: 63,
    condition: "Chuva moderada",
  },
  {
    key: "heavy",
    minLevel: 40,
    label: "Chuva forte",
    description: "Acúmulo de chuva, rios subindo e primeiros relatos de alagamento.",
    weatherCode: 65,
    condition: "Chuva forte",
  },
  {
    key: "storm",
    minLevel: 60,
    label: "Tempestade",
    description: "Temporal com raios, alagamentos em vários bairros e alertas da Defesa Civil.",
    weatherCode: 95,
    condition: "Tempestade",
  },
  {
    key: "flood",
    minLevel: 80,
    label: "Alagamento severo",
    description: "Rios transbordando, zonas em estado crítico e Defesa Civil em emergência.",
    weatherCode: 99,
    condition: "Tempestade severa",
  },
];

export function clampLevel(level: number): number {
  if (!Number.isFinite(level)) {
    return 0;
  }
  return Math.min(SIMULATION_MAX_LEVEL, Math.max(0, Math.round(level)));
}

export function getSimulationStage(level: number): SimulationStage {
  const clamped = clampLevel(level);
  let stage = SIMULATION_STAGES[0];
  for (const candidate of SIMULATION_STAGES) {
    if (clamped >= candidate.minLevel) {
      stage = candidate;
    }
  }
  return stage;
}

// ---------- estado (localStorage, só neste navegador) ----------

function readStoredLevel(): number {
  try {
    return clampLevel(Number(localStorage.getItem(STORAGE_KEY) ?? 0));
  } catch {
    return 0;
  }
}

export function getSimulationLevel(): number {
  return readStoredLevel();
}

export function setSimulationLevel(level: number): void {
  const clamped = clampLevel(level);
  try {
    if (clamped === 0) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, String(clamped));
    }
  } catch {
    // Sem storage disponível a simulação simplesmente não persiste.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function isAdminSession(): boolean {
  return httpAuthClient.getSession()?.user.role === "ADMIN";
}

/** Nível em vigor: 0 quando a sessão não é de admin, mesmo que haja algo salvo. */
export function getActiveSimulationLevel(): number {
  if (!isAdminSession()) {
    return 0;
  }
  return readStoredLevel();
}

export function isSimulationActive(): boolean {
  return getActiveSimulationLevel() > 0;
}

function subscribe(callback: () => void): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener(CHANGE_EVENT, callback);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CHANGE_EVENT, callback);
    window.removeEventListener("storage", onStorage);
  };
}

/** Nível salvo no slider (sem checar papel); use no painel de admin. */
export function useSimulationLevel(): number {
  return useSyncExternalStore(subscribe, readStoredLevel, () => 0);
}

/** Nível em vigor para a sessão atual (0 para quem não é admin). */
export function useActiveSimulationLevel(): number {
  return useSyncExternalStore(subscribe, getActiveSimulationLevel, () => 0);
}

// ---------- geração do cenário (funções puras) ----------

// Quanto cada zona sofre com o mesmo temporal: áreas baixas e próximas aos rios alagam antes.
const ZONE_VULNERABILITY: Record<string, number> = {
  centro: 1,
  leste: 0.95,
  sul: 0.9,
  "vila-nova": 0.85,
  pirabeiraba: 0.8,
  norte: 0.75,
  oeste: 0.7,
  "distrito-industrial": 0.65,
};
const DEFAULT_VULNERABILITY = 0.8;

const RIVER_BASELINE_M3S = 40;

const STATUS_RANK: Record<ZoneStatus, number> = {
  UNKNOWN: -1,
  NORMAL: 0,
  ATTENTION: 1,
  ALERT: 2,
  CRITICAL: 3,
};

function round(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function zoneIntensity(zoneId: string, level: number): number {
  const vulnerability = ZONE_VULNERABILITY[zoneId] ?? DEFAULT_VULNERABILITY;
  return clampLevel(level) * vulnerability;
}

// Mesmos limiares da API (aviso de chuvas intensas do INMET).
function rainStatus(lastHourMm: number, last24HoursMm: number): RainStatus {
  if (lastHourMm >= 60 || last24HoursMm >= 100) return "CRITICAL";
  if (lastHourMm >= 30 || last24HoursMm >= 50) return "ALERT";
  if (lastHourMm >= 20 || last24HoursMm >= 30) return "ATTENTION";
  return "NORMAL";
}

function riverStatus(discharge: number): RiverStatus {
  const ratio = discharge / RIVER_BASELINE_M3S;
  if (ratio >= 3) return "ALERT";
  if (ratio >= 2) return "ATTENTION";
  return "NORMAL";
}

function civilRisk(intensity: number): ZoneCivilDefense["riskLevel"] {
  if (intensity >= 80) return "EMERGENCY";
  if (intensity >= 55) return "ALERT";
  if (intensity >= 35) return "ATTENTION";
  return "NONE";
}

function civilRiskAsZoneStatus(risk: ZoneCivilDefense["riskLevel"]): ZoneStatus {
  if (risk === "EMERGENCY") return "CRITICAL";
  if (risk === "ALERT") return "ALERT";
  if (risk === "ATTENTION") return "ATTENTION";
  return "NORMAL";
}

function worst(...statuses: ZoneStatus[]): ZoneStatus {
  return statuses.reduce((acc, status) => (STATUS_RANK[status] > STATUS_RANK[acc] ? status : acc), "NORMAL");
}

export function simulateZone(zone: Zone, level: number, now: Date = new Date()): Zone {
  if (clampLevel(level) === 0) {
    return zone;
  }
  const timestamp = now.toISOString();
  const intensity = zoneIntensity(zone.zoneId, level);

  const lastHourMm = round(intensity * 0.8, 1);
  const last24HoursMm = round(intensity * 1.4, 1);
  const rain = {
    lastHour: { measuredMm: lastHourMm, forecastMm: round(intensity * 0.9, 1), averageMm: lastHourMm },
    last24Hours: { measuredMm: last24HoursMm, forecastMm: round(intensity * 1.6, 1), averageMm: last24HoursMm },
    stationNames: zone.rain?.stationNames.length ? zone.rain.stationNames : ["Estação simulada"],
    status: rainStatus(lastHourMm, last24HoursMm),
    lastUpdate: timestamp,
  };

  const discharge = round(RIVER_BASELINE_M3S * (1 + intensity / 25), 1);
  const river = zone.river
    ? {
        dischargeCubicMetersPerSecond: discharge,
        forecastPeakCubicMetersPerSecond: round(discharge * 1.15, 1),
        status: riverStatus(discharge),
        lastUpdate: timestamp,
      }
    : null;

  const tide = zone.tide
    ? {
        currentHeightMeters: round(0.6 + (intensity / 100) * 1.6, 2),
        status: intensity >= 40 ? ("HIGH_TIDE" as const) : ("LOW_TIDE" as const),
        lastUpdate: timestamp,
      }
    : null;

  const riskLevel = civilRisk(intensity);
  const civilDefense: ZoneCivilDefense = {
    riskLevel,
    recentAlerts: riskLevel === "NONE" ? [] : [`Simulação: risco de alagamento em ${zone.zoneName}`],
    lastUpdate: timestamp,
  };

  const overallStatus = worst(
    rain.status,
    river ? river.status : "NORMAL",
    civilRiskAsZoneStatus(riskLevel),
  );

  return { ...zone, rain, river, tide, civilDefense, overallStatus, lastUpdate: timestamp };
}

export function simulateZones(zones: Zone[], level: number, now: Date = new Date()): Zone[] {
  return zones.map((zone) => simulateZone(zone, level, now));
}

export function simulateWeather(real: Weather | null, level: number, now: Date = new Date()): Weather | null {
  const stage = getSimulationStage(level);
  if (stage.key === "off") {
    return real;
  }
  const baseTemperature = real?.temperature ?? 22;
  return {
    temperature: round(baseTemperature - clampLevel(level) * 0.05, 1),
    condition: stage.condition ?? real?.condition ?? "",
    weatherCode: stage.weatherCode,
    isDay: real?.isDay ?? true,
    observedAt: now.toISOString(),
  };
}

// Gerador pseudoaleatório determinístico: os mesmos pontos a cada atualização do mapa.
function seededRandom(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  }
  return () => {
    // Redução a 32 bits (não é truncamento: Math.trunc mudaria a sequência). ">>> 0" guarda o estado
    // sem sinal, mas todas as operações seguintes convertem para int32, então os números são os mesmos
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isInsideRing(point: AlertLocation, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [lngI, latI] = ring[i];
    const [lngJ, latJ] = ring[j];
    if (latI > point.lat !== latJ > point.lat && point.lng < ((lngJ - lngI) * (point.lat - latI)) / (latJ - latI) + lngI) {
      inside = !inside;
    }
  }
  return inside;
}

function largestRing(zone: Zone): number[][] | null {
  let best: number[][] | null = null;
  for (const polygon of zone.polygon) {
    const outer = polygon[0];
    if (outer && (!best || outer.length > best.length)) {
      best = outer;
    }
  }
  return best;
}

export function zoneCenter(zone: Zone): AlertLocation {
  const ring = largestRing(zone);
  if (!ring || ring.length === 0) {
    return JOINVILLE_CENTER;
  }
  const lat = ring.reduce((sum, [, pointLat]) => sum + pointLat, 0) / ring.length;
  const lng = ring.reduce((sum, [pointLng]) => sum + pointLng, 0) / ring.length;
  return { lat, lng };
}

function randomPointInZone(zone: Zone, random: () => number): AlertLocation {
  const ring = largestRing(zone);
  if (!ring || ring.length < 3) {
    return zoneCenter(zone);
  }
  const lats = ring.map(([, lat]) => lat);
  const lngs = ring.map(([lng]) => lng);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  for (let attempt = 0; attempt < 40; attempt++) {
    const candidate = {
      lat: minLat + random() * (maxLat - minLat),
      lng: minLng + random() * (maxLng - minLng),
    };
    if (isInsideRing(candidate, ring)) {
      return candidate;
    }
  }
  return zoneCenter(zone);
}

const SIMULATED_USERNAMES = ["Marina", "Rafael", null, "Joana", "Lucas", null, "Bianca", "Thiago", "Paula", null];

function alertSeverity(intensity: number): Severity {
  if (intensity >= 80) return "CRITICAL";
  if (intensity >= 55) return "SEVERE";
  return "MODERATE";
}

export const SIMULATED_ID_PREFIX = "sim-";

export function isSimulatedId(id: string | number): boolean {
  return String(id).startsWith(SIMULATED_ID_PREFIX);
}

/** Relatos de usuários fictícios, espalhados dentro das zonas mais atingidas. */
export function simulateUserAlerts(zones: Zone[], level: number, now: Date = new Date()): Alert[] {
  if (clampLevel(level) === 0) {
    return [];
  }
  const alerts: Alert[] = [];
  for (const zone of zones) {
    const intensity = zoneIntensity(zone.zoneId, level);
    if (intensity < 30) {
      continue;
    }
    const count = Math.floor((intensity - 30) / 15) + 1;
    const random = seededRandom(zone.zoneId);
    for (let i = 0; i < count; i++) {
      const createdAt = new Date(now.getTime() - (i * 11 + 4) * 60_000);
      alerts.push({
        id: `${SIMULATED_ID_PREFIX}${zone.zoneId}-${i}`,
        location: randomPointInZone(zone, random),
        severity: alertSeverity(intensity - i * 6),
        username: SIMULATED_USERNAMES[(i + zone.zoneId.length) % SIMULATED_USERNAMES.length],
        confirmationCount: Math.floor(intensity / 12) + (count - i),
        clearReportCount: 0,
        createdAt: createdAt.toISOString(),
        expiresAt: new Date(createdAt.getTime() + 3 * 60 * 60_000).toISOString(),
        photoUrls: [],
      });
    }
  }
  return alerts;
}

// A simulação só gera avisos de risco, nunca notícias informativas
type SimulatedRiskLevel = Exclude<RiskLevel, "NONE">;

function noticeLevels(level: number): SimulatedRiskLevel[] {
  const clamped = clampLevel(level);
  const levels: SimulatedRiskLevel[] = [];
  if (clamped >= 45) levels.push("ATTENTION");
  if (clamped >= 65) levels.push("ALERT");
  if (clamped >= 85) levels.push("EMERGENCY");
  return levels;
}

const NOTICE_TEXT: Record<SimulatedRiskLevel, { title: string; body: string }> = {
  ATTENTION: {
    title: "[Simulação] Defesa Civil alerta para chuva persistente em Joinville",
    body: "Aviso simulado: a chuva deve continuar nas próximas horas. Evite áreas com histórico de alagamento.",
  },
  ALERT: {
    title: "[Simulação] Rios em elevação e risco de alagamentos em vários bairros",
    body: "Aviso simulado: o nível dos rios subiu rapidamente. Moradores de áreas baixas devem ficar atentos.",
  },
  EMERGENCY: {
    title: "[Simulação] Defesa Civil decreta situação de emergência por alagamentos",
    body: "Aviso simulado: há transbordamento de rios e vias bloqueadas. Procure um local seguro e siga as orientações oficiais.",
  },
};

export function simulateCivilDefenseNotices(level: number, now: Date = new Date()): CivilDefenseNotice[] {
  return noticeLevels(level)
    .map((riskLevel, index) => ({
      id: -(index + 1),
      title: NOTICE_TEXT[riskLevel].title,
      excerpt: NOTICE_TEXT[riskLevel].body,
      content: `<p>${NOTICE_TEXT[riskLevel].body}</p>`,
      link: "/defesa-civil",
      riskLevel,
      publishedAt: new Date(now.getTime() - (3 - index) * 20 * 60_000).toISOString(),
      thumbnailUrl: null,
    }))
    .reverse();
}

const ZONE_ALERT_LEVEL: Record<ZoneCivilDefense["riskLevel"], number | null> = {
  NONE: null,
  ATTENTION: 1,
  ALERT: 2,
  EMERGENCY: 3,
};

function toClimaticSnapshot(zone: Zone): ClimaticZoneSnapshot {
  return {
    zoneId: zone.zoneId,
    zoneName: zone.zoneName,
    rain: zone.rain,
    river: zone.river,
    tide: zone.tide
      ? {
          nearestExtremeHeightMeters: zone.tide.currentHeightMeters,
          status: zone.tide.status,
          lastUpdate: zone.tide.lastUpdate,
        }
      : null,
    civilDefense: {
      alertLevel: ZONE_ALERT_LEVEL[zone.civilDefense.riskLevel],
      recentAlerts: zone.civilDefense.recentAlerts,
      lastUpdate: zone.civilDefense.lastUpdate,
    },
    lastUpdate: zone.lastUpdate,
  };
}

/** Itens do feed "Alertas recentes": zonas em alerta, relatos e avisos simulados. */
export function simulateRecentAlerts(
  simulatedZones: Zone[],
  userAlerts: Alert[],
  notices: CivilDefenseNotice[],
  now: Date = new Date(),
): RecentAlert[] {
  const climatic: RecentAlert[] = simulatedZones
    .filter((zone) => STATUS_RANK[zone.overallStatus] >= STATUS_RANK.ATTENTION)
    .map((zone, index) => {
      const center = zoneCenter(zone);
      const lastHour = zone.rain?.lastHour?.averageMm ?? 0;
      return {
        id: `${SIMULATED_ID_PREFIX}climatic-${zone.zoneId}`,
        type: "CLIMATIC" as const,
        summary: `Chuva de ${lastHour.toFixed(1)} mm na última hora`,
        lat: center.lat,
        lng: center.lng,
        locationLabel: zone.zoneName,
        emittedAt: new Date(now.getTime() - (index + 1) * 2 * 60_000).toISOString(),
        userAlert: null,
        civilDefenseNotice: null,
        climaticZone: toClimaticSnapshot(zone),
      };
    });

  const zoneById = new Map(simulatedZones.map((zone) => [zone.zoneId, zone]));
  const users: RecentAlert[] = userAlerts.map((alert) => {
    const zoneId = alert.id.slice(SIMULATED_ID_PREFIX.length).replace(/-\d+$/, "");
    return {
      id: `${SIMULATED_ID_PREFIX}user-${alert.id}`,
      type: "USER" as const,
      summary: "Relato de alagamento",
      lat: alert.location.lat,
      lng: alert.location.lng,
      locationLabel: zoneById.get(zoneId)?.zoneName ?? "Joinville",
      emittedAt: alert.createdAt,
      userAlert: alert,
      civilDefenseNotice: null,
      climaticZone: null,
    };
  });

  const civil: RecentAlert[] = notices.map((notice) => ({
    id: `${SIMULATED_ID_PREFIX}notice-${notice.id}`,
    type: "CIVIL_DEFENSE" as const,
    summary: notice.title,
    lat: null,
    lng: null,
    locationLabel: "Joinville",
    emittedAt: notice.publishedAt,
    userAlert: null,
    civilDefenseNotice: notice,
    climaticZone: null,
  }));

  return [...climatic, ...users, ...civil].sort((a, b) => b.emittedAt.localeCompare(a.emittedAt));
}
